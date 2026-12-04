import type { ApiClient } from "./client";
import type { components } from "./generated/puzzles";

// The puzzles service (contracts/openapi/puzzles.yaml): a signed-in player's rated puzzles.

export type Puzzle = components["schemas"]["Puzzle"];
export type PuzzleRecord = components["schemas"]["Record"];
export type AttemptResult = components["schemas"]["AttemptResult"];
export type HistoryPoint = components["schemas"]["HistoryPoint"];
export type Attempt = { moves: string[]; hint?: boolean; solution_shown?: boolean };
export type RunMode = components["schemas"]["Mode"];
export type RunRequest = components["schemas"]["RunRequest"];
export type RunRecord = components["schemas"]["RunRecord"];
export type RunBest = components["schemas"]["RunBest"];
export type ThemeCount = components["schemas"]["ThemeCount"];
export type Progress = components["schemas"]["Progress"];
export type DailyDay = components["schemas"]["DailyDay"];
export type DailyMonth = components["schemas"]["DailyMonth"];
/** What `next` narrows to: a theme, a rating band [min, max) for a level. */
export type NextFilter = { theme?: string; min?: number; max?: number };

export function createPuzzlesApi(api: Pick<ApiClient, "get" | "post">) {
  return {
    /** A puzzle near the player's rating that they have not tried; 404 no-puzzles when none is left. */
    next: (f: NextFilter = {}) => {
      const q = new URLSearchParams();
      if (f.theme) q.set("theme", f.theme);
      if (f.min !== undefined) q.set("min", String(f.min));
      if (f.max !== undefined) q.set("max", String(f.max));
      const text = q.toString();
      return api.get<Puzzle>(`/v1/puzzles/next${text ? `?${text}` : ""}`);
    },
    /** The puzzle of the player's own day (YYYY-MM-DD). */
    daily: (date: string) => api.get<{ date: string; puzzle: Puzzle }>(`/v1/puzzles/daily?date=${date}`),
    /** Only the first attempt is rated; sending it again answers the same. */
    /** The calendar: every day of a month (YYYY-MM) with its puzzle and the player's result. */
    dailyMonth: (month: string) => api.get<DailyMonth>(`/v1/puzzles/me/daily?month=${month}`),
    attempt: (id: string, a: Attempt) => api.post<AttemptResult>(`/v1/puzzles/${encodeURIComponent(id)}/attempts`, a),
    record: () => api.get<PuzzleRecord>("/v1/puzzles/me"),
    history: (days = 84) => api.get<HistoryPoint[]>(`/v1/puzzles/me/history?days=${days}`),
    /** A run's ladder: puzzles rising in rating, easiest first. */
    run: (count = 60) => api.get<Puzzle[]>(`/v1/puzzles/run?count=${count}`),
    /** Files a finished run; the player's best in that mode. */
    fileRun: (r: RunRequest) => api.post<RunRecord>("/v1/puzzles/runs", r),
    themes: () => api.get<ThemeCount[]>("/v1/puzzles/themes"),
    progress: () => api.get<Progress>("/v1/puzzles/me/progress"),
  };
}
