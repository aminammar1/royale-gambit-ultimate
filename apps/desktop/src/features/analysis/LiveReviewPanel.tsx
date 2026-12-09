import type { Side } from "../../chess/grading";
import calibration from "../../chess/review-calibration.json";
import { LOCAL_ENGINE } from "../../engine/local";
import { Kicker } from "../../ui/Kicker";
import { EvalGraph } from "../review/EvalGraph";
import type { LiveReview } from "./useLiveReview";

/**
 * Live accuracy under the board: each side's accuracy, the eval graph with the moves worth a look,
 * filling in as the grading engine goes through the game. The classes show on the score sheet.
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
      ? `grading ${graded} of ${moves}`
      : `${LOCAL_ENGINE.name} ${LOCAL_ENGINE.version} · depth ${calibration.depth}`;
  const side = (name: string, s: Side) => (
    <div className="min-w-0">
      <p className="truncate font-body text-[length:var(--text-sm)] text-ink-2">{name}</p>
      <p className="numeric text-[length:var(--text-2xl)] leading-tight text-ink">
        {s.accuracy !== null ? s.accuracy.toFixed(1) : "—"}
        {s.game_rating !== null ? (
          <span className="ml-2 text-[length:var(--text-sm)] text-ink-2" title="Game rating: how strongly they played">
            plays like {s.game_rating}
          </span>
        ) : null}
      </p>
    </div>
  );

  return (
    <section aria-label="Live accuracy" className="mx-auto mt-6 max-w-[min(100%,calc(100vh-14rem))]">
      <Kicker aside={status}>Live accuracy</Kicker>
      <div className="mt-3 grid grid-cols-2 gap-4">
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
