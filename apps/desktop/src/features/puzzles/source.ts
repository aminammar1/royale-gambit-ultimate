import { puzzles, type Puzzle } from "../../api";
import { isApiError } from "../../api/problem";
import { dailyIndex } from "../../chess/puzzle";
import type { Level } from "./ladder";
import starter from "./starter.json";

// Where puzzles come from: the puzzles service for a signed-in player (rated), or the starter pack
// bundled with the app (practice, unrated) for a guest or when the service cannot be reached.

/** The starter pack: cmd/build-puzzles' pick, numbered as in the service's set. */
export const STARTER: readonly Puzzle[] = starter;

/** The player's own day, YYYY-MM-DD, as the daily puzzle is asked for. */
export const localDay = (date = new Date()): string =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, "0")).join("-");

// The practice puzzle on the board, for this run of the app. It moves on only when the player is
// done with one (solved, shown or skipped), so opening the page again shows the same one.
let practiceAt = 0;

/** What the page asks for: the daily puzzle of a date, or the next of a theme or a level. */
export type Want = { daily?: string | null; theme?: string | null; level?: Level };

const fits = (p: Puzzle, w: Want) =>
  (!w.theme || p.themes.includes(w.theme)) && (!w.level || (p.rating >= w.level.from && p.rating < w.level.to));

// The pack easiest first, so practice climbs as it goes.
const RISING = [...STARTER].sort((a, b) => a.rating - b.rating);

/** The practice puzzle to show: the pack (or its puzzles that fit) easiest first, then round again. */
export function currentPractice(w: Want = {}): Puzzle | undefined {
  const pool = RISING.filter((p) => fits(p, w));
  return pool[practiceAt % Math.max(1, pool.length)];
}

/** A run's ladder offline: the whole pack, easiest first. */
export const practiceLadder = (): Puzzle[] => [...RISING];

/** The player is done with the current practice puzzle. */
export function advancePractice(): void {
  practiceAt += 1;
}

/** The starter pack's puzzle of a date, picked as the service picks its own. */
export const dailyPractice = (date: string): Puzzle | undefined =>
  STARTER.length ? STARTER[dailyIndex(date, STARTER.length)] : undefined;

export type Loaded = { puzzle: Puzzle | undefined; rated: boolean; offline: boolean };

/**
 * A puzzle for the page. Signed in, from the service (undefined when every puzzle that fits was
 * tried); a failed call falls back to practice.
 */
export async function loadPuzzle(signedIn: boolean, w: Want = {}): Promise<Loaded> {
  const practice = () => (w.daily ? dailyPractice(w.daily) : currentPractice(w));
  if (signedIn) {
    try {
      const puzzle = w.daily
        ? (await puzzles.daily(w.daily)).puzzle
        : await puzzles.next({ theme: w.theme ?? undefined, min: w.level?.from, max: w.level?.to });
      return { puzzle, rated: true, offline: false };
    } catch (error) {
      if (isApiError(error) && error.kind === "problem" && error.problemType === "no-puzzles" && !w.daily)
        return { puzzle: undefined, rated: true, offline: false };
      return { puzzle: practice(), rated: false, offline: true };
    }
  }
  return { puzzle: practice(), rated: false, offline: false };
}
