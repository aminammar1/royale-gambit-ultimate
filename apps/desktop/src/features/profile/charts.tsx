import { localDay } from "../puzzles/source";
import { percent, type Line, type MonthLine } from "./stats";

// The Profile's small charts, in ink only (DESIGN.md: no hues): a win is solid ink, a draw the
// rule grey, a loss hatched, so the three read apart in print, at night and without colour; every
// chart also prints its numbers.

const LOSS = "repeating-linear-gradient(135deg, var(--ink-2) 0 1.5px, transparent 1.5px 4px)";

const says = (l: Line) =>
  `${l.wins} won, ${l.draws} drawn, ${l.losses} lost: ${l.games} game${l.games === 1 ? "" : "s"}, score ${percent(l.score)}`;

/** Win, draw and loss as one bar, with the counts and the score beneath. */
export function WdlBar({ line, label, thin = false }: { line: Line; label: string; thin?: boolean }) {
  const parts = [
    { n: line.wins, word: "won", className: "bg-ink", style: {} },
    { n: line.draws, word: "drawn", className: "bg-rule", style: {} },
    { n: line.losses, word: "lost", className: "border border-ink-2", style: { backgroundImage: LOSS } },
  ];
  return (
    <div>
      <div
        role="img"
        aria-label={`${label}: ${says(line)}`}
        className={`flex gap-[2px] ${thin ? "h-2" : "h-3"} ${line.games ? "" : "border border-dashed border-rule"}`}
      >
        {parts.map((p) =>
          p.n ? (
            <span
              key={p.word}
              title={`${p.n} ${p.word} (${percent(p.n / line.games)})`}
              className={`rounded-[1px] ${p.className}`}
              style={{ ...p.style, flexGrow: p.n, flexBasis: 0 }}
            />
          ) : null,
        )}
      </div>
      {thin ? null : (
        <p className="numeric mt-1.5 flex justify-between text-[length:var(--text-sm)] text-ink-2">
          <span>
            W {line.wins} · D {line.draws} · L {line.losses}
          </span>
          <span className="text-ink">{line.games ? percent(line.score) : "—"}</span>
        </p>
      )}
    </div>
  );
}

/** The key to the bars: what solid, grey and hatched mean. */
export function WdlKey() {
  return (
    <p aria-hidden className="label flex gap-4 text-[length:var(--text-xs)] text-ink-2">
      <span className="flex items-center gap-1.5">
        <span className="inline-block size-2.5 bg-ink" /> Won
      </span>
      <span className="flex items-center gap-1.5">
        <span className="inline-block size-2.5 bg-rule" /> Drawn
      </span>
      <span className="flex items-center gap-1.5">
        <span className="inline-block size-2.5 border border-ink-2" style={{ backgroundImage: LOSS }} /> Lost
      </span>
    </p>
  );
}

/** Games month by month: a column each, stacked won (bottom), drawn and lost, its count above. */
export function MonthBars({ months }: { months: readonly MonthLine[] }) {
  const most = Math.max(1, ...months.map((m) => m.games));
  return (
    <ol className="flex h-48 items-end gap-2" aria-label="Games month by month">
      {months.map((m) => (
        <li key={m.month} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end">
          <span className="numeric text-[length:var(--text-xs)] text-ink-2">{m.games || ""}</span>
          <div
            role="img"
            aria-label={`${m.label} ${m.month.slice(0, 4)}: ${m.games ? says(m) : "no games"}`}
            title={m.games ? `${m.label}: ${says(m)}` : `${m.label}: no games`}
            className="mt-1 flex w-full max-w-9 flex-col-reverse gap-[2px]"
            style={{ height: `${(m.games / most) * 100}%`, minHeight: m.games ? 3 : 0 }}
          >
            {m.wins ? <span className="rounded-[1px] bg-ink" style={{ flexGrow: m.wins, flexBasis: 0 }} /> : null}
            {m.draws ? <span className="rounded-[1px] bg-rule" style={{ flexGrow: m.draws, flexBasis: 0 }} /> : null}
            {m.losses ? (
              <span
                className="rounded-[1px] border border-ink-2"
                style={{ flexGrow: m.losses, flexBasis: 0, backgroundImage: LOSS }}
              />
            ) : null}
          </div>
          <span className="label mt-2 border-t border-rule pt-1 text-[length:var(--text-xs)] text-ink-2">
            {m.label}
          </span>
        </li>
      ))}
    </ol>
  );
}

