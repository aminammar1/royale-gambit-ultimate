import { useEffect, useState } from "react";
import { analysis as client, type EngineLine } from "../../api";
import type { AnalysisRequest } from "../../api/analysis";
import { describeError, toApiError } from "../../api/problem";
import type { EngineDepth } from "../../db/settings";
import { LOCAL_ENGINE, analyseLocal, type EngineLoad } from "../../engine/local";

/** Where the lines come from: the engine in the app, or the server's when it cannot answer. */
export type EngineSource = "local" | "server";

/** A finished search, from either engine. */
export type Finished = {
  lines: EngineLine[];
  depth: number;
  engine: { name: string; version: string };
  cached: boolean;
  source: EngineSource;
};

export type EngineState =
  | { status: "off" }
  | { status: "thinking"; lines: EngineLine[]; source: EngineSource }
  | { status: "done"; result: Finished }
  | { status: "failed"; message: string; offline: boolean };

/** How many lines the Analysis page shows; the depth is the player's (Board & pieces settings). */
export const LINES = 3;

/** The server searches to a depth: an infinite search there goes to the deepest one offered. */
const SERVER_DEEPEST = 28;

/** Finished answers by position, so stepping back and forth through a game searches once. */
const answered = new Map<string, Finished>();
const KEEP = 300;

/** A pause before asking, so stepping through a game does not start a search per move. */
const SETTLE_MS = 300;
/** Busy server engines or the guest rate limit: wait and ask again, a few times. */
const RETRY_MS = 3000;
const RETRIES = 4;

/**
 * Set once the local engine could not answer (not installed, would not start, or no Tauri
 * core, as in a browser): the rest of the session asks the server (ADR-05).
 */
let localUnavailable = false;

function remember(key: string, result: Finished) {
  answered.delete(key);
  answered.set(key, result);
  if (answered.size > KEEP) answered.delete(answered.keys().next().value as string);
}

const sorted = (lines: Map<number, EngineLine>) => [...lines.values()].sort((a, b) => a.multipv - b.multipv);

/** What the server is asked: a position and the moves from it, marked when it is Chess960. */
export function serverRequest(
  startFen: string,
  moves: readonly string[],
  depth: number,
  chess960: boolean,
): AnalysisRequest {
  return { fen: startFen, moves: [...moves], ...(chess960 ? { chess960: true } : {}), depth, multipv: LINES };
}

/**
 * The engine on the board's position: the local one, or the server's when it cannot answer. It
 * starts when the position settles, streams lines as they deepen, and stops as soon as the
 * position changes or the engine is switched off. A position already answered is shown at once.
 */
export function useEngineAnalysis(
  startFen: string,
  moves: readonly string[],
  enabled: boolean,
  /** Bump to search the same position again (Try again, or turning the engine back on). */
  attempt = 0,
  /** How deep to search, or until the position changes; a different depth is a different search. */
  depth: EngineDepth = 20,
  /** A Chess960 game: `startFen` and `moves` are searchFrom's (the moves since its last castling). */
  chess960 = false,
  load: EngineLoad = "full",
): EngineState {
  // State is tagged with the search it belongs to; anything from an older search reads as a new
  // search just starting. The effect only sets state from timers and the engine's callbacks.
  const position = `${startFen}|${moves.join(" ")}|${depth}|${chess960}`;
  const key = `${position}|${attempt}|${load}`;
  const [state, setState] = useState<{ key: string; value: EngineState }>();

  useEffect(() => {
    if (!enabled) return;
    const abort = new AbortController();
    const set = (value: EngineState) => setState({ key, value });
    let timer: ReturnType<typeof setTimeout>;
    let frame = 0;
    const known = answered.get(position);

    // Lines come in bursts (each pv at each depth): the page is drawn once per frame.
    const stream = (source: EngineSource) => {
      const lines = new Map<number, EngineLine>();
      const onInfo = (line: EngineLine) => {
        lines.set(line.multipv, line);
        frame ||= requestAnimationFrame(() => {
          frame = 0;
          set({ status: "thinking", lines: sorted(lines), source });
        });
      };
      const finish = (result: Finished) => {
        cancelAnimationFrame(frame);
        remember(position, result);
        set({ status: "done", result });
      };
      return { lines, onInfo, finish };
    };

    const askServer = (tries: number) => {
      const { onInfo, finish } = stream("server");
      client
        .analyse(serverRequest(startFen, moves, depth === "infinite" ? SERVER_DEEPEST : depth, chess960), {
          signal: abort.signal,
          onInfo,
        })
        .then(({ lines, depth, engine, cached }) => finish({ lines, depth, engine, cached, source: "server" }))
        .catch((error: unknown) => {
          const e = toApiError(error);
          if (e.kind === "cancelled") return;
          cancelAnimationFrame(frame);
          set({ status: "failed", message: describeError(e), offline: e.kind === "offline" });
          const busy = e.kind === "problem" && (e.status === 429 || e.problemType === "engine-busy");
          if (busy && tries < RETRIES && !abort.signal.aborted)
            timer = setTimeout(() => askServer(tries + 1), RETRY_MS);
        });
    };

    const ask = () => {
      if (localUnavailable) return askServer(0);
      const { lines, onInfo, finish } = stream("local");
      analyseLocal(
        { fen: startFen, moves, chess960, depth: depth === "infinite" ? undefined : depth, load },
        { signal: abort.signal, onInfo },
      )
        .then((reached) =>
          finish({ lines: sorted(lines), depth: reached, engine: LOCAL_ENGINE, cached: false, source: "local" }),
        )
        .catch(() => {
          if (abort.signal.aborted) return;
          localUnavailable = true;
          cancelAnimationFrame(frame);
          askServer(0);
        });
    };

    timer = setTimeout(
      () => (known && attempt === 0 ? set({ status: "done", result: known }) : ask()),
      known ? 0 : SETTLE_MS,
    );
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      abort.abort();
    };
    // `key` stands for startFen, moves, depth, attempt and load: a new array with the same moves
    // is the same position.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled]);

  if (!enabled) return { status: "off" };
  if (!state || state.key !== key)
    return { status: "thinking", lines: [], source: localUnavailable ? "server" : "local" };
  return state.value;
}
