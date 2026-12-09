import type { Side } from "../../chess/grading";
import calibration from "../../chess/review-calibration.json";
import { Kicker } from "../../ui/Kicker";
import { EvalGraph } from "../review/EvalGraph";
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
  const side = (name: string, s: Side) => (
    <div className="min-w-0 border border-rule px-2 py-1.5 text-center">
      <p className="numeric text-[length:var(--text-2xl)] leading-tight text-ink">
        {s.accuracy !== null ? s.accuracy.toFixed(1) : "—"}
      </p>
      <p className="truncate font-body text-[length:var(--text-sm)] text-ink-2" title={name}>
        {name}
      </p>
      {s.game_rating !== null ? (
        <p className="numeric text-[length:var(--text-sm)] text-ink-2" title="Game rating: how strongly they played">
          plays like {s.game_rating}
        </p>
      ) : null}
    </div>
  );

  return (
    <section aria-label="Live accuracy" className="mb-5">
      <Kicker aside={status}>Accuracy</Kicker>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {side(white, live.summary.white)}
        {side(black, live.summary.black)}
      </div>
      <div className="mt-3">
        <EvalGraph plies={live.plies} total={moves} cursor={cursor} onGo={onGo} />
      </div>
      {live.failed ? (
        <p role="alert" className="mt-2 font-body text-[length:var(--text-sm)] text-ink-2">
          The grading stopped: {live.failed}
        </p>
      ) : null}
    </section>
  );
}
