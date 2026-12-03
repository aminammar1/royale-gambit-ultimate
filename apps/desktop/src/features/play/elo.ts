// Ratings for local games: the Elo formula, with FIDE's K (how far one game moves a rating).
import { MAX_RATING, MIN_RATING } from "../../db/players";

export type Rated = { rating: number; games: number };

/** FIDE's K: 40 while a player is new (30 games), 10 from 2400, 20 otherwise. */
export const kFactor = (p: Rated) => (p.games < 30 ? 40 : p.rating >= 2400 ? 10 : 20);

/** What White is expected to score against Black, from 0 to 1. */
const expected = (white: number, black: number) => 1 / (1 + 10 ** ((black - white) / 400));

const clamp = (r: number) => Math.min(MAX_RATING, Math.max(MIN_RATING, r));

/** How each rating moves when White scores `score` (1 win, ½ draw, 0 loss). */
export function eloChange(white: Rated, black: Rated, score: 0 | 0.5 | 1): { w: number; b: number } {
  const e = expected(white.rating, black.rating);
  const w = Math.round(kFactor(white) * (score - e));
  const b = Math.round(kFactor(black) * (e - score));
  return { w: clamp(white.rating + w) - white.rating, b: clamp(black.rating + b) - black.rating };
}

/** "+10", "−8" or "±0": a rating change as printed. */
export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "±0");
