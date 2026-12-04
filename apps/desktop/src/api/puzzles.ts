import type { ApiClient } from "./client";
import type { components } from "./generated/puzzles";

// The puzzles service (contracts/openapi/puzzles.yaml): a signed-in player's rated puzzles.

export type Puzzle = components["schemas"]["Puzzle"];
export type PuzzleRecord = components["schemas"]["Record"];
export type AttemptResult = components["schemas"]["AttemptResult"];
export type HistoryPoint = components["schemas"]["HistoryPoint"];
export type Attempt = { moves: string[]; hint?: boolean; solution_shown?: boolean };

export function createPuzzlesApi(api: Pick<ApiClient, "get" | "post">) {
  return {
    /** A puzzle near the player's rating that they have not tried; 404 no-puzzles when none is left. */
    next: (theme?: string) => api.get<Puzzle>(`/v1/puzzles/next${theme ? `?theme=${encodeURIComponent(theme)}` : ""}`),
    /** The puzzle of the player's own day (YYYY-MM-DD). */
    daily: (date: string) => api.get<{ date: string; puzzle: Puzzle }>(`/v1/puzzles/daily?date=${date}`),
    /** Only the first attempt is rated; sending it again answers the same. */
    attempt: (id: string, a: Attempt) => api.post<AttemptResult>(`/v1/puzzles/${encodeURIComponent(id)}/attempts`, a),
    record: () => api.get<PuzzleRecord>("/v1/puzzles/me"),
    history: (days = 84) => api.get<HistoryPoint[]>(`/v1/puzzles/me/history?days=${days}`),
  };
}
