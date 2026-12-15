import { Channel, invoke } from "@tauri-apps/api/core";
import type { EngineLine } from "../api";

/** How hard the local engine works: Full takes every core but one, Light one core. */
export type EngineLoad = "full" | "light";

/** The engine bundled with the app (scripts/fetch-stockfish.mjs pins the release). */
export const LOCAL_ENGINE = { name: "Stockfish", version: "19" } as const;

/** The Analysis page's engine, the one grading the game's moves (live accuracy), the Review
 * page's when the review server cannot be reached, or the champion bot's (M10). */
export type EngineSlot = "analysis" | "grading" | "review" | "bot";

export type LocalRequest = {
  fen: string;
  moves: readonly string[];
  chess960: boolean;
  /** Left out: search until stopped. */
  depth?: number;
  load: EngineLoad;
  /** How many lines; 3 when left out. */
  multipv?: number;
  /** A bot's strength: Stockfish's Elo limit (1320 to 3190), or a skill level (0 to 20). */
  elo?: number;
  skill?: number;
  /** In place of a depth: how many nodes, or how many milliseconds. */
  nodes?: number;
  movetime?: number;
};

type EngineEvent =
  | { event: "info"; data: EngineLine }
  | { event: "done"; data: { bestmove: string | null } }
  | { event: "error"; data: { message: string } };

/** Why the local engine did not answer; the page then asks the server engine. */
export class LocalEngineError extends Error {}

/**
 * Searches on the engine in the app (ADR-05): `onInfo` gets the lines, from White's view, as
 * the search deepens. The promise ends with the deepest depth reached when the search ends; an
 * infinite search ends only when `signal` aborts it, which stops the engine and rejects.
 */
export function analyseLocal(
  request: LocalRequest,
  {
    onInfo,
    signal,
    onBest,
  }: { onInfo: (line: EngineLine) => void; signal: AbortSignal; onBest?: (move: string | null) => void },
  slot: EngineSlot = "analysis",
): Promise<number> {
  return new Promise((resolve, reject) => {
    // Stopped before it started: an abort already past would never reach the listener below.
    if (signal.aborted) return reject(new DOMException("stopped", "AbortError"));
    let depth = 0;
    let id: number | undefined;
    let over = false;
    const finish = (end: () => void) => {
      over = true;
      signal.removeEventListener("abort", abort);
      end();
    };
    const abort = () => {
      if (id !== undefined) void invoke("engine_stop", { slot, id }).catch(() => undefined);
      finish(() => reject(new DOMException("stopped", "AbortError")));
    };
    const channel = new Channel<EngineEvent>();
    channel.onmessage = (message) => {
      if (over) return;
      if (message.event === "info") {
        depth = Math.max(depth, message.data.depth);
        onInfo(message.data);
      } else if (message.event === "done") {
        onBest?.(message.data.bestmove);
        finish(() => resolve(depth));
      }
      else finish(() => reject(new LocalEngineError(message.data.message)));
    };
    signal.addEventListener("abort", abort);
    invoke<number>("engine_analyse", {
      slot,
      request: { ...request, moves: [...request.moves] },
      onEvent: channel,
    }).then(
      (searchId) => {
        id = searchId;
        // Aborted while the search was being queued: stop it now that it has an id.
        if (over) void invoke("engine_stop", { slot, id }).catch(() => undefined);
      },
      (error: unknown) => !over && finish(() => reject(new LocalEngineError(String(error)))),
    );
  });
}
