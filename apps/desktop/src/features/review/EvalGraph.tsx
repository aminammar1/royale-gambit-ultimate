import type { ReviewPly } from "../../api/review";
import { isError, whiteCurve } from "./reviewState";

const W = 1000;
const H = 120;

/**
 * The eval graph (board game-review.png): White's win% as one ink line, White above the
 * middle, no fills. Mistakes are marked with a red square and their sign; a click goes to the
 * move. While the review fills in, the line grows from the left.
 */
export function EvalGraph({
  plies,
  total,
  cursor,
  onGo,
}: {
  plies: readonly ReviewPly[];
  /** Moves in the game: the graph's width, however many are known yet. */
  total: number;
  cursor: number;
  onGo: (ply: number) => void;
}) {
  const curve = whiteCurve(plies);
  const x = (i: number) => (total > 0 ? (i / total) * W : 0);
  const y = (wp: number) => (1 - wp / 100) * H;
  const points = curve.map((wp, i) => `${x(i).toFixed(1)},${y(wp).toFixed(1)}`).join(" ");
  const marks = plies.filter((p) => isError(p.class));

  const pick = (event: React.MouseEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const at = Math.round(((event.clientX - box.left) / box.width) * total);
    onGo(Math.max(0, Math.min(at, plies.length)));
  };

  return (
    <div
      className="relative h-28 cursor-pointer border border-ink-2"
      onClick={pick}
      role="img"
      aria-label={`Eval graph, ${plies.length} of ${total} moves`}
    >
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
        <line
          x1={0}
          x2={W}
          y1={H / 2}
          y2={H / 2}
          className="stroke-rule"
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
        />
        {points ? (
          <polyline
            points={points}
            fill="none"
            className="stroke-ink"
            strokeWidth={1.5}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        ) : null}
        {cursor > 0 ? (
          <line
            x1={x(cursor)}
            x2={x(cursor)}
            y1={0}
            y2={H}
            className="stroke-ink"
            strokeWidth={1}
            strokeDasharray="3 3"
            vectorEffect="non-scaling-stroke"
          />
        ) : null}
      </svg>
      {marks.map((p) => {
        const wp = curve[p.ply] ?? 50;
        const sign = p.class === "blunder" ? "??" : p.class === "mistake" ? "?" : "✕";
        return (
          <span
            key={p.ply}
            aria-hidden
            className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${(x(p.ply) / W) * 100}%`, top: `${(y(wp) / H) * 100}%` }}
          >
            <span className="block size-2 bg-accent" />
            {/* Near the top, the sign goes under the square, inside the frame. */}
            <span
              className={`absolute left-1/2 -translate-x-1/2 font-mono text-[length:var(--text-xs)] font-bold text-accent ${
                wp > 80 ? "top-3" : "bottom-3"
              }`}
            >
              {sign}
            </span>
          </span>
        );
      })}
    </div>
  );
}
