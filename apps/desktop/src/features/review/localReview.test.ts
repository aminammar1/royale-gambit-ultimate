import { describe, expect, it, vi } from "vitest";
import type { Line } from "../../chess/grading";
import { load } from "../../chess/game";
import casesRaw from "../../../../../contracts/fixtures/review/cases.json?raw";

type Case = {
  name: string;
  start_fen: string;
  moves: string[];
  sans: string[];
  positions: { lines: Line[] }[];
  expect: { classes: string[]; key_moments: number[] };
};
const cases = (JSON.parse(casesRaw) as { cases: Case[] }).cases;

const { gradingLines } = vi.hoisted(() => ({ gradingLines: vi.fn() }));
vi.mock("../analysis/useLiveReview", async (actual) => ({
  ...(await actual<typeof import("../analysis/useLiveReview")>()),
  gradingLines,
}));

import { reviewLocally } from "./localReview";

describe("the review on this computer", () => {
  it.each(cases.map((c) => [c.name, c] as const))("grades %s as the review service does", async (_, c) => {
    // The engine answers with the lines the service's golden case was graded on.
    gradingLines.mockImplementation((_fen: string, moves: string[]) =>
      Promise.resolve(c.positions[moves.length].lines),
    );
    const pgn = `[SetUp "1"]\n[FEN "${c.start_fen}"]\n\n${c.sans.join(" ")} *`;
    const opened = load(pgn);
    if (!opened.ok) throw new Error(opened.error);
    const updates: number[] = [];
    const review = await reviewLocally(
      opened.game,
      "*",
      undefined,
      (r) => updates.push(r.done_plies),
      new AbortController().signal,
    );
    expect(review.status).toBe("done");
    expect(review.plies.map((p) => p.san)).toEqual(c.sans);
    expect(review.plies.map((p) => p.class)).toEqual(c.expect.classes);
    expect(review.summary.key_moments).toEqual(c.expect.key_moments);
    for (const a of [review.summary.white.accuracy, review.summary.black.accuracy])
      if (a !== null) expect(a).toBe(Math.round(a * 10) / 10);
    expect(updates).toEqual(c.moves.slice(1).map((_m, i) => i + 1));
    expect(gradingLines).toHaveBeenLastCalledWith(c.start_fen, c.moves, expect.any(AbortSignal), "review");
  });

  it("names no opening for the start position itself, as the service does", async () => {
    gradingLines.mockResolvedValue([{ score: { cp: 0 }, pv: [] }]);
    const opened = load(
      '[SetUp "1"]\n[FEN "rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2"]\n\n2. Qh5 *',
    );
    if (!opened.ok) throw new Error(opened.error);
    const review = await reviewLocally(opened.game, "*", undefined, () => undefined, new AbortController().signal);
    expect(review.summary.opening).toBeNull();
  });

  it("stops at once when it is stopped before it starts", async () => {
    gradingLines.mockClear();
    const opened = load("1. e4 e5 *");
    if (!opened.ok) throw new Error(opened.error);
    const stop = new AbortController();
    stop.abort();
    await expect(reviewLocally(opened.game, "*", undefined, () => undefined, stop.signal)).rejects.toThrow();
    expect(gradingLines).not.toHaveBeenCalled();
  });
});
