import type { Review, ReviewClass, ReviewEvent, ReviewPly } from "../../api/review";

/** A review as its events fill it in: each move once, in order, whatever order they came in. */
export function applyEvent(review: Review, e: ReviewEvent): Review {
  if (e.event === "done") return e.review;
  if (e.event === "progress") {
    const { status, done_plies, total_plies, summary } = e.progress;
    return { ...review, status, done_plies: Math.max(done_plies, review.done_plies), total_plies, summary };
  }
  const plies = review.plies.filter((p) => p.ply !== e.ply.ply);
  plies.push(e.ply);
  plies.sort((a, b) => a.ply - b.ply);
  return { ...review, plies, done_plies: Math.max(review.done_plies, plies.length) };
}

export const LIVE = new Set<Review["status"]>(["queued", "running"]);

/** Classes in the order Chess.com's summary lists them. */
export const CLASS_ORDER: readonly ReviewClass[] = [
  "brilliant",
  "great",
  "best",
  "excellent",
  "good",
  "book",
  "forced",
  "inaccuracy",
  "mistake",
  "miss",
  "blunder",
];

export const CLASS_NAMES: Record<ReviewClass, string> = {
  brilliant: "Brilliant",
  great: "Great",
  best: "Best",
  excellent: "Excellent",
  good: "Good",
  book: "Book",
  forced: "Forced",
  inaccuracy: "Inaccuracy",
  mistake: "Mistake",
  miss: "Miss",
  blunder: "Blunder",
};

/** Mistakes: red, always with their sign (DESIGN.md). */
export const isError = (c: ReviewClass) => c === "mistake" || c === "miss" || c === "blunder";

/** White's win% at each position: the start, then after each move known. */
export function whiteCurve(plies: readonly ReviewPly[]): number[] {
  if (plies.length === 0) return [];
  const white = (p: ReviewPly, wp: number) => (p.color === "w" ? wp : 100 - wp);
  return [white(plies[0], plies[0].wp_before), ...plies.map((p) => white(p, p.wp_after))];
}
