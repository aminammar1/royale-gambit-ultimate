import { gameKey, type Review } from "../../api/review";
import { fenAt, type Game } from "../../chess/game";
import { grade, pyRound, summarize, type GradedPly, type Line } from "../../chess/grading";
import { loadOpenings, positionKey } from "../../chess/openings";
import calibration from "../../chess/review-calibration.json";
import { elo, gradingLines } from "../analysis/useLiveReview";

/**
 * The review of a game on this computer, for when the review server cannot be reached: each
 * position searched on the local Stockfish at the review's depth and lines, the moves graded by
 * the review's own math (src/chess/grading.ts, held to the service's golden cases), the same
 * numbers the server gives up to the engine's search. `onUpdate` gets the review as each move is
 * graded, as the server streams it. Nothing is saved: the server's review stays the record.
 */
export async function reviewLocally(
  game: Game,
  /** The result the server is sent (`reviewPgn`): the header's, else the board's. */
  result: Review["result"],
  gameId: string | undefined,
  onUpdate: (review: Review) => void,
  signal: AbortSignal,
): Promise<Review> {
  const moves = game.plies.map((p) => p.uci);
  // As the service: a drawn game may end in a draw by claim at its last position.
  const drawn = result === "1/2-1/2";
  const elos: [number | null, number | null] = [elo(game.headers.WhiteElo), elo(game.headers.BlackElo)];
  const book = await loadOpenings();
  signal.throwIfAborted();
  // As the service: the deepest named position reached by one of the first 40 moves (never
  // the start itself).
  let opening: { eco: string; name: string } | null = null;
  for (let i = Math.min(80, moves.length); i >= 1 && !opening; i--) {
    const hit = book[positionKey(fenAt(game, i))];
    if (hit) opening = { eco: hit[0], name: hit[1] };
  }
  let review: Review = {
    id: crypto.randomUUID(),
    key: await gameKey(game.startFen, moves),
    status: "running",
    start_fen: game.startFen,
    game_id: gameId ?? null,
    white: game.headers.White ?? "?",
    black: game.headers.Black ?? "?",
    white_elo: elos[0],
    black_elo: elos[1],
    // Not shown on the page; the server's review reads them from the tags.
    speed: null,
    played_at: null,
    result,
    depth: calibration.depth,
    method: calibration.method,
    done_plies: 0,
    total_plies: moves.length,
    plies: [],
    summary: { ...summarize(game.startFen, [], [], calibration.accuracy, calibration.rating), opening: null },
    created_at: new Date().toISOString(),
  };
  signal.throwIfAborted();
  const positions: Line[][] = [];
  let plies: GradedPly[] = [];
  for (let i = 0; i <= moves.length; i++) {
    signal.throwIfAborted();
    positions.push(await gradingLines(game.startFen, moves.slice(0, i), signal, "review"));
    if (i === 0) continue;
    // The last move graded is graded again: a draw claim after it can change it.
    plies = grade(game.startFen, moves, positions, calibration.accuracy, {
      drawn,
      book,
      known: plies.slice(0, -1),
      elos,
    });
    const summary = summarize(game.startFen, plies, positions, calibration.accuracy, calibration.rating, {
      drawnAt: drawn ? moves.length : undefined,
      elos,
    });
    review = {
      ...review,
      done_plies: plies.length,
      plies,
      summary: {
        ...summary,
        // As the service sends them: each side's accuracy to one decimal.
        white: { ...summary.white, accuracy: tenth(summary.white.accuracy) },
        black: { ...summary.black, accuracy: tenth(summary.black.accuracy) },
        opening,
      },
    };
    if (i < moves.length) onUpdate(review);
  }
  return { ...review, status: "done" };
}

const tenth = (x: number | null) => (x === null ? null : pyRound(x, 1));
