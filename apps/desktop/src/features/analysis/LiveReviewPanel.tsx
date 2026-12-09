import type { Side } from "../../chess/grading";
import calibration from "../../chess/review-calibration.json";
import { EvalGraph } from "../review/EvalGraph";
import type { LiveReview } from "./useLiveReview";

/**
 * Live accuracy, the panel's headline as on a broadcast's live view: each side's accuracy set
 * large in its own box (the board's light square for White, its dark one for Black, in both editions), then the eval graph, both filling in as
 * the grading engine goes through the game. Each move's class shows on the score sheet below.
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
  const grading = !live.failed && live.searched < live.total;
  const box = (name: "White" | "Black", side: Side, color: "w" | "b") => (
    <div
      className={`min-w-0 rounded-[var(--radius)] border-2 border-[var(--board-dark)] px-3 py-2.5 text-center ${
        color === "w"
          ? "bg-[var(--board-light)] text-[var(--board-dark)]"
          : "bg-[var(--board-dark)] text-[var(--board-light)]"
      }`}
      aria-label={`${name}: accuracy ${side.accuracy?.toFixed(1) ?? "not yet"}`}
    >
      <p className="numeric text-[length:var(--text-3xl)] leading-none font-bold tracking-tight">
        {side.accuracy !== null ? side.accuracy.toFixed(1) : "—"}
      </p>
    </div>
  );
  const rating = (side: Side) =>
    side.game_rating !== null ? (
      <span title="Game rating: how strongly they played">plays like {side.game_rating}</span>
    ) : (
      <span aria-hidden> </span>
    );

  return (
    <section aria-label="Live accuracy" className="shrink-0">
      <p className="label mb-2 flex justify-between text-ink-2">
        <span>Accuracy</span>
        <span aria-hidden>{grading ? "live" : null}</span>
      </p>
      <div className="grid grid-cols-2 gap-3">
        {box("White", live.summary.white, "w")}
        {box("Black", live.summary.black, "b")}
      </div>
      <div className="numeric mt-1 grid grid-cols-2 gap-3 text-center text-[length:var(--text-sm)] text-ink-2">
        {rating(live.summary.white)}
        {rating(live.summary.black)}
      </div>
      <div className="mt-3">
        <EvalGraph plies={live.plies} total={moves} cursor={cursor} onGo={onGo} />
      </div>
      <p className="numeric mt-1 text-right text-[length:var(--text-xs)] text-ink-2" aria-live="polite">
        {live.failed
          ? "grading stopped"
          : grading
            ? `grading move ${live.plies.length + 1} of ${moves}`
            : `graded at depth ${calibration.depth}`}
      </p>
      {live.failed ? (
        <p role="alert" className="mt-1 font-body text-[length:var(--text-sm)] text-ink-2">
          The grading stopped: {live.failed}
        </p>
      ) : null}
    </section>
  );
}
