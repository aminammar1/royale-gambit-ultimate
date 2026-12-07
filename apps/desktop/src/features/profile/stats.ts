import type { RatingPool } from "../../api";
import { SPEED_NAMES } from "../library/format";
import { splitName } from "../../chess/openings";
import { localDay } from "../puzzles/source";
import { tally, type MyGame, type Outcome, type Side, type Tally } from "./myGames";

// The Profile's numbers, from the player's own games only (myGames.ts). Pure, so every figure the
// page prints is tested here.

export type Period = "all" | "year" | "quarter";
/** All games, one account ("lichess:drnyk", accountKey), games played here, or the rest (PGN, over the board). */
export type SourceFilter = string;

/** "lichess:drnykterstein": an account, its username in lower case. */
export const accountKey = (site: "lichess" | "chesscom", username: string) => `${site}:${username.toLowerCase()}`;

/** The account a game was played on: "here", accountKey, or "other". */
export function keyOfGame(g: MyGame): string {
  if (g.source === "here") return "here";
  if ((g.source === "lichess" || g.source === "chesscom") && g.account) return accountKey(g.source, g.account);
  return "other";
}
export type Filter = { speed: RatingPool | "all"; source: SourceFilter; period: Period };

export const ALL: Filter = { speed: "all", source: "all", period: "all" };

const DAY = 86_400_000;

const PERIOD_DAYS: Record<Exclude<Period, "all">, number> = { year: 365, quarter: 91 };

export function applyFilter(list: readonly MyGame[], f: Filter, now = Date.now()): MyGame[] {
  const since = f.period === "all" ? -Infinity : now - PERIOD_DAYS[f.period] * DAY;
  return list.filter(
    (g) =>
      (f.speed === "all" || g.speed === f.speed) &&
      (f.source === "all" || keyOfGame(g) === f.source) &&
      g.playedAt >= since,
  );
}

/** A record: the tally, the games and the score (a win 1, a draw ½), from 0 to 1. */
export type Line = Tally & { games: number; score: number };

export function lineOf(list: readonly MyGame[]): Line {
  const t = tally(list);
  const games = t.wins + t.draws + t.losses;
  return { ...t, games, score: games ? (t.wins + t.draws / 2) / games : 0 };
}

/** "63.5%" (one decimal under 100). */
export const percent = (score: number) => `${(Math.round(score * 1000) / 10).toLocaleString("en-GB")}%`;

export function byColour(list: readonly MyGame[]): Record<Side, Line> {
  return { w: lineOf(list.filter((g) => g.side === "w")), b: lineOf(list.filter((g) => g.side === "b")) };
}

/** The rating pools, as the sites keep them: the speeds, then Chess960 (rated apart whatever its clock). */
export const SPEEDS: readonly RatingPool[] = ["bullet", "blitz", "rapid", "classical", "correspondence", "chess960"];

export const POOL_NAMES: Record<RatingPool, string> = { ...SPEED_NAMES, chess960: "Chess960", puzzle: "Puzzles" };

export type Dated = { rating: number; at: number };

export type SpeedLine = Line & {
  speed: RatingPool;
  /** The player's rating in their newest rated game at this speed. */
  rating?: Dated;
  peak?: Dated;
  /** How far the rating moved over the games given: newest less oldest. */
  change?: number;
};

/** One line per speed played, the most played first. */
export function bySpeed(list: readonly MyGame[]): SpeedLine[] {
  return SPEEDS.flatMap((speed) => {
    const games = list.filter((g) => g.speed === speed);
    if (games.length === 0) return [];
    const rated = games.filter((g) => g.rating !== undefined).sort((a, b) => a.playedAt - b.playedAt);
    const first = rated[0];
    const last = rated.at(-1);
    let peak: MyGame | undefined;
    for (const g of rated) if (!peak || (g.rating ?? 0) >= (peak.rating ?? 0)) peak = g;
    const dated = (g: MyGame | undefined) =>
      g?.rating !== undefined ? { rating: g.rating, at: g.playedAt } : undefined;
    return [
      {
        speed,
        ...lineOf(games),
        rating: dated(last),
        peak: dated(peak),
        change: first?.rating !== undefined && last?.rating !== undefined ? last.rating - first.rating : undefined,
      },
    ];
  }).sort((a, b) => b.games - a.games);
}

export type Point = { at: number; rating: number };

/** The player's rating at a speed over time: the rating of the last game of each day, oldest first. */
export function ratingSeries(list: readonly MyGame[], speed: RatingPool): Point[] {
  const days = new Map<string, MyGame>();
  for (const g of [...list].sort((a, b) => a.playedAt - b.playedAt))
    if (g.speed === speed && g.rating !== undefined) days.set(localDay(new Date(g.playedAt)), g);
  return [...days.values()].map((g) => ({ at: g.playedAt, rating: g.rating ?? 0 }));
}

