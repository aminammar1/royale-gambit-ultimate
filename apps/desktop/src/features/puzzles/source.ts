import { puzzles, type Puzzle } from "../../api";
import { isApiError } from "../../api/problem";
import { dailyIndex } from "../../chess/puzzle";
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

/** The practice puzzle to show: the pack in order, then round again. */
export const currentPractice = (): Puzzle | undefined => STARTER[practiceAt % Math.max(1, STARTER.length)];

/** The player is done with the current practice puzzle. */
export function advancePractice(): void {
  practiceAt += 1;
}

/** The starter pack's puzzle of a date, picked as the service picks its own. */
export const dailyPractice = (date: string): Puzzle | undefined =>
  STARTER.length ? STARTER[dailyIndex(date, STARTER.length)] : undefined;

export type Loaded = { puzzle: Puzzle | undefined; rated: boolean; offline: boolean };

/**
 * A puzzle for the page: the date's when `daily` is given, else the next one. Signed in, from the
 * service (undefined when every puzzle was tried); a failed call falls back to practice.
 */
export async function loadPuzzle(signedIn: boolean, daily?: string | null): Promise<Loaded> {
  if (signedIn) {
    try {
      const puzzle = daily ? (await puzzles.daily(daily)).puzzle : await puzzles.next();
      return { puzzle, rated: true, offline: false };
    } catch (error) {
      if (isApiError(error) && error.kind === "problem" && error.problemType === "no-puzzles" && !daily)
        return { puzzle: undefined, rated: true, offline: false };
      return { puzzle: daily ? dailyPractice(daily) : currentPractice(), rated: false, offline: true };
    }
  }
  return { puzzle: daily ? dailyPractice(daily) : currentPractice(), rated: false, offline: false };
}
