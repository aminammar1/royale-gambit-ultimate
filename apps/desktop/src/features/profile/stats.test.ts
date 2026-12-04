import { describe, expect, it } from "vitest";
import type { MyGame } from "./myGames";
import {
  activity,
  applyFilter,
  biggestUpset,
  byColour,
  bySpeed,
  byStrength,
  lengths,
  lineOf,
  months,
  openings,
  percent,
  ratingSeries,
  streaks,
} from "./stats";

const day = (d: string, h = 12) => new Date(`${d}T${String(h).padStart(2, "0")}:00:00`).getTime();

let n = 0;
const g = (over: Partial<MyGame>): MyGame => ({
  key: `g${++n}`,
  playedAt: day("2026-11-01"),
  side: "w",
  opponent: "someone",
  outcome: "win",
  result: "1-0",
  source: "lichess",
  speed: "blitz",
  moves: 40,
  open: { id: `g${n}` },
  ...over,
});

// Oldest first: a blitz climb with a loss in it, a rapid game, a local game.
const games: MyGame[] = [
  g({
    playedAt: day("2026-10-02"),
    rating: 1500,
    opponentRating: 1500,
    outcome: "win",
    opening: "Ruy Lopez: Breyer Defense",
    eco: "C95",
    moves: 31,
  }),
  g({
    playedAt: day("2026-10-02", 18),
    rating: 1508,
    opponentRating: 1700,
    outcome: "win",
    opening: "Ruy Lopez: Open",
    eco: "C80",
    moves: 25,
  }),
  g({
    playedAt: day("2026-11-10"),
    rating: 1530,
    opponentRating: 1400,
    outcome: "loss",
    side: "b",
    result: "1-0",
    opening: "Sicilian Defense: Najdorf Variation",
    moves: 52,
  }),
  g({
    playedAt: day("2026-11-11"),
    rating: 1522,
    opponentRating: 1520,
    outcome: "draw",
    side: "b",
    result: "1/2-1/2",
    opening: "Sicilian Defense: Dragon Variation",
    moves: 61,
  }),
  g({
    playedAt: day("2026-12-01"),
    rating: 1525,
    opponentRating: 1650,
    outcome: "win",
    opening: "Ruy Lopez: Breyer Defense",
    moves: 18,
  }),
  g({
    playedAt: day("2026-12-02"),
    speed: "rapid",
    rating: 1600,
    opponentRating: 1580,
    outcome: "win",
    source: "chesscom",
    account: "Hikaru",
    moves: 44,
  }),
  g({ playedAt: day("2026-12-03"), speed: "rapid", source: "here", outcome: "win", moves: 0 }),
];

describe("the Profile's numbers", () => {
  it("scores a win 1 and a draw half, and prints it as a percentage", () => {
    const l = lineOf(games);
    expect(l).toMatchObject({ wins: 5, draws: 1, losses: 1, games: 7 });
    expect(l.score).toBeCloseTo(5.5 / 7);
    expect(percent(5.5 / 7)).toBe("78.6%");
    expect(percent(1)).toBe("100%");
    expect(lineOf([]).score).toBe(0);
  });

  it("filters by speed, source and period", () => {
    const now = day("2026-12-04");
    expect(applyFilter(games, { speed: "rapid", source: "all", period: "all" }, now)).toHaveLength(2);
    expect(applyFilter(games, { speed: "all", source: "here", period: "all" }, now)).toHaveLength(1);
    expect(applyFilter(games, { speed: "all", source: "chesscom:hikaru", period: "all" }, now)).toHaveLength(1);
    expect(applyFilter(games, { speed: "all", source: "all", period: "quarter" }, now)).toHaveLength(7);
    expect(applyFilter(games, { speed: "all", source: "all", period: "quarter" }, day("2027-01-25"))).toHaveLength(5);
  });

  it("keeps a record for each colour", () => {
    const c = byColour(games);
    expect(c.w).toMatchObject({ wins: 5, draws: 0, losses: 0, games: 5, score: 1 });
    expect(c.b).toMatchObject({ wins: 0, draws: 1, losses: 1, games: 2, score: 0.25 });
  });

  it("gives each speed its newest rating, its peak and how far it moved", () => {
    const [blitz, rapid] = bySpeed(games);
    expect(blitz).toMatchObject({ speed: "blitz", games: 5, change: 25 });
    expect(blitz?.rating).toEqual({ rating: 1525, at: day("2026-12-01") });
    expect(blitz?.peak).toEqual({ rating: 1530, at: day("2026-11-10") });
    // The local rapid game has no rating: the rating comes from the rated one.
    expect(rapid).toMatchObject({ speed: "rapid", games: 2, change: 0, rating: { rating: 1600 } });
  });

  it("draws the rating from the last game of each day", () => {
    expect(ratingSeries(games, "blitz").map((p) => p.rating)).toEqual([1508, 1530, 1522, 1525]);
    expect(ratingSeries(games, "bullet")).toEqual([]);
  });

  it("counts the last twelve months, empty ones too", () => {
    const m = months(games, new Date(day("2026-12-04")));
    expect(m).toHaveLength(12);
    expect(m[0]?.month).toBe("2026-01");
    expect(m.at(-1)).toMatchObject({ month: "2026-12", games: 3, wins: 3 });
    expect(m.at(-2)).toMatchObject({ month: "2026-11", games: 2, draws: 1, losses: 1 });
    expect(m.at(-3)).toMatchObject({ month: "2026-10", games: 2 });
    expect(m[5]?.games).toBe(0);
  });

  it("splits opponents into weaker, equal (within 100) and stronger, rated games only", () => {
    const s = byStrength(games);
    expect(s.stronger).toMatchObject({ games: 2, wins: 2 }); // +192, +125
    expect(s.equal).toMatchObject({ games: 3, wins: 2, draws: 1 }); // 0, -10, -20
    expect(s.weaker).toMatchObject({ games: 1, losses: 1 }); // -130
  });

  it("groups openings by family for each side", () => {
    expect(openings(games, "w")).toEqual([
      expect.objectContaining({ family: "Ruy Lopez", games: 3, wins: 3, score: 1, eco: "C95" }),
    ]);
    expect(openings(games, "b")[0]).toMatchObject({ family: "Sicilian Defense", games: 2, score: 0.25 });
  });

  it("finds the longest runs and the one going on", () => {
    const s = streaks(games);
    expect(s.wins).toEqual({ n: 3, from: day("2026-12-01"), to: day("2026-12-03") });
    expect(s.unbeaten?.n).toBe(4);
    expect(s.current).toEqual({ outcome: "win", n: 3 });
    expect(streaks([])).toEqual({ wins: undefined, unbeaten: undefined, current: undefined });
  });

  it("counts games a day, within the window", () => {
    const a = activity(games, new Date(day("2026-12-04")), 70); // from 26 September
    expect(a.get("2026-10-02")).toBe(2);
    expect(a.get("2026-12-03")).toBe(1);
    expect(activity(games, new Date(day("2026-12-04")), 10).size).toBe(3);
  });

  it("measures game length, games without moves left out", () => {
    const l = lengths(games);
    expect(l.average).toBeCloseTo((31 + 25 + 52 + 61 + 18 + 44) / 6);
    expect(l.quickestWin?.moves).toBe(18);
    expect(l.longest?.moves).toBe(61);
  });

  it("names the biggest upset: the win over the opponent furthest above", () => {
    expect(biggestUpset(games)).toMatchObject({ gap: 192, opponentRating: 1700 });
    expect(biggestUpset(games.filter((x) => x.opponentRating !== 1700))?.gap).toBe(125);
  });
});
