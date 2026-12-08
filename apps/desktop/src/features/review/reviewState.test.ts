import { describe, expect, it } from "vitest";
import type { Review, ReviewPly } from "../../api/review";
import { applyEvent, whiteCurve } from "./reviewState";

const ply = (n: number, cls: ReviewPly["class"] = "best"): ReviewPly => ({
  ply: n,
  color: n % 2 === 1 ? "w" : "b",
  san: `m${n}`,
  uci: "e2e4",
  class: cls,
  phase: "opening",
  eval_before: { cp: 0 },
  eval_after: { cp: 0 },
  wp_before: 50,
  wp_after: n % 2 === 1 ? 60 : 30,
  accuracy: 100,
  best: { uci: "e2e4", san: "e4", score: { cp: 0 } },
});

const side = {
  accuracy: null,
  game_rating: null,
  counts: {},
  phases: { opening: null, middlegame: null, endgame: null },
};
const empty: Review = {
  id: "r",
  key: "k",
  status: "running",
  start_fen: "start",
  white: "W",
  black: "B",
  game_id: null,
  white_elo: null,
  black_elo: null,
  speed: null,
  played_at: null,
  result: "*",
  depth: 18,
  method: "default-v1",
  done_plies: 0,
  total_plies: 3,
  plies: [],
  summary: { white: side, black: side, key_moments: [], opening: null },
  created_at: "2026-12-07T00:00:00Z",
};

describe("a review filling in", () => {
  it("keeps each move once and in order, whatever order the events come in", () => {
    let r = applyEvent(empty, { event: "ply", ply: ply(2) });
    r = applyEvent(r, { event: "ply", ply: ply(1) });
    r = applyEvent(r, { event: "ply", ply: ply(2, "blunder") });
    expect(r.plies.map((p) => [p.ply, p.class])).toEqual([
      [1, "best"],
      [2, "blunder"],
    ]);
    expect(r.done_plies).toBe(2);
  });

  it("takes the summary from progress and never goes back", () => {
    const summary = { ...empty.summary, key_moments: [2] };
    let r = applyEvent(empty, { event: "ply", ply: ply(1) });
    r = applyEvent(r, { event: "progress", progress: { status: "running", done_plies: 0, total_plies: 3, summary } });
    expect(r.summary.key_moments).toEqual([2]);
    expect(r.done_plies).toBe(1);
  });

  it("ends with the review `done` carries, cancelled included", () => {
    const stopped = { ...empty, status: "cancelled" as const, plies: [ply(1)], done_plies: 1 };
    expect(applyEvent(empty, { event: "done", review: stopped })).toBe(stopped);
  });

  it("draws White's win% from each mover's", () => {
    expect(whiteCurve([ply(1), ply(2)])).toEqual([50, 60, 70]);
    expect(whiteCurve([])).toEqual([]);
  });
});
