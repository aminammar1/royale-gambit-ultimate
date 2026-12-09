import calibration from "../../chess/review-calibration.json";
import { EvalGraph } from "../review/EvalGraph";
import type { LiveReview } from "./useLiveReview";

/**
 * The live eval graph in the side panel, filling in as the grading engine goes through the game;
 * each side's accuracy stands on its plate by the board, each move's class on the score sheet.
 */
export function LiveReviewPanel({
  live,
  cursor,
  onGo,
}: {
  live: LiveReview;
  cursor: number;
  onGo: (ply: number) => void;
}) {
  const moves = live.total - 1;
  const status = live.failed
    ? "grading stopped"
    : live.searched < live.total
      ? `grading ${live.plies.length} of ${moves}`
      : `graded at depth ${calibration.depth}`;
  return (
    <section aria-label="Live accuracy" className="shrink-0">
      <EvalGraph plies={live.plies} total={moves} cursor={cursor} onGo={onGo} />
      <p className="numeric mt-1 text-right text-[length:var(--text-xs)] text-ink-2" aria-live="polite">
        {status}
      </p>
      {live.failed ? (
        <p role="alert" className="mt-1 font-body text-[length:var(--text-sm)] text-ink-2">
          The grading stopped: {live.failed}
        </p>
      ) : null}
    </section>
  );
}
