import { useEffect, useState } from "react";
import { Link } from "react-router";
import { review as reviews, type RatingPool } from "../../api";
import { useSession } from "../../api/auth/session";
import { describeError, toApiError } from "../../api/problem";
import type { ReviewClass, ReviewStats } from "../../api/review";
import { useSettings } from "../../db/settings";
import { Button } from "../../ui/Button";
import { BATCH, bulkReview, useBulkReview } from "../review/bulkReview";
import { ClassStamp } from "../review/ClassStamp";
import { CLASS_NAMES, classColour } from "../review/reviewState";
import type { MyGame } from "./myGames";
import { Figure, Head } from "./parts";
import { percent, POOL_NAMES } from "./stats";

const CLASSES: readonly ReviewClass[] = [
  "brilliant",
  "great",
  "best",
  "excellent",
  "good",
  "book",
  "inaccuracy",
  "mistake",
  "miss",
  "blunder",
];
const PHASES = [
  ["opening", "Opening"],
  ["middlegame", "Middlegame"],
  ["endgame", "Endgame"],
] as const;

/** Moves per game: two decimals under one, so a rare class does not read 0.0. */
const perGame = (n: number, games: number) => (n / games).toFixed(n < games ? 2 : 1);
const acc = (n: number | null | undefined) => (n === null || n === undefined ? "—" : n.toFixed(1));

/** The player's reviewed games summed up by the review service; refetched as reviews finish. */
function useReviewStats(names: readonly string[]) {
  const signedIn = useSession((s) => s.status === "signedIn");
  const reviewed = useSettings((s) => Object.keys(s.reviewed).length);
  const finished = useBulkReview((s) => s.finished);
  const [state, setState] = useState<{ stats?: ReviewStats; error?: string }>({});
  const wanted = names.join(",");
  useEffect(() => {
    if (!signedIn || !wanted) return;
    let live = true;
    reviews.stats(wanted.split(","), 30).then(
      (stats) => live && setState({ stats }),
      (e: unknown) => live && setState({ error: describeError(toApiError(e)) }),
    );
    return () => {
      live = false;
    };
  }, [signedIn, wanted, reviewed, finished]);
  return { signedIn, ...state };
}

/** The player's accuracy game by game, oldest on the left, with their mean as a dashed rule. */
function AccuracyTrend({ stats }: { stats: ReviewStats }) {
  const points = [...stats.recent].reverse().filter((g) => g.accuracy !== null);
  if (points.length < 2)
    return <p className="py-4 font-body text-ink-2 italic">The trend shows from two reviewed games.</p>;
  const w = 600;
  const h = 150;
  const pad = 8;
  const values = points.map((g) => g.accuracy ?? 0);
  const low = Math.max(0, Math.floor((Math.min(...values) - 5) / 10) * 10);
  const y = (v: number) => pad + (h - 2 * pad) * (1 - (v - low) / (100 - low));
  const right = 36; // room for the scale's numbers
  const x = (i: number) => pad + ((w - pad - right) * i) / (points.length - 1);
  const mean = stats.accuracy ?? 0;
  return (
    <figure>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="h-40 w-full"
        role="img"
        aria-label={`Accuracy over your last ${points.length} reviewed games, from ${acc(values[0])} to ${acc(values.at(-1))}; mean ${acc(mean)}`}
      >
        {[low, (low + 100) / 2, 100].map((v) => (
          <g key={v}>
            <line x1={pad} x2={w - right} y1={y(v)} y2={y(v)} stroke="var(--rule)" strokeWidth={1} />
            <text x={w - pad} y={y(v) + 4} textAnchor="end" className="fill-ink-2 font-mono text-[11px]">
              {v}
            </text>
          </g>
        ))}
        <line
          x1={pad}
          x2={w - right}
          y1={y(mean)}
          y2={y(mean)}
          stroke="var(--ink-2)"
          strokeWidth={1}
          strokeDasharray="4 4"
        />
        <polyline
          points={values.map((v, i) => `${x(i)},${y(v)}`).join(" ")}
          fill="none"
          stroke="var(--ink)"
          strokeWidth={1.5}
        />
        {points.map((g, i) => (
          <circle key={g.id} cx={x(i)} cy={y(values[i])} r={3} fill="var(--ink)">
            <title>{`vs ${g.opponent}: ${acc(g.accuracy)}`}</title>
          </circle>
        ))}
      </svg>
      <figcaption className="mt-1 font-body text-[length:var(--text-sm)] text-ink-2">
        Your accuracy in your last {points.length} reviewed games, oldest first; the dashed rule is your mean.
      </figcaption>
    </figure>
  );
}

