import { useState, type KeyboardEvent, type PointerEvent } from "react";
import { shortDate } from "../../app/editionDate";
import type { Point } from "./stats";

const W = 720;
const H = 250;
const PAD = { left: 52, right: 20, top: 30, bottom: 30 };
const DAY = 86_400_000;

/** Round ticks around the values, at most about six: a step of 10, 20, 25, 50, 100, 200 or 250. */
export function ticks(values: readonly number[]): number[] {
  const min = Math.min(...values) - 10;
  const max = Math.max(...values) + 10;
  const step = [10, 20, 25, 50, 100, 200, 250, 500].find((s) => (max - min) / s <= 6) ?? 1000;
  const out: number[] = [];
  for (let v = Math.floor(min / step) * step; v <= Math.ceil(max / step) * step; v += step) out.push(v);
  return out;
}

/** Dates along the time axis: month starts over a long span, weeks over a short one; at most eight. */
export function timeTicks(from: number, to: number): { at: number; label: string }[] {
  const out: { at: number; label: string }[] = [];
  const start = new Date(from);
  if (to - from > 3 * 365 * DAY) {
    // Years of history (a Lichess account): one tick a year, its number.
    for (let y = start.getFullYear() + 1; new Date(y, 0, 1).getTime() <= to; y++)
      out.push({ at: new Date(y, 0, 1).getTime(), label: String(y) });
  } else if (to - from > 60 * DAY) {
    for (
      let d = new Date(start.getFullYear(), start.getMonth() + 1, 1);
      d.getTime() <= to;
      d = new Date(d.getFullYear(), d.getMonth() + 1, 1)
    )
      out.push({
        at: d.getTime(),
        // Over more than a year every label carries its year ("Apr 25"), so no month is misread.
        label:
          to - from > 365 * DAY
            ? `${d.toLocaleDateString("en-GB", { month: "short" })} ${String(d.getFullYear()).slice(2)}`
            : d.toLocaleDateString(
                "en-GB",
                d.getMonth() === 0 ? { month: "short", year: "numeric" } : { month: "short" },
              ),
      });
  } else {
    for (let t = from; t <= to; t += 7 * DAY) out.push({ at: t, label: shortDate(new Date(t)).replace(/ \d{4}$/, "") });
  }
  const stride = Math.ceil(out.length / 8);
  return out.filter((_, i) => i % stride === 0);
}

/**
 * A rating over time (board `profile.png`): one ink line on ruled gridlines, the peak named, dates
 * along the bottom. Hover or the arrow keys read any day. No fills, no colour (DESIGN.md).
 */
export function RatingChart({ points, label, empty }: { points: readonly Point[]; label: string; empty: string }) {
  const [at, setAt] = useState<number>();
  if (points.length === 0) {
    return (
      <div className="flex h-56 items-center justify-center border border-rule px-6 text-center">
        <p className="font-body text-ink-2 italic">{empty}</p>
      </div>
    );
  }
  const ratings = points.map((p) => p.rating);
  const ys = ticks(ratings);
  const lo = ys[0] ?? 0;
  const hi = ys.at(-1) ?? 1;
  const t0 = points[0]?.at ?? 0;
  const t1 = points.at(-1)?.at ?? t0;
  const x = (t: number) =>
    t1 === t0 ? (PAD.left + W - PAD.right) / 2 : PAD.left + ((t - t0) * (W - PAD.left - PAD.right)) / (t1 - t0);
  const y = (r: number) => PAD.top + ((hi - r) * (H - PAD.top - PAD.bottom)) / (hi - lo || 1);
  const peak = ratings.indexOf(Math.max(...ratings));
  const peakPoint = points[peak];
  const first = points[0];
  const last = points.at(-1);
  const shown = at === undefined ? undefined : points[at];
  const day = (t: number) => shortDate(new Date(t));

  const near = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const vx = ((e.clientX - box.left) / (box.width || 1)) * W;
    let best = 0;
    points.forEach((p, i) => {
      if (Math.abs(x(p.at) - vx) < Math.abs(x(points[best]?.at ?? 0) - vx)) best = i;
    });
    setAt(best);
  };
  const keys = (e: KeyboardEvent<SVGSVGElement>) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const from = at ?? (e.key === "ArrowLeft" ? points.length : -1);
    setAt(Math.min(points.length - 1, Math.max(0, from + (e.key === "ArrowLeft" ? -1 : 1))));
  };
  const tipX = shown ? Math.min(Math.max(x(shown.at), PAD.left + 62), W - PAD.right - 62) : 0;

  return (
    <figure className="border border-rule p-3">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block w-full touch-none text-ink outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]"
        role="img"
        tabIndex={0}
        aria-label={`${label} from ${first?.rating} on ${day(first?.at ?? 0)} to ${last?.rating} on ${day(last?.at ?? 0)}, peak ${peakPoint?.rating}. Arrow keys read each day.`}
        onPointerMove={near}
        onPointerLeave={() => setAt(undefined)}
        onKeyDown={keys}
        onBlur={() => setAt(undefined)}
      >
        {ys.map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} stroke="var(--rule)" strokeWidth={1} />
            <text x={4} y={y(v) + 4} className="numeric" fontSize={12} fill="var(--ink-2)">
              {v}
            </text>
          </g>
        ))}
        {timeTicks(t0, t1).map((t) => (
          <text
            key={t.at}
            x={x(t.at)}
            y={H - 8}
            textAnchor="middle"
            className="numeric"
            fontSize={11}
            fill="var(--ink-2)"
          >
            {t.label}
          </text>
        ))}
        <polyline
          points={points.map((p) => `${x(p.at)},${y(p.rating)}`).join(" ")}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinejoin="round"
        />
        {points.length <= 40
          ? points.map((p) => (
              <rect key={p.at} x={x(p.at) - 3} y={y(p.rating) - 3} width={6} height={6} fill="currentColor" />
            ))
          : null}
        {peakPoint ? (
          <>
            <rect x={x(peakPoint.at) - 4} y={y(peakPoint.rating) - 4} width={8} height={8} fill="currentColor" />
            <text
              x={Math.min(Math.max(x(peakPoint.at), PAD.left + 34), W - PAD.right - 34)}
              y={y(peakPoint.rating) - 12}
              textAnchor="middle"
              className="numeric"
              fontSize={12}
              fill="currentColor"
            >
              {points.length > 1 ? `peak ${peakPoint.rating}` : peakPoint.rating}
            </text>
          </>
        ) : null}
        {shown ? (
          <g aria-hidden>
            <line
              x1={x(shown.at)}
              x2={x(shown.at)}
              y1={PAD.top}
              y2={H - PAD.bottom}
              stroke="var(--ink-2)"
              strokeWidth={1}
              strokeDasharray="3 3"
            />
            <rect
              x={x(shown.at) - 5}
              y={y(shown.rating) - 5}
              width={10}
              height={10}
              fill="var(--paper)"
              stroke="currentColor"
              strokeWidth={2}
            />
            <rect
              x={tipX - 60}
              y={2}
              width={120}
              height={22}
              rx={2}
              fill="var(--paper)"
              stroke="var(--ink)"
              strokeWidth={1}
            />
            <text x={tipX} y={17} textAnchor="middle" className="numeric" fontSize={12} fill="currentColor">
              {`${day(shown.at).replace(/ \d{4}$/, "")} · ${shown.rating}`}
            </text>
          </g>
        ) : null}
      </svg>
    </figure>
  );
}
