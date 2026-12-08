import type { ReviewPly } from "../../api/review";
import { CLASS_NAMES, MARKED, classColour, whiteCurve } from "./reviewState";

const W = 1000;
const H = 120;

/**
 * The eval graph: White's win% after each move, White's share in the board's light colour under
 * the line, Black's in its dark colour above, as the board itself prints them. The moves worth a
 * look are dots of their class's colour; a click goes to the move. While the review fills in,
 * the line grows from the left.
 */
export function EvalGraph({
  plies,
  total,
  cursor,
  onGo,
}: {
  plies: readonly ReviewPly[];
  /** Half-moves in the game: the graph's width, however many are known yet. */
  total: number;
  cursor: number;
  onGo: (ply: number) => void;
}) {
  const curve = whiteCurve(plies);
  const x = (i: number) => (total > 0 ? (i / total) * W : 0);
  const y = (wp: number) => (1 - wp / 100) * H;
  const line = curve.map((wp, i) => `${x(i).toFixed(1)},${y(wp).toFixed(1)}`);
  const area = line.length > 0 ? `0,${H} ${line.join(" ")} ${x(curve.length - 1).toFixed(1)},${H}` : "";
  const marks = plies.filter((p) => MARKED.has(p.class));

  const pick = (event: React.MouseEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const at = Math.round(((event.clientX - box.left) / box.width) * total);
    onGo(Math.max(0, Math.min(at, plies.length)));
  };

  return (
    <div
      className="relative h-24 cursor-pointer overflow-hidden rounded-[var(--radius)] bg-[var(--board-dark)]"
      onClick={pick}
      role="img"
      aria-label={`Eval graph: ${marks.map((p) => `move ${Math.ceil(p.ply / 2)} ${CLASS_NAMES[p.class]}`).join(", ") || "no move marked yet"}`}
    >
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
        {/* Until the first move is graded, the game stands level. */}
        <polygon points={area || `0,${H / 2} ${W},${H / 2} ${W},${H} 0,${H}`} className="fill-[var(--board-light)]" />
        <line
          x1={0}
          x2={W}
          y1={H / 2}
          y2={H / 2}
          className="stroke-[var(--board-arrow)]"
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
        />
        {cursor > 0 ? (
          <line
            x1={x(cursor)}
            x2={x(cursor)}
            y1={0}
            y2={H}
            className="stroke-[var(--board-arrow)]"
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
          />
        ) : null}
      </svg>
      {marks.map((p) => (
        <span
          key={p.ply}
          title={`${Math.ceil(p.ply / 2)}${p.color === "w" ? "." : "…"} ${p.san}: ${CLASS_NAMES[p.class]}`}
          className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-[2px] ring-1 ring-[var(--board-light)]"
          style={{
            left: `${(x(p.ply) / W) * 100}%`,
            top: `${Math.min(92, Math.max(8, (y(curve[p.ply] ?? 50) / H) * 100))}%`,
            background: classColour(p.class),
          }}
        />
      ))}
    </div>
  );
}