/** A labelled 0–100 bar, in ink. */
function Bar({ label, value, note }: { label: string; value: number | null; note?: string }) {
  return (
    <div className="grid grid-cols-[7rem_minmax(0,1fr)_3.5rem] items-center gap-3 py-1.5">
      <span className="font-body text-[length:var(--text-md)]">
        {label}
        {note ? <span className="block text-[length:var(--text-xs)] text-ink-2">{note}</span> : null}
      </span>
      <span className="h-2.5 border border-ink-2" aria-hidden>
        <span className="block h-full bg-ink" style={{ width: `${value ?? 0}%` }} />
      </span>
      <span className="numeric text-right">{acc(value)}</span>
    </div>
  );
}

/** Review figures on the Profile: accuracy and game rating over the reviewed games, by colour,
 * speed and phase, the moves of each class per game, the openings, and a way to review more. */
export function ReviewRecord({ names, unreviewed }: { names: readonly string[]; unreviewed: readonly MyGame[] }) {
  const { signedIn, stats, error } = useReviewStats(names);
  const bulk = useBulkReview();
  const waiting = Object.keys(bulk.waiting).length;
  const busy = waiting > 0;

  const action = (
    <div className="flex flex-wrap items-center gap-3">
      <Button
        disabled={!signedIn || busy || unreviewed.length === 0}
        onClick={() => void bulkReview.start(unreviewed)}
        title={signedIn ? undefined : "Reviews are kept for a signed-in player"}
      >
        {unreviewed.length === 0
          ? "Every game reviewed"
          : `Review ${Math.min(BATCH, unreviewed.length)} unreviewed game${Math.min(BATCH, unreviewed.length) === 1 ? "" : "s"}`}
      </Button>
      <span className="font-body text-[length:var(--text-sm)] text-ink-2" aria-live="polite">
        {busy
          ? `Reviewing: ${bulk.finished} of ${bulk.asked} done${bulk.skipped ? `, ${bulk.skipped} skipped` : ""}. It goes on while you look elsewhere.`
          : bulk.asked
            ? `${bulk.finished} reviewed${bulk.skipped ? `, ${bulk.skipped} skipped (no moves, Chess960, or refused)` : ""}.`
            : `${unreviewed.length.toLocaleString("en-GB")} of your games not reviewed yet, the newest first.`}
        {bulk.error ? ` ${describeError(bulk.error)}` : ""}
      </span>
    </div>
  );

  if (!signedIn)
    return (
      <section aria-labelledby="reviews" className="py-8">
        <Head id="reviews" title="From the reviews" />
        <p className="py-4 font-body text-[length:var(--text-md)] text-ink-2">
          <Link to="/sign-in" className="underline underline-offset-4">
            Sign in
          </Link>{" "}
          to keep your reviews: your accuracy, game rating and errors over all your games are summed up here.
        </p>
      </section>
    );

  return (
    <section aria-labelledby="reviews" className="py-8">
      <Head
        id="reviews"
        title="From the reviews"
        aside={
          stats ? `${stats.games.toLocaleString("en-GB")} reviewed game${stats.games === 1 ? "" : "s"}` : undefined
        }
      />
      <div className="mt-4">{action}</div>
      {error ? (
        <p className="mt-4 font-body text-ink-2" role="alert">
          The reviews could not be read: {error}
        </p>
      ) : null}
      {stats && stats.games > 0 ? (
        <>
          <dl className="mt-6 flex flex-wrap gap-y-4">
            <Figure label="Accuracy" value={acc(stats.accuracy)} note="mean over your reviewed games" />
            <Figure
              label="Game rating"
              value={stats.game_rating?.toString() ?? "—"}
              note={stats.game_rating ? "how strongly you played, on average" : "needs the players' ratings"}
            />
            <Figure label="As White" value={acc(stats.white.accuracy)} note={`${stats.white.games} games`} />
            <Figure label="As Black" value={acc(stats.black.accuracy)} note={`${stats.black.games} games`} />
          </dl>

          <div className="mt-8 grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-x-8 gap-y-10 max-[1199px]:grid-cols-1">
            <div>
              <h3 className="label mb-2 text-ink-2">Accuracy, game by game</h3>
              <AccuracyTrend stats={stats} />
            </div>
            <div>
              <h3 className="label mb-2 text-ink-2">By phase of the game</h3>
              {PHASES.map(([k, name]) => (
                <Bar key={k} label={name} value={stats.phases[k]} />
              ))}
              {Object.keys(stats.speeds).length ? (
                <>
                  <h3 className="label mt-5 mb-2 text-ink-2">By speed</h3>
                  {Object.entries(stats.speeds).map(([speed, m]) => (
                    <Bar
                      key={speed}
                      label={POOL_NAMES[speed as RatingPool]}
                      value={m.accuracy}
                      note={`${m.games} game${m.games === 1 ? "" : "s"}`}
                    />
                  ))}
                </>
              ) : null}
            </div>
          </div>

          <div className="mt-10 grid grid-cols-2 gap-x-8 gap-y-10 max-[1199px]:grid-cols-1">
            <div>
              <h3 className="label mb-2 text-ink-2">Your moves, per game</h3>
              <table className="w-full border-collapse text-left">
                <caption className="sr-only">Moves of each class, per game and in all</caption>
                <thead>
                  <tr className="label border-b border-rule text-[length:var(--text-xs)] text-ink-2">
                    <th className="py-2 font-medium">Class</th>
                    <th className="py-2 text-right font-medium">Per game</th>
                    <th className="py-2 text-right font-medium">In all</th>
                  </tr>
                </thead>
                <tbody>
                  {CLASSES.map((c) => {
                    const n = stats.counts[c] ?? 0;
                    return (
                      <tr key={c} className="border-b border-rule">
                        <td className="py-1.5">
                          <span className="flex items-center gap-2 font-body">
                            <ClassStamp cls={c} size={18} />
                            {CLASS_NAMES[c]}
                          </span>
                        </td>
                        <td
                          className="numeric py-1.5 text-right font-bold"
                          style={n ? { color: classColour(c) } : undefined}
                        >
                          {perGame(n, stats.games)}
                        </td>
                        <td className="numeric py-1.5 text-right text-ink-2">{n}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div>
              <h3 className="label mb-2 text-ink-2">Openings, by accuracy</h3>
              {stats.openings.length ? (
                <table className="w-full table-fixed border-collapse text-left">
                  <colgroup>
                    <col />
                    <col className="w-16" />
                    <col className="w-24" />
                    <col className="w-16" />
                  </colgroup>
                  <thead>
                    <tr className="label border-b border-rule text-[length:var(--text-xs)] text-ink-2">
                      <th className="py-2 font-medium">Opening</th>
                      <th className="py-2 text-right font-medium">Games</th>
                      <th className="py-2 text-right font-medium">Accuracy</th>
                      <th className="py-2 text-right font-medium">Score</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.openings.slice(0, 10).map((o) => (
                      <tr key={`${o.eco}${o.name}`} className="border-b border-rule">
                        <td className="truncate py-1.5 pr-3 font-body" title={`${o.name} · ${o.eco}`}>
                          {o.name}
                          <span className="numeric text-[length:var(--text-sm)] text-ink-2"> · {o.eco}</span>
                        </td>
                        <td className="numeric py-1.5 text-right">{o.games}</td>
                        <td className="numeric py-1.5 text-right">{acc(o.accuracy)}</td>
                        <td className="numeric py-1.5 text-right">{o.score === null ? "—" : percent(o.score)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="py-4 font-body text-ink-2 italic">No opening named in these games.</p>
              )}
            </div>
          </div>
        </>
      ) : stats ? (
        <p className="py-6 font-body text-[length:var(--text-md)] text-ink-2 italic">
          No game of yours reviewed yet. Review some, and your accuracy, game rating and errors are summed up here.
        </p>
      ) : null}
    </section>
  );
}
