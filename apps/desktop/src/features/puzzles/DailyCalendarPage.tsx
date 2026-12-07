import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useState, type CSSProperties } from "react";
import { Link, useSearchParams } from "react-router";
import { puzzles, type DailyDay } from "../../api";
import { useSession } from "../../api/auth/session";
import { useEdition } from "../../app/edition";
import { editionDate } from "../../app/editionDate";
import { Masthead } from "../../ui/Masthead";
import { DailyPuzzle } from "./DailyPuzzle";
import { dailyPractice, localDay } from "./source";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Noon of a YYYY-MM-DD day, so no time zone moves it to another day. */
const noon = (date: string) => new Date(`${date}T12:00:00`);

/** "2026-12" of "2026-12-04". */
export const monthOf = (date: string) => date.slice(0, 7);

/** The month `n` months after `month` (before, when `n` is negative). */
export const shiftMonth = (month: string, n: number) =>
  monthOf(localDay(new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + n, 1)));

/** Every date of a month, first to last. */
export function datesOf(month: string): string[] {
  const out: string[] = [];
  for (let d = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1); monthOf(localDay(d)) === month;) {
    out.push(localDay(d));
    d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
  }
  return out;
}

/** A guest's calendar: the starter pack's puzzle of each day, picked as the service picks; nothing kept. */
export const practiceMonth = (month: string): DailyDay[] =>
  datesOf(month).flatMap((date) => {
    const puzzle = dailyPractice(date);
    return puzzle ? [{ date, puzzle, state: "untried" as const }] : [];
  });

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The daily puzzles as a calendar: any past day can be played, each marked solved or missed. */
export function DailyCalendarPage() {
  const edition = useEdition();
  const signedIn = useSession((s) => s.status === "signedIn");
  const today = localDay();
  const [params, setParams] = useSearchParams();
  const asked = params.get("date") ?? "";
  const picked = DAY.test(asked) && asked <= today ? asked : today;
  /** The day just played, back from its puzzle: its mark is drawn in as the page opens. */
  const filed = params.get("filed");
  const [month, setMonth] = useState(monthOf(picked));
  const [got, setGot] = useState<{ key: string; days: DailyDay[] }>();
  // The day last picked, still shown while another month is open.
  const [held, setHeld] = useState<DailyDay>();
  const key = `${signedIn}|${month}`;

  useEffect(() => {
    if (!signedIn) return;
    let live = true;
    puzzles.dailyMonth(month).then(
      (m) => live && setGot({ key, days: m.days }),
      () => live && setGot({ key, days: practiceMonth(month) }),
    );
    return () => {
      live = false;
    };
  }, [key, signedIn, month]);

  const days = signedIn ? (got?.key === key ? got.days : undefined) : practiceMonth(month);
  const played = (days ?? []).filter((d) => d.date <= today);
  const solved = played.filter((d) => d.state === "solved").length;
  const chosen = (days ?? []).find((d) => d.date === picked) ?? (held?.date === picked ? held : undefined);
  const lead = (noon(`${month}-01`).getDay() + 6) % 7;
  const monthName = noon(`${month}-01`).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  const pick = (d: DailyDay) => {
    setHeld(d);
    setParams({ date: d.date });
  };

  return (
    <>
      <Masthead
        kicker="Puzzles"
        title="The daily puzzle"
        dateline={[
          `${edition} edition`,
          editionDate(new Date()),
          signedIn && days ? `${solved} of ${played.length} solved in ${monthName.split(" ")[0]}` : monthName,
          signedIn ? "Rated" : "Practice",
        ]}
        actions={
          <Link to="/puzzles" className="label text-ink underline underline-offset-4">
            All modes
          </Link>
        }
      />
      <div className="grid grid-cols-[minmax(24rem,1fr)_minmax(0,1fr)] gap-0 py-8 max-[1279px]:grid-cols-1">
        <section aria-labelledby="calendar" className="pr-8 max-[1279px]:pr-0">
          <div className="flex items-baseline justify-between border-b border-ink pb-2">
            <h2 id="calendar" className="font-masthead text-[length:var(--text-2xl)] font-bold">
              {monthName}
            </h2>
            <span className="flex gap-2">
              <button
                type="button"
                aria-label="The month before"
                onClick={() => setMonth(shiftMonth(month, -1))}
                className="rounded-[var(--radius)] border border-ink-2 p-1.5 transition-colors duration-150 hover:border-ink hover:bg-paper-2"
              >
                <ChevronLeft aria-hidden size={16} strokeWidth={1.75} />
              </button>
              <button
                type="button"
                aria-label="The month after"
                disabled={month >= monthOf(today)}
                onClick={() => setMonth(shiftMonth(month, 1))}
                className="rounded-[var(--radius)] border border-ink-2 p-1.5 transition-colors duration-150 hover:border-ink hover:bg-paper-2 disabled:opacity-40 disabled:hover:bg-transparent"
              >
                <ChevronRight aria-hidden size={16} strokeWidth={1.75} />
              </button>
            </span>
          </div>
          <ol className="mt-3 grid grid-cols-7 gap-1.5" aria-label={`Daily puzzles of ${monthName}`}>
            {WEEKDAYS.map((w) => (
              <li key={w} aria-hidden className="label pb-1 text-center text-[length:var(--text-xs)] text-ink-2">
                {w}
              </li>
            ))}
            {Array.from({ length: lead }, (_, i) => (
              <li key={`lead${i}`} aria-hidden />
            ))}
            {datesOf(month).map((date) => {
              const d = days?.find((x) => x.date === date);
              const future = date > today;
              const selected = date === picked;
              const mark = d?.state === "solved" ? "✓" : d?.state === "missed" ? "✗" : "";
              const solvedDay = d?.state === "solved";
              const fresh = date === filed && !!mark;
              const said = future
                ? "not yet"
                : d?.state === "solved"
                  ? "solved"
                  : d?.state === "missed"
                    ? "missed"
                    : "not tried";
              return (
                <li key={date}>
                  <button
                    type="button"
                    disabled={future || !d}
                    aria-pressed={selected}
                    aria-label={`${editionDate(noon(date))}${d ? `, puzzle rated ${d.puzzle.rating}` : ""}: ${said}`}
                    title={d && !future ? `Rated ${d.puzzle.rating}` : undefined}
                    onClick={() => d && pick(d)}
                    style={
                      fresh
                        ? ({
                            "--day-fill": solvedDay ? (selected ? "var(--ink)" : "var(--day-done)") : "transparent",
                          } as CSSProperties)
                        : undefined
                    }
                    className={`flex h-16 w-full flex-col items-start justify-between rounded-[var(--radius)] border px-2 py-1.5 text-left transition-colors duration-150 ${
                      fresh ? `day-filed ${selected && solvedDay ? "day-filed-ink" : ""}` : ""
                    } ${
                      selected
                        ? `border-ink text-paper ${fresh && solvedDay ? "" : "bg-ink"}`
                        : solvedDay && !fresh
                          ? "day-done border-ink-2"
                          : solvedDay
                            ? "border-ink-2"
                            : date === today
                              ? "border-2 border-ink hover:bg-paper-2"
                              : future
                                ? "border-dashed border-rule text-ink-2 opacity-60"
                                : "border-rule hover:border-ink hover:bg-paper-2"
                    }`}
                  >
                    <span className="numeric text-[length:var(--text-sm)]">{Number(date.slice(8))}</span>
                    <span
                      aria-hidden
                      className={`day-mark self-end font-body text-[length:var(--text-lg)] leading-none ${
                        mark === "✗" && !selected ? "text-accent" : ""
                      }`}
                    >
                      {mark}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
          <p className="mt-4 font-body text-[length:var(--text-sm)] text-ink-2">
            {signedIn ? (
              <>
                <span aria-hidden>✓</span> solved on the first try ·{" "}
                <span aria-hidden className="text-accent">
                  ✗
                </span>{" "}
                missed. Every past day can still be played; only a first try is rated.
              </>
            ) : (
              <>
                Practice from the puzzles in the app: nothing is marked or kept.{" "}
                <Link to="/sign-in" className="text-ink underline underline-offset-4">
                  Sign in to keep your calendar.
                </Link>
              </>
            )}
          </p>
        </section>
        <section
          aria-labelledby="column"
          className="border-l border-rule pl-8 max-[1279px]:mt-8 max-[1279px]:border-t max-[1279px]:border-l-0 max-[1279px]:pt-8 max-[1279px]:pl-0"
        >
          {days && !chosen && monthOf(picked) === month ? (
            <p className="font-body text-ink-2 italic">No puzzle for this day.</p>
          ) : (
            <DailyPuzzle
              date={picked}
              puzzle={chosen?.puzzle}
              kicker={editionDate(noon(picked))}
              heading={picked === today ? "Today’s puzzle" : "Puzzle of the day"}
              state={signedIn ? (chosen?.state ?? "untried") : undefined}
              calendar={false}
            />
          )}
        </section>
      </div>
    </>
  );
}
