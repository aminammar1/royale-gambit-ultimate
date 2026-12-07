// A puzzle's line, judged move by move as the puzzles service judges a whole attempt
// (services/puzzles/internal/puzzle): the opponent's first move is played for the player; any move
// that gives checkmate solves the puzzle, even off the line; any other move off the line fails it.
// Rules come from chess.js through ./game. No React, no Tauri.
import { fenAt, newGame, outcome, play, type Game } from "./game";

/** A Lichess puzzle: the position before the opponent's move, and the whole line in UCI. */
export type PuzzleLine = { fen: string; moves: readonly string[] };

export type Verdict = "wrong" | "solved" | "continue";

const playUci = (game: Game, uci: string) => play(game, game.plies.length, uci.slice(0, 2), uci.slice(2, 4), uci[4]);

/** The puzzle as the player first sees it: the opponent's first move on the board. */
export function startPuzzle(line: PuzzleLine): Game {
  const game = playUci(newGame(line.fen), line.moves[0]);
  if (!game) throw new Error(`the puzzle's first move ${line.moves[0]} is illegal`);
  return game;
}

/**
 * The player's move in `game` (the puzzle so far). "continue" comes with the opponent's reply
 * played; "wrong" leaves the move on the board when it was legal, so the player sees it.
 */
export function judge(line: PuzzleLine, game: Game, uci: string): { verdict: Verdict; game: Game } {
  const at = game.plies.length;
  const next = playUci(game, uci);
  if (!next || at >= line.moves.length) return { verdict: "wrong", game };
  if (outcome(fenAt(next, at + 1)) === "checkmate") return { verdict: "solved", game: next };
  if (next.plies[at].uci !== line.moves[at].toLowerCase()) return { verdict: "wrong", game: next };
  if (at + 1 === line.moves.length) return { verdict: "solved", game: next };
  const reply = playUci(next, line.moves[at + 1]);
  return reply ? { verdict: "continue", game: reply } : { verdict: "solved", game: next };
}

/** The player's own moves so far: every other ply after the opponent's first. */
export const playerMoves = (game: Game): string[] => game.plies.filter((_, i) => i % 2 === 1).map((p) => p.uci);

/** The square of the piece the line moves next: the hint. */
export const hintSquare = (line: PuzzleLine, game: Game): string | undefined =>
  line.moves[game.plies.length]?.slice(0, 2);

/** "Show the solution": the game after each move of the line, from the opponent's first, to play one by one. */
export function solution(line: PuzzleLine): Game[] {
  const steps: Game[] = [];
  let game = newGame(line.fen);
  for (const uci of line.moves) steps.push((game = playUci(game, uci) ?? game));
  return steps;
}

/** FNV-1a (64-bit) of the date, modulo n: the service's own pick of the daily puzzle. */
export function dailyIndex(date: string, n: number): number {
  let h = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(date)) {
    h ^= BigInt(byte);
    h = (h * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return Number(h % BigInt(n));
}
