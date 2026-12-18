// The Path's plan and the player's place in it. No React, no Tauri: progress comes in as data.
import { sideToMove } from "../../chess/game";
import { lineOf } from "../../chess/lesson";
import type { PuzzleLine } from "../../chess/puzzle";
import type { LessonProgress } from "../../db/learn";
import accepted from "./course/accepted.json";
import { CHAPTERS, type Chapter, type Lesson, type Step } from "./course";

export type Placed = { chapter: Chapter; lesson: Lesson; /** In the chapter, from 1. */ n: number };

/** Every lesson in the advised order. */
export const LESSONS: readonly Placed[] = CHAPTERS.flatMap((chapter) =>
  chapter.lessons.map((lesson, i) => ({ chapter, lesson, n: i + 1 })),
);

export const placedOf = (id: string | undefined): Placed | undefined => LESSONS.find((p) => p.lesson.id === id);

/** The lesson after this one on the Path, if any. */
export function nextOf(id: string): Placed | undefined {
  const i = LESSONS.findIndex((p) => p.lesson.id === id);
  return i >= 0 ? LESSONS[i + 1] : undefined;
}

/** Steps and puzzles together: `at` runs from 0 to this, which is the end of the lesson. */
export const lengthOf = (lesson: Lesson) => lesson.steps.length + lesson.practice.length;

/** One mark per puzzle, none solved. */
export const blankMarks = (lesson: Lesson) => ".".repeat(lesson.practice.length);

/** The marks, keeping the better of the old and the new for each puzzle ('f' over 's' over '.'). */
export function bestMarks(old: string, now: string): string {
  const rank = (c: string | undefined) => (c === "f" ? 2 : c === "s" ? 1 : 0);
  return [...now].map((c, i) => (rank(old[i]) > rank(c) ? old[i] : c)).join("");
}

/** A practice puzzle as the puzzle player takes it, and the moves Stockfish accepts at its last move. */
export function puzzleOf(lesson: Lesson, i: number): { line: PuzzleLine; accept: readonly string[] } {
  const p = lesson.practice[i];
  const line = lineOf(p.fen, p.line);
  const entry = (accepted as Record<string, { key: string; accept: string[] } | undefined>)[`${lesson.id}/${i + 1}`];
  // A stale entry (the line changed since the check) accepts only the line itself; the test fails on it.
  const fresh = entry && entry.key === `${p.fen}|${line.moves.join(" ")}`;
  return { line, accept: fresh ? entry.accept : [] };
}

/** Where to go on: the newest lesson left unfinished, else the first one not done yet. */
export function continueAt(progress: Record<string, LessonProgress>): { placed: Placed; at: number } | undefined {
  const open = Object.values(progress)
    .filter((p) => !p.done && placedOf(p.lesson))
    .sort((a, b) => b.updatedAt - a.updatedAt)[0];
  if (open) {
    const placed = placedOf(open.lesson);
    if (placed) return { placed, at: Math.min(open.at, lengthOf(placed.lesson) - 1) };
  }
  const first = LESSONS.find((p) => !progress[p.lesson.id]?.done);
  return first ? { placed: first, at: progress[first.lesson.id]?.at ?? 0 } : undefined;
}

export type PathRecord = { lessons: number; done: number; puzzles: number; solved: number; firstTry: number };

export function recordOf(progress: Record<string, LessonProgress>): PathRecord {
  const marks = LESSONS.map((p) => progress[p.lesson.id]?.solved ?? "").join("");
  return {
    lessons: LESSONS.length,
    done: LESSONS.filter((p) => progress[p.lesson.id]?.done).length,
    puzzles: LESSONS.reduce((n, p) => n + p.lesson.practice.length, 0),
    solved: [...marks].filter((c) => c !== ".").length,
    firstTry: [...marks].filter((c) => c === "f").length,
  };
}

/** About how long the rest takes: half a minute a step, a minute a puzzle. */
export function minutesLeft(lesson: Lesson, at: number): number {
  const steps = Math.max(0, lesson.steps.length - at);
  const puzzles = lesson.practice.length - Math.max(0, at - lesson.steps.length);
  return Math.max(1, Math.round(steps / 2 + puzzles));
}

export const totalHours = () => Math.round(LESSONS.reduce((m, p) => m + minutesLeft(p.lesson, 0), 0) / 60);

const arrowsOf = (step: Step) =>
  (step.arrows ?? []).map((a) => {
    const [from, to] = a.split("-");
    return { from, to };
  });

/** What the board shows at `at` in a lesson: the step's figure, or the puzzle's position. */
export function figureAt(lesson: Lesson, at: number) {
  const step = lesson.steps[at];
  if (step) return { fen: step.fen, drawn: arrowsOf(step), lit: step.lit ?? [], orientation: "white" as const };
  const p = lesson.practice[at - lesson.steps.length] ?? lesson.practice[0];
  return {
    fen: p.fen,
    drawn: [],
    lit: [],
    orientation: sideToMove(p.fen) === "w" ? ("white" as const) : ("black" as const),
  };
}