const CELL = 12;
const GAP = 3;
const WEEKS = 53;

/** How dark a day prints: ink at a quarter, half, three quarters or full. */
export const shadeOf = (games: number) => (games >= 7 ? 100 : games >= 4 ? 75 : games >= 2 ? 50 : games >= 1 ? 25 : 0);

/** A year of play: a square a day, a column a week (Monday on top), darker for more games. */
export function ActivityGrid({ counts, now = new Date() }: { counts: ReadonlyMap<string, number>; now?: Date }) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7));
  const start = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() - (WEEKS - 1) * 7);
  const left = 30;
  const top = 16;
  const cells: { x: number; y: number; date: string; n: number; when: Date }[] = [];
  const months: { x: number; label: string }[] = [];
  for (let w = 0; w < WEEKS; w++) {
    for (let d = 0; d < 7; d++) {
      const when = new Date(start.getFullYear(), start.getMonth(), start.getDate() + w * 7 + d);
      if (when > today) continue;
      const date = localDay(when);
      cells.push({ x: left + w * (CELL + GAP), y: top + d * (CELL + GAP), date, n: counts.get(date) ?? 0, when });
      if (when.getDate() === 1)
        months.push({ x: left + w * (CELL + GAP), label: when.toLocaleDateString("en-GB", { month: "short" }) });
    }
  }
  const width = left + WEEKS * (CELL + GAP);
  const height = top + 7 * (CELL + GAP);
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  return (
    <figure>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="block w-full"
        role="img"
        aria-label={`${total} games over the last year, on ${counts.size} days`}
      >
        {months.map((m) => (
          <text key={`${m.x}${m.label}`} x={m.x} y={10} fontSize={10} className="numeric" fill="var(--ink-2)">
            {m.label}
          </text>
        ))}
        {["Mon", "Wed", "Fri"].map((d, i) => (
          <text
            key={d}
            x={0}
            y={top + (i * 2 + 1) * (CELL + GAP) - 3}
            fontSize={10}
            className="numeric"
            fill="var(--ink-2)"
          >
            {d}
          </text>
        ))}
        {cells.map((c) => {
          const shade = shadeOf(c.n);
          return (
            <rect
              key={c.date}
              x={c.x}
              y={c.y}
              width={CELL}
              height={CELL}
              rx={1.5}
              fill={shade ? `color-mix(in srgb, var(--ink) ${shade}%, transparent)` : "transparent"}
              stroke={shade ? "none" : "var(--rule)"}
              strokeWidth={1}
            >
              <title>{`${c.when.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" })}: ${c.n ? `${c.n} game${c.n === 1 ? "" : "s"}` : "no games"}`}</title>
            </rect>
          );
        })}
      </svg>
      <figcaption
        aria-hidden
        className="label mt-2 flex items-center justify-end gap-1.5 text-[length:var(--text-xs)] text-ink-2"
      >
        Fewer
        {[0, 25, 50, 75, 100].map((s) => (
          <span
            key={s}
            className="inline-block size-2.5 rounded-[1px] border"
            style={{
              background: s ? `color-mix(in srgb, var(--ink) ${s}%, transparent)` : "transparent",
              borderColor: s ? "transparent" : "var(--rule)",
            }}
          />
        ))}
        More
      </figcaption>
    </figure>
  );
}
