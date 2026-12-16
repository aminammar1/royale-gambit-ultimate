// The Path's practice puzzles: lines written in SAN, judged like the puzzles (./puzzle) except that
// the player moves first and the last move may be any of those Stockfish found as good
// (scripts/learn-check.mjs). Rules come from chess.js. No React, no Tauri.
import { Chess } from "chess.js";
import type { Game } from "./game";
import { judge, type PuzzleLine, type Verdict } from "./puzzle";

/** The position after `sans` (space-separated SAN) from the start. Lessons are data: a wrong move throws. */
export function fenAfter(sans: string): string {
  const chess = new Chess();
  for (const san of sans.split(/\s+/)) chess.move(san);
  return chess.fen();
}

/** A line in SAN from `fen` as UCI moves, the puzzle player's form. */
export function lineOf(fen: string, sans: readonly string[]): PuzzleLine {
  const chess = new Chess(fen);
  return { fen, moves: sans.map((san) => chess.move(san).lan) };
}

/**
 * The player's move `uci` in `game` (the puzzle so far, from `line.fen`). At the line's last move
 * any move of `accept` solves it too; otherwise as `judge`: any mate solves, a move off the line fails.
 */
export function judgeLesson(
  line: PuzzleLine,
  game: Game,
  uci: string,
  accept: readonly string[],
): { verdict: Verdict; game: Game } {
  const at = game.plies.length;
  const r = judge(line, game, uci);
  if (r.verdict === "wrong" && r.game !== game && at === line.moves.length - 1 && accept.includes(uci))
    return { verdict: "solved", game: r.game };
  return r;
}
