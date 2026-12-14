import { create } from "zustand";
import { review as reviews } from "../../api";
import { toApiError, type ApiError } from "../../api/problem";
import type { Review } from "../../api/review";
import { load, toPgn, type Game } from "../../chess/game";
import { settingsDb } from "../../db/settings";
import { reviewLocally } from "./localReview";
import { applyEvent } from "./reviewState";

/** What the panel beside the board shows: the summary, or the moves one by one. */
export type ReviewView = "report" | "moves";

type ReviewState = {
  /** The game under review, as chess.js read it, and the PGN sent to the server. */
  game?: Game;
  pgn?: string;
  /** The Library's id when the game came from there, so its card can show the accuracies. */
  gameId?: string;
  review?: Review;
  /** The review runs on this computer: the review server could not be reached. */
  local?: boolean;
  error?: ApiError;
  /** Why a game handed to the page (or fetched from the Library) could not be opened. */
  openError?: string;
  cursor: number;
  flipped: boolean;
  view: ReviewView;
};

const EMPTY: ReviewState = { cursor: 0, flipped: false, view: "report" };

/**
 * The review on show, kept outside the page (Amine, 2026-12-08): leaving the page keeps it, and
 * the review goes on filling in meanwhile; Analysis reads it for its marks.
 */
export const useReview = create<ReviewState>(() => EMPTY);

let following: AbortController | undefined;

/** The review server cannot be reached: no connection, no answer, or the gateway finds no server. */
export const unreachable = (e: ApiError) =>
  e.kind === "offline" || e.kind === "timedOut" || (e.kind === "problem" && e.status >= 502 && e.status <= 504);

/** Starts (or finds) the review of the game on show and follows it to its end; when the review
 * server cannot be reached, the game is reviewed on this computer instead. */
async function follow(): Promise<void> {
  const { pgn, gameId } = useReview.getState();
  if (!pgn) return;
  following?.abort();
  const mine = new AbortController();
  following = mine;
  useReview.setState({ error: undefined, local: false });
  try {
    let r = await reviews.create(pgn, gameId);
    if (mine.signal.aborted) return;
    useReview.setState({ review: r });
    for await (const e of reviews.follow(r.id, mine.signal)) {
      r = applyEvent(r, e);
      useReview.setState({ review: r });
    }
    if (r.status === "done") {
      const keys = [`key:${r.key}`, ...(gameId ? [`game:${gameId}`] : [])];
      settingsDb.setReviewed(keys, { id: r.id, white: r.summary.white.accuracy, black: r.summary.black.accuracy });
    }
  } catch (e) {
    if (mine.signal.aborted) return;
    const error = toApiError(e);
    if (unreachable(error)) await followLocally(mine.signal);
    else useReview.setState({ error });
  }
}

async function followLocally(signal: AbortSignal): Promise<void> {
  const { game, pgn, gameId } = useReview.getState();
  if (!game || !pgn) return;
  useReview.setState({ local: true, review: undefined });
  // The result the server would have been sent, so a draw by claim counts as it would there.
  const result = (/\[Result "([^"]*)"\]/.exec(pgn)?.[1] ?? "*") as Review["result"];
  try {
    const done = await reviewLocally(
      game,
      result,
      gameId,
      (review) => !signal.aborted && useReview.setState({ review }),
      signal,
    );
    if (!signal.aborted) useReview.setState({ review: done });
  } catch (e) {
    if (!signal.aborted) useReview.setState({ error: toApiError(e) });
  }
}

const RESULTS = new Set(["1-0", "0-1", "1/2-1/2"]);

/** The game as reviewed: its headers kept, its result too (a resigned game is not unfinished). */
export function reviewPgn(game: Game): string {
  const said = game.headers.Result;
  return toPgn(game, said && RESULTS.has(said) ? (said as "1-0" | "0-1" | "1/2-1/2") : undefined);
}

export const reviewActions = {
  /** Opens a game for review; the same game again keeps the review on show. Returns why not. */
  open(text: string, gameId?: string): string | undefined {
    const result = load(text);
    if (!result.ok) return result.error;
    if (result.game.variant === "chess960") return "Chess960 games are not reviewed yet.";
    if (result.game.plies.length === 0) return "This game has no moves to review.";
    const pgn = reviewPgn(result.game);
    const now = useReview.getState();
    if (now.pgn === pgn && !now.error) return undefined;
    // Replaced, not merged: nothing of the last game stays.
    useReview.setState({ ...EMPTY, flipped: now.flipped, game: result.game, pgn, gameId }, true);
    void follow();
    return undefined;
  },
  /** Again after an error, or on from where a stopped review stopped. */
  retry: () => void follow(),
  /** Stops the engine; the moves graded so far stay. */
  async cancel() {
    const { review, local } = useReview.getState();
    if (local) {
      following?.abort();
      if (review) useReview.setState({ review: { ...review, status: "cancelled" } });
      return;
    }
    const id = review?.id;
    if (!id) return;
    try {
      await reviews.cancel(id);
    } catch (e) {
      useReview.setState({ error: toApiError(e) });
    }
  },
  /** Back to the import panel (another game). */
  clear() {
    following?.abort();
    useReview.setState((s) => ({ ...EMPTY, flipped: s.flipped }), true);
  },
  go: (cursor: number) => useReview.setState({ cursor }),
  flip: () => useReview.setState((s) => ({ flipped: !s.flipped })),
  show: (view: ReviewView) => useReview.setState({ view }),
};
