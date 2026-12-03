import { describe, expect, it } from "vitest";
import { eloChange, kFactor } from "./elo";

describe("Elo", () => {
  it("K is 40 for a player's first 30 games, 20 after, 10 from 2400", () => {
    expect(kFactor({ rating: 1500, games: 0 })).toBe(40);
    expect(kFactor({ rating: 1500, games: 30 })).toBe(20);
    expect(kFactor({ rating: 2400, games: 30 })).toBe(10);
  });

  it("equal players: the winner gains half of K, the loser loses it; a draw moves nothing", () => {
    const a = { rating: 1500, games: 50 };
    expect(eloChange(a, a, 1)).toEqual({ w: 10, b: -10 });
    expect(eloChange(a, a, 0)).toEqual({ w: -10, b: 10 });
    expect(eloChange(a, a, 0.5)).toEqual({ w: 0, b: 0 });
  });

  it("beating a stronger player is worth more; a draw against one gains", () => {
    const weak = { rating: 1200, games: 50 };
    const strong = { rating: 1600, games: 50 };
    // Expected score of the weaker side at 400 points: 1/11.
    expect(eloChange(weak, strong, 1)).toEqual({ w: 18, b: -18 });
    expect(eloChange(weak, strong, 0.5)).toEqual({ w: 8, b: -8 });
  });

  it("ratings stay within 100 and 3500", () => {
    expect(eloChange({ rating: 105, games: 0 }, { rating: 105, games: 0 }, 1)).toEqual({ w: 20, b: -5 });
  });
});
