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

// Practice, for this run of the app. The puzzle on the board moves on only when the player is done
// with it (solved, shown or skipped), so opening the page again shows the same one. Like rated
// puzzles, it climbs from PRACTICE_START: a puzzle solved first try aims the next one PRACTICE_STEP above it, a miss
// (or a hint, or the solution) brings one PRACTICE_BACK below it; a skip stays at that level.
const PRACTICE_START = 1000; // not the pack's easiest: a new player starts near 1000
let practiceNow: string | undefined;
let practiceAim = PRACTICE_START;
let practiceUp = true;
const practiceDone = new Set<string>();

export const PRACTICE_STEP = 50;
export const PRACTICE_BACK = 100;

/** What the page asks for: the daily puzzle of a date, or the next of a theme or a level. */
export type Want = { daily?: string | null; theme?: string | null; level?: Level };

const fits = (p: Puzzle, w: Want) =>
  (!w.theme || p.themes.includes(w.theme)) && (!w.level || (p.rating >= w.level.from && p.rating < w.level.to));

// The pack easiest first, so practice climbs as it goes.
const RISING = [...STARTER].sort((a, b) => a.rating - b.rating);

/**
 * The practice puzzle to show, from the pack (or its puzzles that fit) not played yet: after a
 * solve the first at or above the aim, after a miss the last at or below it, else the nearest
 * left; once all are played, round again.
 */
export function currentPractice(w: Want = {}): Puzzle | undefined {
  const pool = RISING.filter((p) => fits(p, w));
  const now = pool.find((p) => p.id === practiceNow);
  if (now) return now;
  let left = pool.filter((p) => !practiceDone.has(p.id));
  if (left.length === 0) {
    for (const p of pool) practiceDone.delete(p.id);
    left = pool;
  }
  const pick = practiceUp
    ? (left.find((p) => p.rating >= practiceAim) ?? left.at(-1))
    : (left.filter((p) => p.rating <= practiceAim).at(-1) ?? left[0]);
  practiceNow = pick?.id;
  return pick;
}

/** A run's ladder offline: the whole pack, easiest first. */
export const practiceLadder = (): Puzzle[] => [...RISING];

/** The first try at the practice puzzle on the board: solved cleanly climbs, anything else steps back. */
export function recordPractice(solvedFirstTry: boolean): void {
  const p = STARTER.find((q) => q.id === practiceNow);
  if (!p) return;
  practiceUp = solvedFirstTry;
  practiceAim = solvedFirstTry ? p.rating + PRACTICE_STEP : p.rating - PRACTICE_BACK;
}

/** The player is done with the current practice puzzle. */
export function advancePractice(): void {
  if (practiceNow) practiceDone.add(practiceNow);
  practiceNow = undefined;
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
