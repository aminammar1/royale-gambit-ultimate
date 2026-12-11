import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";
import {
  gameRating,
  grade,
  moveAccuracy,
  phase,
  positionScore,
  pyRound,
  sideAccuracies,
  summarize,
  winPct,
  type Line,
  type Params,
} from "./grading";
import type { OpeningTable } from "./openings";
import book from "./openings.json";
import type { Score } from "./score";
import calibrationCopy from "./review-calibration.json?raw";
import parityRaw from "../../../../contracts/fixtures/review/accuracy-parity.json?raw";
import calibrationRaw from "../../../../contracts/fixtures/review/calibration.json?raw";
import casesRaw from "../../../../contracts/fixtures/review/cases.json?raw";

// The review service's golden files (contracts/fixtures/review): both copies of the math pass them.
const DEFAULT: Params = { a: 103.1668100711649, b: 0.04354415386753951, c: -2.166924740191411, w: 0.5 };
const BOOK = book as unknown as OpeningTable;

type Case = {
  name: string;
  start_fen: string;
  moves: string[];
  sans: string[];
  positions: { lines: Line[] }[];
  expect: { classes: string[]; accuracy: number[]; white: number | null; black: number | null; key_moments: number[] };
};
const cases = (JSON.parse(casesRaw) as { cases: Case[] }).cases;
const positions = (c: Case) => c.positions.map((p) => p.lines);