export type MonthLine = Line & { month: string; label: string };

/** The last `n` months, oldest first, each with its record (a month without games is empty). */
export function months(list: readonly MyGame[], now = new Date(), n = 12): MonthLine[] {
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (n - 1 - i), 1);
    const month = localDay(d).slice(0, 7);
    return {
      month,
      label: d.toLocaleDateString("en-GB", { month: "short" }),
      ...lineOf(list.filter((g) => localDay(new Date(g.playedAt)).startsWith(month))),
    };
  });
}

/** Within this many points, an opponent counts as one's equal. */
export const EQUAL_WITHIN = 100;

/**
 * The record against weaker, equal and stronger opponents, by the two ratings the game gives;
 * games without both are left out.
 */
export function byStrength(list: readonly MyGame[]): { weaker: Line; equal: Line; stronger: Line } {
  const gap = (g: MyGame) => (g.opponentRating ?? 0) - (g.rating ?? 0);
  const rated = list.filter((g) => g.rating !== undefined && g.opponentRating !== undefined);
  return {
    weaker: lineOf(rated.filter((g) => gap(g) < -EQUAL_WITHIN)),
    equal: lineOf(rated.filter((g) => Math.abs(gap(g)) <= EQUAL_WITHIN)),
    stronger: lineOf(rated.filter((g) => gap(g) > EQUAL_WITHIN)),
  };
}

export type OpeningLine = Line & { family: string; eco?: string };

/** The opening families played most with a side, most first (the better score first among equals). */
export function openings(list: readonly MyGame[], side: Side, n = 6): OpeningLine[] {
  const by = new Map<string, MyGame[]>();
  for (const g of list) {
    if (g.side !== side || !g.opening) continue;
    const family = splitName(g.opening).family;
    by.set(family, [...(by.get(family) ?? []), g]);
  }
  return [...by.entries()]
    .map(([family, games]) => ({ family, eco: games[0]?.eco, ...lineOf(games) }))
    .sort((a, b) => b.games - a.games || b.score - a.score)
    .slice(0, n);
}

export type Run = { n: number; from: number; to: number };

/** The longest run of wins and of games without a loss, and the run going on now. */
export function streaks(list: readonly MyGame[]): {
  wins?: Run;
  unbeaten?: Run;
  current?: { outcome: Outcome; n: number };
} {
  const games = [...list].sort((a, b) => a.playedAt - b.playedAt);
  const longest = (keep: (g: MyGame) => boolean): Run | undefined => {
    let best: Run | undefined;
    let now: Run | undefined;
    for (const g of games) {
      if (!keep(g)) {
        now = undefined;
        continue;
      }
      now = now ? { ...now, n: now.n + 1, to: g.playedAt } : { n: 1, from: g.playedAt, to: g.playedAt };
      if (!best || now.n > best.n) best = now;
    }
    return best;
  };
  const last = games.at(-1);
  let n = 0;
  for (let i = games.length - 1; i >= 0 && games[i]?.outcome === last?.outcome; i--) n++;
  return {
    wins: longest((g) => g.outcome === "win"),
    unbeaten: longest((g) => g.outcome !== "loss"),
    current: last ? { outcome: last.outcome, n } : undefined,
  };
}

/** Games a day over the last `days` days (local days, YYYY-MM-DD). */
export function activity(list: readonly MyGame[], now = new Date(), days = 371): Map<string, number> {
  const since = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days + 1).getTime();
  const out = new Map<string, number>();
  for (const g of list) {
    if (g.playedAt < since || g.playedAt > now.getTime()) continue;
    const day = localDay(new Date(g.playedAt));
    out.set(day, (out.get(day) ?? 0) + 1);
  }
  return out;
}

/** How long games last, in full moves; the quickest win and the longest game. */
export function lengths(list: readonly MyGame[]): { average?: number; quickestWin?: MyGame; longest?: MyGame } {
  const counted = list.filter((g) => g.moves > 0);
  let quickestWin: MyGame | undefined;
  let longest: MyGame | undefined;
  for (const g of counted) {
    if (g.outcome === "win" && (!quickestWin || g.moves < quickestWin.moves)) quickestWin = g;
    if (!longest || g.moves > longest.moves) longest = g;
  }
  return {
    average: counted.length ? counted.reduce((sum, g) => sum + g.moves, 0) / counted.length : undefined,
    quickestWin,
    longest,
  };
}

/** The win over the opponent rated furthest above the player. */
export function biggestUpset(list: readonly MyGame[]): (MyGame & { gap: number }) | undefined {
  let best: (MyGame & { gap: number }) | undefined;
  for (const g of list) {
    if (g.outcome !== "win" || g.rating === undefined || g.opponentRating === undefined) continue;
    const gap = g.opponentRating - g.rating;
    if (gap > 0 && (!best || gap > best.gap)) best = { ...g, gap };
  }
  return best;
}
