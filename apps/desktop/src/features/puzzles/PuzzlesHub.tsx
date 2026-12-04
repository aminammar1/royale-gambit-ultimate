import { ChevronRight } from "lucide-react";
import { useEffect } from "react";
import { Link } from "react-router";
import { useSession } from "../../api/auth/session";
import { useEdition } from "../../app/edition";
import { editionDate } from "../../app/editionDate";
import { Kicker } from "../../ui/Kicker";
import { Masthead } from "../../ui/Masthead";
import { ProgressBar } from "../../ui/ProgressBar";
import { DailyPuzzle, useDailyPuzzle } from "./DailyPuzzle";
import { levelStates, rankOf } from "./ladder";
import { usePuzzleProgress } from "./progress";
import { refreshPuzzleRecord, usePuzzleRecord } from "./record";

/**
 * The Puzzles front page: the player's record and rank, a tile for each way to play, and the daily
 * puzzle. Laid out like the Home page's headlines (no board of its own in design/newsprint yet).
 */
export function PuzzlesHub() {
  const edition = useEdition();
  const signedIn = useSession((s) => s.status === "signedIn");
  const record = usePuzzleRecord((s) => s.record);
  const progress = usePuzzleProgress((s) => s.progress);
  const daily = useDailyPuzzle();
  useEffect(() => {
    void refreshPuzzleRecord();
    void usePuzzleProgress.getState().refresh();
  }, [signedIn]);

  const rating = record?.rating.rating;
  const rank = rating !== undefined ? rankOf(rating) : undefined;
  const levels = levelStates(progress?.bands ?? [], rating ?? 0);
  // The level of the player's rating, or the first one past it still to finish.
  const current =
    levels.find((l) => l.open && !l.done && (rating ?? 0) < l.to) ??
    levels.find((l) => l.open && !l.done) ??
    levels.at(-1);
  const themesTried = progress?.themes.filter((t) => t.tried > 0).length ?? 0;

  const tiles: ReadonlyArray<{
    kicker: string;
    title: string;
    text: string;
    note?: string;
    to: string;
    action: string;
  }> = [
    {
      kicker: "Rated",
      title: "Rated puzzles",
      text: "One at a time, near your rating. Every first try moves it.",
      note: rating !== undefined ? `Rating ${rating}` : undefined,
      to: "/puzzles/solve",
      action: "Solve",
    },
    {
      kicker: "Speed · three minutes",
      title: "Puzzle Storm",
      text: "Against the clock, harder as you go. Combos buy time.",
      note: progress?.storm ? `Best ${progress.storm.score}` : undefined,
      to: "/puzzles/storm",
      action: "Start a storm",
    },
    {
      kicker: "Speed · three strikes",
      title: "Puzzle Rush",
      text: "No clock. Three mistakes and the run is over.",
      note: progress?.rush ? `Best ${progress.rush.score}` : undefined,
      to: "/puzzles/rush",
      action: "Start a rush",
    },
    {
      kicker: "Levels",
      title: "The ladder",
      text: "Twelve levels from 400 to 2800. Ten solves finish a level and open the next.",
      note: signedIn && current ? `Level ${current.n} · ${current.solved} of 10` : undefined,
      to: "/puzzles/levels",
      action: "Climb",
    },
    {
      kicker: "Daily · the calendar",
      title: "Every day’s puzzle",
      text: "One puzzle a day, the same for everyone. Missed a day? Open the calendar and play it.",
      to: "/puzzles/daily",
      action: "Open the calendar",
    },
    {
      kicker: "Themes",
      title: "Train a motif",
      text: "Forks, pins, mates in two, rook endgames: pick one and drill it.",
      note: themesTried ? `${themesTried} themes tried` : undefined,
      to: "/puzzles/themes",
      action: "Pick a theme",
    },
  ];

  return (
    <>
      <Masthead
        kicker="Puzzles"
        title="Puzzles"
        dateline={[
          `${edition} edition`,
          editionDate(new Date()),
          rank ? rank.name : "Practice",
          rating !== undefined ? `Rating ${rating}${record?.rating.provisional ? " · provisional" : ""}` : "Not rated",
        ]}
      />
      <div className="grid grid-cols-[minmax(15rem,0.75fr)_minmax(0,1.9fr)_minmax(0,1fr)] py-8 max-[1599px]:grid-cols-[minmax(15rem,0.8fr)_minmax(0,2fr)]">
        <section aria-labelledby="record" className="pr-8">
          <h2 id="record" className="font-masthead text-[length:var(--text-2xl)] font-bold">
            The record
          </h2>
          {rank && record ? (
            <>
              <p className="numeric mt-3 text-[3.5rem] leading-none">{rating}</p>
              <p className="mt-1 font-body text-[length:var(--text-lg)] italic">{rank.name}</p>
              <ProgressBar
                value={rank.progress}
                label={`Progress to ${rank.next?.name ?? "the top"}`}
                className="mt-4"
              />
              <p className="numeric mt-2 text-[length:var(--text-sm)] text-ink-2">
                {rank.next ? `${rank.next.at - (rating ?? 0)} points to ${rank.next.name}` : "The top rank"}
              </p>
              <dl className="mt-6 grid grid-cols-3 border-y border-ink">
                {[
                  ["Streak", record.streak],
                  ["Solved", record.solved],
                  ["Missed", record.failed],
                ].map(([term, value], i) => (
                  <div key={term} className={`px-2 py-3 ${i ? "border-l border-rule" : ""}`}>
                    <dt className="label text-ink-2">{term}</dt>
                    <dd className="numeric mt-1 text-[length:var(--text-xl)]">{value}</dd>
                  </div>
                ))}
              </dl>
              {record.longest_streak ? (
                <p className="mt-3 font-body text-[length:var(--text-sm)] text-ink-2">
                  Longest streak {record.longest_streak.value}
                </p>
              ) : null}
            </>
          ) : (
            <p className="mt-3 font-body text-ink-2 italic">
              {signedIn ? "Reading the record…" : "Every mode is open as practice. "}
              {signedIn ? null : (
                <Link to="/sign-in" className="text-ink not-italic underline underline-offset-4">
                  Sign in to keep a rating, your levels and your best runs.
                </Link>
              )}
            </p>
          )}
        </section>

        <section aria-labelledby="modes" className="@container border-l border-rule px-8">
          <Kicker>
            <span id="modes">Ways to play</span>
          </Kicker>
          <ul className="mt-5 grid gap-3 @min-[34rem]:grid-cols-2">
            {tiles.map((t) => (
              <li key={t.title} className="flex">
                <Link
                  to={t.to}
                  className="group flex w-full flex-col rounded-[var(--radius)] border border-ink-2 px-5 py-4 transition-colors duration-150 hover:border-ink hover:bg-paper-2"
                >
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="label text-ink-2">{t.kicker}</span>
                    {t.note ? <span className="numeric text-[length:var(--text-sm)] text-ink">{t.note}</span> : null}
                  </span>
                  <span className="mt-1 font-masthead text-[1.625rem] leading-[1.1] font-bold">{t.title}</span>
                  <span className="mt-2 mb-4 font-label text-[length:var(--text-sm)] text-ink-2">{t.text}</span>
                  <span className="label mt-auto inline-flex items-center gap-2 self-start rounded-[var(--radius)] border border-ink px-3 py-1.5 text-[length:var(--text-xs)] text-ink transition-colors duration-150 group-hover:bg-ink group-hover:text-paper">
                    {t.action}
                    <ChevronRight aria-hidden size={13} strokeWidth={1.75} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section
          aria-labelledby="column"
          className="border-l border-rule pl-8 max-[1599px]:col-span-2 max-[1599px]:mt-8 max-[1599px]:border-t max-[1599px]:border-l-0 max-[1599px]:pt-8 max-[1599px]:pl-0"
        >
          <DailyPuzzle date={daily.date} puzzle={daily.puzzle} />
        </section>
      </div>
    </>
  );
}
