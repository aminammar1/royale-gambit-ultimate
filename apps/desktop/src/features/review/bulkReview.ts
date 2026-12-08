import { create } from "zustand";
import { games, review as reviews } from "../../api";
import { toApiError, type ApiError } from "../../api/problem";
import { load } from "../../chess/game";
import { settingsDb } from "../../db/settings";
import type { MyGame } from "../profile/myGames";
import { reviewPgn } from "./reviewStore";

/** How many games one "Review unreviewed games" asks for: the newest first. */
export const BATCH = 25;
const POLL_MS = 5000;

type Waiting = { key: string; gameId?: string };

type BulkState = {
  /** Reviews asked for and not finished, by review id. */
  waiting: Record<string, Waiting>;
  asked: number;
  finished: number;
  /** Games that could not be sent (no moves, Chess960, refused). */
  skipped: number;
  error?: ApiError;
};

/** The reviews of many games at once (Profile's "Review unreviewed games"), kept outside the
 * page so they go on while the player looks elsewhere. The service runs them one after another;
 * this only sends the games and notes each review as it finishes, as the Review page does. */
export const useBulkReview = create<BulkState>(() => ({ waiting: {}, asked: 0, finished: 0, skipped: 0 }));

let timer: ReturnType<typeof setTimeout> | undefined;

/** The game's moves as the review service takes them; none for a game it cannot review. */
export async function pgnOf(g: MyGame): Promise<string | undefined> {
  const text = "pgn" in g.open ? g.open.pgn : (await games.get(g.open.id)).pgn;
  const result = load(text);
  if (!result.ok || result.game.variant === "chess960" || result.game.plies.length === 0) return undefined;
  return reviewPgn(result.game);
}

async function poll(): Promise<void> {
  timer = undefined;
  const waiting = useBulkReview.getState().waiting;
  const ids = Object.keys(waiting);
  if (ids.length === 0) return;
  try {
    const done = await reviews.summaries(ids.map((id) => waiting[id].key));
    const finished = new Set<string>();
    for (const r of done) {
      const id = ids.find((i) => waiting[i].key === r.key);
      if (!id) continue;
      const gameId = waiting[id].gameId;
      settingsDb.setReviewed([`key:${r.key}`, ...(gameId ? [`game:${gameId}`] : [])], {
        id: r.id,
        white: r.white.accuracy,
        black: r.black.accuracy,
      });
      finished.add(id);
    }
    useBulkReview.setState((s) => ({
      waiting: Object.fromEntries(Object.entries(s.waiting).filter(([id]) => !finished.has(id))),
      finished: s.finished + finished.size,
      error: undefined,
    }));
  } catch (e) {
    useBulkReview.setState({ error: toApiError(e) });
  }
  if (Object.keys(useBulkReview.getState().waiting).length) timer = setTimeout(() => void poll(), POLL_MS);
}

export const bulkReview = {
  /** Sends the newest `BATCH` of `unreviewed` for review. */
  async start(unreviewed: readonly MyGame[]): Promise<void> {
    const batch = [...unreviewed].sort((a, b) => b.playedAt - a.playedAt).slice(0, BATCH);
    useBulkReview.setState({ asked: batch.length, finished: 0, skipped: 0, error: undefined });
    for (const g of batch) {
      try {
        const pgn = await pgnOf(g);
        if (!pgn) {
          useBulkReview.setState((s) => ({ skipped: s.skipped + 1 }));
          continue;
        }
        const gameId = "id" in g.open ? g.open.id : undefined;
        const r = await reviews.create(pgn, gameId);
        useBulkReview.setState((s) => ({ waiting: { ...s.waiting, [r.id]: { key: r.key, gameId } } }));
      } catch (e) {
        const error = toApiError(e);
        if (error.kind === "offline" || error.kind === "signedOut") {
          useBulkReview.setState({ error });
          break;
        }
        useBulkReview.setState((s) => ({ skipped: s.skipped + 1 }));
      }
    }
    if (!timer) void poll();
  },
};
