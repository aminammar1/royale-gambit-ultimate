import { invoke } from "@tauri-apps/api/core";
import { create } from "zustand";

/** Where the player is in one lesson of the Path (src-tauri/src/db/learn.rs). */
export type LessonProgress = {
  lesson: string;
  /** The step or puzzle shown: the steps first, then the puzzles. */
  at: number;
  /** One mark per puzzle: "." not yet, "f" at the first try, "s" solved after help. */
  solved: string;
  done: boolean;
  updatedAt: number;
};

type LearnState = {
  loaded: boolean;
  /** By lesson id. */
  progress: Record<string, LessonProgress>;
};

export const useLearn = create<LearnState>(() => ({ loaded: false, progress: {} }));

/** Learn's progress, local only (v1.4): SQLite on this computer, no sync. */
export const learnDb = {
  load: async () => {
    try {
      const rows = await invoke<LessonProgress[]>("learn_progress_list");
      useLearn.setState({ loaded: true, progress: Object.fromEntries(rows.map((r) => [r.lesson, r])) });
    } catch {
      useLearn.setState({ loaded: true });
    }
  },
  /** Local first: shown at once, written behind it. */
  save: (p: Omit<LessonProgress, "updatedAt">) => {
    const row = { ...p, updatedAt: Date.now() };
    useLearn.setState((s) => ({ progress: { ...s.progress, [p.lesson]: row } }));
    invoke("learn_progress_save", { progress: row }).catch((error: unknown) =>
      // Only the next start would miss it; the lesson goes on.
      console.warn("learn progress was not saved", p.lesson, error),
    );
  },
};