describe("the review math, against the review service's golden cases", () => {
  it.each(cases.map((c) => [c.name, c] as const))("%s", (_, c) => {
    const plies = grade(c.start_fen, c.moves, positions(c), DEFAULT, { book: BOOK });
    expect(plies.map((p) => p.class)).toEqual(c.expect.classes);
    expect(plies.map((p) => p.san)).toEqual(c.sans);
    plies.forEach((p, i) => expect(p.accuracy).toBeCloseTo(c.expect.accuracy[i], 2));
    const summary = summarize(c.start_fen, plies, positions(c), DEFAULT, null);
    for (const [side, got] of [
      ["white", summary.white.accuracy],
      ["black", summary.black.accuracy],
    ] as const) {
      const want = c.expect[side];
      if (want === null) expect(got).toBeNull();
      else expect(got).toBeCloseTo(want, 2);
    }
    expect(summary.key_moments).toEqual(c.expect.key_moments);
  });

  it("matches the site's accuracies on six analysed games", () => {
    const parity = JSON.parse(parityRaw) as {
      initial_cp: number;
      games: { id: string; evals: Score[]; accuracy: { white: number; black: number } }[];
    };
    for (const game of parity.games) {
      const cps = [parity.initial_cp];
      for (const e of game.evals) {
        if ("cp" in e) cps.push(e.cp);
        else if (e.mate === 0) cps.push(cps.length % 2 === 1 ? 1000 : -1000);
        else cps.push(e.mate > 0 ? 1000 : -1000);
      }
      const [white, black] = sideAccuracies(cps.map(winPct), true, DEFAULT);
      expect(
        [white, black].map((a) => Math.round(a ?? NaN)),
        game.id,
      ).toEqual([game.accuracy.white, game.accuracy.black]);
    }
  });

  it("grades only the moves whose positions are known, as the engine fills them in", () => {
    const c = cases.find((x) => x.name === "book-guard-and-miss");
    if (!c) throw new Error("no book-guard-and-miss case");
    const plies = grade(c.start_fen, c.moves, positions(c).slice(0, 4), DEFAULT, { book: BOOK });
    expect(plies.map((p) => p.class)).toEqual(c.expect.classes.slice(0, 3));
  });

  it("scores a claimed draw by repetition 0, and only where it was claimed", () => {
    const fen = "rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    const moves = "g1f3 b8c6 f3g1 c6b8 g1f3 b8c6 f3g1 c6b8 g1f3".split(" ");
    const known = [...moves.slice(0, -1), "e2e4", "c6b8"].map((m) => [{ score: { cp: 900 }, pv: [m] }]);
    const plies = grade(fen, moves, known, DEFAULT, { drawn: true });
    expect(plies.at(-1)).toMatchObject({ class: "blunder", eval_after: { cp: 0 } });
    expect(plies.slice(0, -1).map((p) => p.class)).toEqual(Array(8).fill("best"));
    expect(grade(fen, moves, known, DEFAULT).at(-1)?.class).toBe("best");
    const drawn = summarize(fen, plies, known, DEFAULT, null, { drawnAt: moves.length });
    const kept = summarize(fen, plies, known, DEFAULT, null);
    expect(drawn.white.accuracy ?? NaN).toBeLessThan(kept.white.accuracy ?? NaN);
  });

  it("rounds as Python does, a tie to the even digit", () => {
    expect([pyRound(88.25, 1), pyRound(88.75, 1), pyRound(88.35, 1), pyRound(0.125, 2), pyRound(2.675, 2)]).toEqual([
      88.2, 88.8, 88.3, 0.12, 2.67,
    ]);
  });

  it("keeps the moves graded before and grades only the new ones, to the same result", () => {
    for (const c of cases) {
      const full = grade(c.start_fen, c.moves, positions(c), DEFAULT, { book: BOOK });
      const half = Math.floor(c.moves.length / 2);
      const known = grade(c.start_fen, c.moves.slice(0, half), positions(c).slice(0, half + 1), DEFAULT, {
        book: BOOK,
      });
      const again = grade(c.start_fen, c.moves, positions(c), DEFAULT, { book: BOOK, known: known.slice(0, -1) });
      expect(again).toEqual(full);
    }
  });

  it("sums up nothing before the first position is searched", () => {
    const summary = summarize(cases[0].start_fen, [], [], DEFAULT, null);
    expect([summary.white.accuracy, summary.black.accuracy, summary.key_moments]).toEqual([null, null, []]);
  });

  it("scores bare kings a draw whatever the engine says", () => {
    const board = new Chess("8/8/4k3/8/8/4K3/8/8 w - - 0 1");
    expect(positionScore([{ score: { cp: 300 }, pv: [] }], board, new Map())).toEqual({ cp: 0 });
  });

  it("gives a game rating only with the opponent's rating", () => {
    const rating = { r0: 20, r1: 1, r2: 4 };
    expect(gameRating(80, 70, 1500, rating)).toBe(1550);
    expect(gameRating(60, 90, 1500, rating)).toBe(1400);
    expect(gameRating(100, 0, 3000, rating)).toBe(3200);
    expect(gameRating(80, 70, null, rating)).toBeNull();
    expect(gameRating(80, null, 1500, rating)).toBeNull();
    expect(gameRating(80, 70, 1500, null)).toBeNull();
  });

  it("tells the phase", () => {
    expect(phase(new Chess())).toBe("opening");
    expect(phase(new Chess("r1bqkb1r/pppp1ppp/2n2n2/4p3/4P3/2N2N2/PPPP1PPP/R1BQKB1R w KQkq - 4 11"))).toBe(
      "middlegame",
    );
    expect(phase(new Chess("4k3/8/8/8/8/8/8/R2QK1NR w - - 0 5"))).toBe("endgame");
    expect(phase(new Chess("r3k2r/8/8/8/8/8/8/R2QKBNR w - - 0 6"))).toBe("middlegame");
  });

  it("keeps the calibration equal to the review service's", () => {
    expect(JSON.parse(calibrationCopy)).toEqual(JSON.parse(calibrationRaw));
  });
});

describe("the move-accuracy curve", () => {
  it("follows the mover's rating (the review service's test checks the same numbers)", () => {
    const p: Params = { a: 90, b: 0.09, c: 16, w: 0.2, b_slope: 0.2, c_slope: 0.3 };
    const got = [null, 1500, 2500, 500].map((r) => moveAccuracy(60, 40, p, r));
    [30.8769, 30.8769, 31.1793, 32.5235].forEach((want, i) => expect(got[i]).toBeCloseTo(want, 4));
    expect(moveAccuracy(40, 60, p, 500)).toBe(100);
  });
});
