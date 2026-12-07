// The rules of a run, as a value that each event replaces (no React, no clock of its own: every
// step is given the time). Storm: three minutes, a mistake costs ten seconds, five in a row add
// three. Rush: no clock, the third mistake ends it.

import type { RunMode } from "../../api";

export const STORM_MS = 180_000;
export const MISTAKE_MS = 10_000;
export const COMBO_EVERY = 5;
export const COMBO_MS = 3_000;
export const RUSH_STRIKES = 3;

export type Run = {
  mode: RunMode;
  startedAt: number;
  /** Storm: when the clock runs out (moves with mistakes and combos). */
  endsAt: number;
  /** The puzzle being played, in the ladder. */
  index: number;
  score: number;
  mistakes: number;
  combo: number;
  bestCombo: number;
  /** Puzzles missed, by place in the ladder. */
  missed: number[];
  /** The highest rating solved. */
  top: number;
  over: boolean;
  /** Why it ended. */
  ending?: "time" | "strikes" | "ladder";
};

export function startRun(mode: RunMode, now: number): Run {
  return {
    mode,
    startedAt: now,
    endsAt: mode === "storm" ? now + STORM_MS : Infinity,
    index: 0,
    score: 0,
    mistakes: 0,
    combo: 0,
    bestCombo: 0,
    missed: [],
    top: 0,
    over: false,
  };
}

/** What is left on a Storm clock, in ms (Rush: Infinity). */
export const remaining = (r: Run, now: number) => Math.max(0, r.endsAt - now);

/** The clock checked: a Storm run whose time is up is over. */
export function tick(r: Run, now: number): Run {
  return !r.over && now >= r.endsAt ? { ...r, over: true, ending: "time" } : r;
}

/** The puzzle at `index` was solved (it was rated `rating`); `ladder` puzzles in all. */
export function solved(r: Run, now: number, rating: number, ladder: number): Run {
  const t = tick(r, now);
  if (t.over) return t;
  const combo = t.combo + 1;
  const next = {
    ...t,
    index: t.index + 1,
    score: t.score + 1,
    combo,
    bestCombo: Math.max(t.bestCombo, combo),
    top: Math.max(t.top, rating),
    endsAt: t.mode === "storm" && combo % COMBO_EVERY === 0 ? t.endsAt + COMBO_MS : t.endsAt,
  };
  return next.index >= ladder ? { ...next, over: true, ending: "ladder" } : next;
}

/** The puzzle at `index` was missed: on to the next, at a cost. */
export function missed(r: Run, now: number, ladder: number): Run {
  const t = tick(r, now);
  if (t.over) return t;
  const next = {
    ...t,
    index: t.index + 1,
    mistakes: t.mistakes + 1,
    combo: 0,
    missed: [...t.missed, t.index],
    endsAt: t.mode === "storm" ? t.endsAt - MISTAKE_MS : t.endsAt,
  };
  if (next.mode === "rush" && next.mistakes >= RUSH_STRIKES) return { ...next, over: true, ending: "strikes" };
  if (now >= next.endsAt) return { ...next, over: true, ending: "time" };
  return next.index >= ladder ? { ...next, over: true, ending: "ladder" } : next;
}

/** "2:05" */
export function clock(ms: number): string {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
