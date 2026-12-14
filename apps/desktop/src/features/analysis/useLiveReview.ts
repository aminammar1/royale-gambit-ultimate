import { useEffect, useMemo, useState } from "react";
import { analysis as client, type EngineLine } from "../../api";
import { describeError, toApiError } from "../../api/problem";
import type { Game } from "../../chess/game";
import { grade, summarize, type GradedPly, type Line, type Summary } from "../../chess/grading";
import type { OpeningTable } from "../../chess/openings";
import calibration from "../../chess/review-calibration.json";
import { analyseLocal, type EngineSlot } from "../../engine/local";

/** The game graded as far as the engine has gone: both sides' accuracy, each move's class. */
export type LiveReview = {
  plies: GradedPly[];
  summary: Summary;
  /** Positions searched so far, the start included, of `moves + 1`. */
  searched: number;
  total: number;
  failed?: string;
};

/** Searched positions by their start and the moves to them (repetitions need the history). */
const searched = new Map<string, Line[]>();
const KEEP = 3000;
const keyOf = (startFen: string, moves: readonly string[]) => `${startFen}|${moves.join(" ")}`;

/** The last grading: its moves are kept, and only new ones graded (grading a long game on every
 * position that comes in would hold the board up). */
const lastGraded = new Map<string, GradedPly[]>();
/** The moves a game was loaded with, by its headers (moves played keep the same headers): its
 * Result is the result of that line only. */
const loadedLine = new WeakMap<object, string>();

/** Set once the local engine could not answer: the rest of the session grades on the server. */
let localUnavailable = false;

const sorted = (lines: Map<number, EngineLine>): Line[] =>
  [...lines.values()].sort((a, b) => a.multipv - b.multipv).map(({ score, pv }) => ({ score, pv }));

/** One position at the review's depth and lines (calibration.json), as `review` searches it. */
async function search(
  startFen: string,
  moves: readonly string[],
  signal: AbortSignal,
  slot: EngineSlot = "grading",
): Promise<Line[]> {
  const { depth, multipv } = calibration;
  if (!localUnavailable) {
    const lines = new Map<number, EngineLine>();
    try {
      await analyseLocal(
        { fen: startFen, moves, chess960: false, depth, multipv, load: "light" },
        { signal, onInfo: (l) => lines.set(l.multipv, l) },
        slot,
      );
      return sorted(lines);
    } catch (error) {
      if (signal.aborted) throw error;
      localUnavailable = true;
    }
  }
  const result = await client.analyse({ fen: startFen, moves: [...moves], depth, multipv }, { signal });
  return result.lines.map(({ score, pv }) => ({ score, pv }));
}

/** One position's lines for grading, searched once: a game graded on the Analysis page reviews at
 * once on the Review page, and the other way round. */
export async function gradingLines(
  startFen: string,
  moves: readonly string[],
  signal: AbortSignal,
  slot: EngineSlot,
): Promise<Line[]> {
  const key = keyOf(startFen, moves);
  const known = searched.get(key);
  if (known) return known;
  const lines = await search(startFen, moves, signal, slot);
  remember(key, lines);
  return lines;
}

function remember(key: string, lines: Line[]) {
  searched.delete(key);
  searched.set(key, lines);
  if (searched.size > KEEP) searched.delete(searched.keys().next().value as string);
}

/** A rating tag as the review service reads it (api.py `_elo`): 1 to 3999, else none; a move's
 * accuracy depends on it, so both must agree. */
export const elo = (tag: string | undefined) => {
  const n = tag && /^\d+$/.test(tag) ? Number(tag) : 0;
  return n > 0 && n < 4000 ? n : null;
};

/**
 * Live accuracy (ADR-08, amended 2026-12-09): the game's positions are searched in order on the
 * grading engine, and the moves are graded by the review's math as each position comes in, as a
 * broadcast's live view. A move played or arriving searches only its new position. Standard
 * chess only, as the review service; nothing until the openings table (the Book class) is in.
 */
export function useLiveReview(game: Game, enabled: boolean, book: OpeningTable | undefined): LiveReview | undefined {
  const moves = useMemo(() => game.plies.map((p) => p.uci), [game.plies]);
  const signature = keyOf(game.startFen, moves);
  const on = enabled && book !== undefined && game.variant !== "chess960" && moves.length > 0;
  // Bumped as each position comes in; the grading below reads the cache.
  const [version, setVersion] = useState(0);
  const [failed, setFailed] = useState<{ signature: string; message: string }>();

  useEffect(() => {
    if (!on) return;
    const abort = new AbortController();
    void (async () => {
      for (let i = 0; i <= moves.length; i++) {
        const key = keyOf(game.startFen, moves.slice(0, i));
        if (searched.has(key)) continue;
        try {
          remember(key, await search(game.startFen, moves.slice(0, i), abort.signal));
          setFailed(undefined);
        } catch (error) {
          if (!abort.signal.aborted) setFailed({ signature, message: describeError(toApiError(error)) });
          return;
        }
        if (abort.signal.aborted) return;
        setVersion((v) => v + 1);
      }
    })();
    return () => abort.abort();
    // `signature` stands for the game's start and moves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, on]);

  return useMemo(() => {
    if (!on) return undefined;
    const positions: Line[][] = [];
    for (let i = 0; i <= moves.length; i++) {
      const lines = searched.get(keyOf(game.startFen, moves.slice(0, i)));
      if (!lines) break;
      positions.push(lines);
    }
    if (!loadedLine.has(game.headers)) loadedLine.set(game.headers, signature);
    const drawn = game.headers.Result === "1/2-1/2" && loadedLine.get(game.headers) === signature;
    const elos: [number | null, number | null] = [elo(game.headers.WhiteElo), elo(game.headers.BlackElo)];
    // The ratings are in the key: a move's accuracy depends on its mover's rating.
    const graded = `${game.startFen}|${elos.join()}`;
    let same = 0;
    const before = lastGraded.get(graded) ?? [];
    while (same < before.length && same < positions.length - 1 && before[same].uci === moves[same]) same++;
    // The last move kept is graded again: a draw claim after it can change it.
    const known = before.slice(0, Math.max(0, same - 1));
    const plies = grade(game.startFen, moves, positions, calibration.accuracy, { drawn, book, known, elos });
    lastGraded.clear();
    lastGraded.set(graded, plies);
    const summary = summarize(game.startFen, plies, positions, calibration.accuracy, calibration.rating, {
      drawnAt: drawn && positions.length === moves.length + 1 ? moves.length : undefined,
      elos,
    });
    return {
      plies,
      summary,
      searched: positions.length,
      total: moves.length + 1,
      failed: failed?.signature === signature ? failed.message : undefined,
    };
    // `version` says a position came in; `signature` stands for the moves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, signature, on, book, failed, game.headers]);
}
