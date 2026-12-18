import type { RequestOptions } from "./analysis";
import type { components } from "./generated/review";
import type { ApiError } from "./problem";
import { readEvents } from "./sse";

// The review service (contracts/openapi/review.yaml): a game's moves classified, each side's
// accuracy and game rating, filled in move by move while the engine works.

export type Review = components["schemas"]["Review"];
export type ReviewPly = components["schemas"]["Ply"];
export type ReviewClass = components["schemas"]["Class"];
export type ReviewSide = components["schemas"]["Side"];
export type ReviewSummary = components["schemas"]["ReviewSummary"];
export type ReviewProgress = components["schemas"]["Progress"];
export type ReviewStats = components["schemas"]["Stats"];
export type ReviewPhase = components["schemas"]["Phase"];
export type ReviewCoach = components["schemas"]["Coach"];
export type ReviewCoachLine = ReviewCoach["lines"][number];

export type ReviewEvent =
  | { event: "ply"; ply: ReviewPly }
  | { event: "progress"; progress: ReviewProgress }
  | { event: "done"; review: Review };

type Request = (path: string, options?: RequestOptions) => Promise<Response>;

/** A game's key: SHA-256 of its start FEN, a space and its UCI moves (contracts/fixtures/review/keys.json). */
export async function gameKey(startFen: string, ucis: readonly string[]): Promise<string> {
  const bytes = new TextEncoder().encode(`${startFen} ${ucis.join(" ")}`);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The review client, on a request that a guest may make too (a guest gets a guest token). */
export function createReviewApi(request: Request) {
  const json = async <T>(path: string, options?: RequestOptions) => (await (await request(path, options)).json()) as T;
  return {
    /** Queues the review of one game (or finds the one there): 202 or 200, the review either way.
     * `gameId`: its Library id, so the Library files the review on it. */
    create: (pgn: string, gameId?: string) =>
      json<Review>("/v1/reviews", { method: "POST", json: JSON.stringify({ pgn, game_id: gameId }) }),
    get: (id: string) => json<Review>(`/v1/reviews/${encodeURIComponent(id)}`),
    cancel: async (id: string) => {
      await request(`/v1/reviews/${encodeURIComponent(id)}/job`, { method: "DELETE" });
    },
    /** The finished reviews among these games (up to 100 keys), for lists of games. */
    summaries: async (keys: readonly string[]) =>
      keys.length === 0
        ? []
        : (await json<{ reviews: ReviewSummary[] }>(`/v1/reviews?keys=${keys.slice(0, 100).join(",")}`)).reviews,
    /** The player's reviewed games summed up; `names`: their names in their games. */
    stats: (names: readonly string[], recent = 50) =>
      json<ReviewStats>(`/v1/reviews/stats?names=${encodeURIComponent(names.slice(0, 20).join(","))}&recent=${recent}`),
    /** The coach's lines for the review's key moments; `side`: the player's, when they sat at one. */
    coach: (id: string, name: string, piece: ReviewCoach["piece"], side?: "w" | "b") =>
      json<ReviewCoach>(
        `/v1/reviews/${encodeURIComponent(id)}/coach?${new URLSearchParams({ name, piece, ...(side ? { side } : {}) })}`,
      ),
    /** The review's events, from what is known already to `done`. Abort `signal` to stop following. */
    async *follow(id: string, signal?: AbortSignal): AsyncGenerator<ReviewEvent> {
      const response = await request(`/v1/reviews/${encodeURIComponent(id)}`, { accept: "text/event-stream", signal });
      if (!response.body) return;
      try {
        for await (const { event, data } of readEvents(response.body)) {
          if (event === "ply") yield { event, ply: JSON.parse(data) as ReviewPly };
          else if (event === "progress") yield { event, progress: JSON.parse(data) as ReviewProgress };
          else if (event === "done") {
            yield { event, review: JSON.parse(data) as Review };
            return;
          } else if (event === "error") throw { kind: "unexpected", message: data } satisfies ApiError;
        }
      } catch (error) {
        if (signal?.aborted) throw { kind: "cancelled" } satisfies ApiError;
        throw error;
      }
      throw { kind: "offline" } satisfies ApiError; // the stream broke before `done`
    },
  };
}

export type ReviewApi = ReturnType<typeof createReviewApi>;
