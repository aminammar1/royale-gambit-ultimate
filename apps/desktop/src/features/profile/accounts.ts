import { useEffect } from "react";
import { create } from "zustand";
import { games, type AccountRatings, type RatingPool } from "../../api";
import type { MyGame } from "./myGames";
import { accountKey, bySpeed, keyOfGame, lineOf, ratingSeries, SPEEDS, type Line, type Point } from "./stats";

// Each of the player's accounts apart (Amine, 2026-12-04): a Lichess 2400 and a Chess.com 2400 are
// not the same strength, so ratings are never mixed across sites. An account's ratings are the
// site's own (every speed it has played, rapid and classical too, not only the speeds of the games
// imported); its score comes from the games filed here.

export type AccountSite = "lichess" | "chesscom";
export type Account = { site: AccountSite; username: string };

export const SITE_NAMES: Record<AccountSite | "here", string> = {
  lichess: "Lichess",
  chesscom: "Chess.com",
  here: "Played here",
};

export type SpeedRow = {
  speed: RatingPool;
  rating?: number;
  best?: number;
  /** Rated games at this speed: on the site when it answered, else filed here. */
  games: number;
  provisional: boolean;
  /** The rating is the site's own, not read from the games filed here. */
  official: boolean;
  /** The record in the games filed here. */
  line: Line;
  /** The rating over time: the site's history (Lichess) or the games filed here. */
  points: Point[];
};

export type AccountRow = { key: string; site: AccountSite | "here"; name: string; speeds: SpeedRow[] };

const noon = (date: string) => Date.parse(`${date}T12:00:00`);

/** One row per account, then games played here; each with a line per speed, the site's order. */
export function accountRows(
  accounts: readonly Account[],
  ratings: Readonly<Record<string, AccountRatings | "failed" | undefined>>,
  list: readonly MyGame[],
): AccountRow[] {
  const rows: AccountRow[] = accounts.map((a) => {
    const key = accountKey(a.site, a.username);
    const site = ratings[key];
    const official = site && site !== "failed" ? site : undefined;
    const mine = list.filter((g) => keyOfGame(g) === key);
    const fromGames = bySpeed(mine);
    // The site's puzzle rating too (Lichess), beside the speeds: no games of it are filed here.
    const speeds = [...SPEEDS, "puzzle" as const].flatMap((speed): SpeedRow[] => {
      const o = official?.ratings.find((r) => r.speed === speed);
      const g = fromGames.find((s) => s.speed === speed);
      if (!o && !g) return [];
      const line = lineOf(mine.filter((x) => x.speed === speed));
      const history = official?.history.find((h) => h.speed === speed);
      const points = history?.points.length
        ? history.points.map((p) => ({ at: noon(p.date), rating: p.rating }))
        : ratingSeries(mine, speed);
      return o
        ? [
            {
              speed,
              rating: o.rating,
              best: o.best ?? g?.peak?.rating,
              games: o.games,
              provisional: o.provisional,
              official: true,
              line,
              points,
            },
          ]
        : [
            {
              speed,
              rating: g?.rating?.rating,
              best: g?.peak?.rating,
              games: line.games,
              provisional: false,
              official: false,
              line,
              points,
            },
          ];
    });
    return { key, site: a.site, name: official?.username ?? a.username, speeds };
  });
  const here = list.filter((g) => g.source === "here");
  if (here.length)
    rows.push({
      key: "here",
      site: "here",
      name: "Played here",
      speeds: bySpeed(here)
        .sort((a, b) => SPEEDS.indexOf(a.speed) - SPEEDS.indexOf(b.speed))
        .map((s) => ({
          speed: s.speed,
          rating: s.rating?.rating,
          best: s.peak?.rating,
          games: s.games,
          provisional: false,
          official: false,
          line: s,
          points: ratingSeries(here, s.speed),
        })),
    });
  return rows;
}

const useRatings = create<{ by: Record<string, AccountRatings | "failed"> }>(() => ({ by: {} }));
const asked = new Set<string>();

/** Each account's ratings from its site, asked once a run of the app (the games service keeps them an hour). */
export function useAccountRatings(accounts: readonly Account[]): Record<string, AccountRatings | "failed"> {
  useEffect(() => {
    for (const a of accounts) {
      const key = accountKey(a.site, a.username);
      if (asked.has(key)) continue;
      asked.add(key);
      const put = (r: AccountRatings | "failed") => useRatings.setState((s) => ({ by: { ...s.by, [key]: r } }));
      // On failure the page falls back to the games filed here; the site is asked again next run.
      games.ratings(a.site, a.username).then(put, () => put("failed"));
    }
  }, [accounts]);
  return useRatings((s) => s.by);
}
