import type { HistoryPoint } from "../../api";

const W = 640;
const H = 220;
const PAD = { left: 48, right: 16, top: 28, bottom: 12 };

/** Round ticks around the ratings: 30 apart, as the board prints them. */
export function ticks(values: readonly number[], step = 30): number[] {
  const lo = Math.floor((Math.min(...values) - 10) / step) * step;
  const hi = Math.ceil((Math.max(...values) + 10) / step) * step;
  const out: number[] = [];
  for (let v = lo; v <= hi; v += step) out.push(v);
  return out;
}

/**
 * The puzzle rating over time (board `profile.png`): one ink line with square points, ruled
 * gridlines, the peak named. No fills, no colour (DESIGN.md).
 */
export function RatingChart({ points }: { points: readonly HistoryPoint[] }) {
  if (points.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center border border-rule">
        <p className="font-body text-ink-2 italic">No rated puzzles yet: the chart starts with the first.</p>
      </div>
    );
  }
  const ratings = points.map((p) => p.rating);
  const ys = ticks(ratings);
  const lo = ys[0] ?? 0;
  const hi = ys.at(-1) ?? 1;
  const x = (i: number) =>
    PAD.left +
    (points.length === 1 ? (W - PAD.left - PAD.right) / 2 : (i * (W - PAD.left - PAD.right)) / (points.length - 1));
  const y = (r: number) => PAD.top + ((hi - r) * (H - PAD.top - PAD.bottom)) / (hi - lo || 1);
  const peak = ratings.indexOf(Math.max(...ratings));
  const first = points[0];
  const last = points.at(-1);
  return (
    <figure className="border border-rule p-3">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block w-full text-ink"
        role="img"
        aria-label={`Puzzle rating from ${first?.rating} on ${first?.date} to ${last?.rating} on ${last?.date}, peak ${ratings[peak]}`}
      >
        {ys.map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} stroke="var(--rule)" strokeWidth={1} />
            <text x={4} y={y(v) + 4} className="numeric" fontSize={12} fill="var(--ink-2)">
              {v}
            </text>
          </g>
        ))}
        <polyline
          points={points.map((p, i) => `${x(i)},${y(p.rating)}`).join(" ")}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinejoin="round"
        />
        {points.map((p, i) => (
          <rect key={p.date} x={x(i) - 3} y={y(p.rating) - 3} width={6} height={6} fill="currentColor">
            <title>{`${p.date}: ${p.rating}`}</title>
          </rect>
        ))}
        <text
          x={Math.min(Math.max(x(peak), PAD.left + 30), W - PAD.right - 30)}
          y={y(ratings[peak] ?? 0) - 10}
          textAnchor="middle"
          className="numeric"
          fontSize={12}
          fill="currentColor"
        >
          {points.length > 1 ? `peak ${ratings[peak]}` : ratings[peak]}
        </text>
      </svg>
    </figure>
  );
}
