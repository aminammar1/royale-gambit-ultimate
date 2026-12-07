import { describe, expect, it } from "vitest";
import { fenAt, newGame } from "./game";
import { dailyIndex, hintSquare, judge, playerMoves, solution, startPuzzle, type PuzzleLine } from "./puzzle";
import sampleCsv from "../../../../contracts/fixtures/puzzles/sample.csv?raw";

// contracts/fixtures/puzzles/sample.csv, checked with python-chess; the same cases as the service's.
const sample: Record<string, PuzzleLine> = Object.fromEntries(
  sampleCsv
    .trim()
    .split("\n")
    .slice(1)
    .map((row) => row.split(","))
    .map(([id, fen, moves]) => [id, { fen, moves: moves.split(" ") }]),
);

/** Plays the player's moves one by one, the opponent answering, and gives the last verdict. */
function attempt(id: string, moves: string[]) {
  const line = sample[id];
  let game = startPuzzle(line);
  let verdict = "continue";
  for (const m of moves) ({ verdict, game } = judge(line, game, m));
  return { verdict, game };
}

describe("judging a puzzle like the puzzles service", () => {
  it.each([
    ["the line's mate", "smp01", ["d1d8"], "solved"],
    ["a wrong move", "smp01", ["d1d7"], "wrong"],
    ["an illegal move", "smp01", ["d1h5"], "wrong"],
    ["an alternative mate", "smp02", ["e1e8"], "solved"],
    ["the line's promotion", "smp03", ["e7e8q"], "solved"],
    ["an underpromotion that also mates", "smp03", ["e7e8r"], "solved"],
    ["a knight promotion does not mate", "smp03", ["e7e8n"], "wrong"],
    ["the fork, the opponent answers", "smp04", ["d5e7"], "continue"],
    ["the fork, then the queen", "smp04", ["d5e7", "e7c6"], "solved"],
    ["the fork, then a wrong capture", "smp04", ["d5e7", "e7g6"], "wrong"],
    ["mate in two", "smp05", ["d2d8", "d1d8"], "solved"],
    ["mate in two, the wrong rook first", "smp05", ["d1d8"], "wrong"],
  ])("%s", (_, id, moves, want) => {
    expect(attempt(id, moves).verdict).toBe(want);
  });

  it("starts after the opponent's move and plays the opponent's replies", () => {
    const line = sample.smp04;
    const start = startPuzzle(line);
    expect(start.plies.map((p) => p.uci)).toEqual(["c7c6"]);
    expect(hintSquare(line, start)).toBe("d5");
    const { game } = judge(line, start, "d5e7");
    expect(game.plies.map((p) => p.uci)).toEqual(["c7c6", "d5e7", "g8h8"]);
    expect(playerMoves(game)).toEqual(["d5e7"]);
  });

  it("leaves a wrong legal move on the board, and an illegal one off it", () => {
    const line = sample.smp01;
    const start = startPuzzle(line);
    expect(judge(line, start, "d1d7").game.plies).toHaveLength(2);
    expect(judge(line, start, "d1h5").game).toBe(start);
  });

  it("shows the solution move by move, the whole line at the end", () => {
    const line = sample.smp05;
    const steps = solution(line);
    expect(steps.map((g) => g.plies.length)).toEqual(line.moves.map((_, i) => i + 1));
    const end = steps.at(-1) ?? newGame(line.fen);
    expect(end.plies.map((p) => p.uci)).toEqual(line.moves);
    expect(fenAt(end, end.plies.length)).toContain("3R2k1");
  });
});

describe("the daily pick", () => {
  it("is the service's FNV-1a of the date", () => {
    // Computed in Python (FNV-1a 64-bit), as services/puzzles/internal/puzzle.DailyIndex does.
    expect(dailyIndex("2026-12-04", 1000)).toBe(520);
    expect(dailyIndex("2026-01-01", 1000)).toBe(899);
  });
});
