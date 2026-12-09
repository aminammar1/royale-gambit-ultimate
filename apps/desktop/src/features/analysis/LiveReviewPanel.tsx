import type { Side } from "../../chess/grading";
import calibration from "../../chess/review-calibration.json";
import { Kicker } from "../../ui/Kicker";
import { EvalGraph } from "../review/EvalGraph";
import { sideColors } from "../review/Plate";
import type { LiveReview } from "./useLiveReview";

/**
 * Live accuracy at the head of the moves column, in view beside the board: each side's accuracy and
 * the eval graph with the moves worth a look, filling in as the grading engine goes through the
 * game. The classes show on the score sheet below it.
 */
export function LiveReviewPanel({
  live,
  white,
  black,
  cursor,
  onGo,
}: {
  live: LiveReview;
  white: string;
  black: string;
  cursor: number;
  onGo: (ply: number) => void;
}) {
  const moves = live.total - 1;
  const graded = live.plies.length;
  const status = live.failed
    ? "stopped"
    : live.searched < live.total
      ? `${graded} of ${moves}`
      : `depth ${calibration.depth}`;
  // As on a broadcast's live view: the number large, White's box the light one, Black's the dark.
  const side = (name: string, s: Side, color: "w" | "b") => (
    <div
      className={`min-w-0 rounded-[var(--radius)] border px-2 pt-2.5 pb-1.5 text-center ${sideColors(color)}`}
      aria-label={`${name}'s accuracy: ${s.accuracy !== null ? s.accuracy.toFixed(1) : "not yet"}`}
    >
      <p className="numeric text-[length:var(--text-2xl)] leading-none font-bold">
        {s.accuracy !== null ? s.accuracy.toFixed(1) : "—"}
      </p>
      <p className="label mt-1.5 text-[length:var(--text-xs)] opacity-75">Accuracy</p>
    </div>
  );
  const rating = (s: Side) => (
    <p
      className="numeric text-center text-[length:var(--text-sm)] text-ink-2"
      title="Game rating: how strongly they played"
    >
      {s.game_rating !== null ? `plays like ${s.game_rating}` : "\u00a0"}
    </p>
  );

  return (
    <section aria-label="Live accuracy" className="mb-5 shrink-0">
      <Kicker aside={status}>Live accuracy</Kicker>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {side(white, live.summary.white, "w")}
        {side(black, live.summary.black, "b")}
      </div>
      {live.summary.white.game_rating !== null || live.summary.black.game_rating !== null ? (
        <div className="mt-1 grid grid-cols-2 gap-2">
          {rating(live.summary.white)}
          {rating(live.summary.black)}
        </div>
      ) : null}
      {/* The graph once there is a curve to draw: two graded moves. */}
      {live.plies.length >= 2 ? (
        <div className="mt-3">
          <EvalGraph plies={live.plies} total={moves} cursor={cursor} onGo={onGo} />
        </div>
      ) : null}
      {live.failed ? (
        <p role="alert" className="mt-2 font-body text-[length:var(--text-sm)] text-ink-2">
          The grading stopped: {live.failed}
        </p>
      ) : null}
    </section>
  );
}
