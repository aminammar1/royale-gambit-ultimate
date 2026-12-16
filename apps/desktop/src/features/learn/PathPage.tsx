import { Check, Play } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { learnDb, useLearn, type LessonProgress } from "../../db/learn";
import { ThemedBoard } from "../board/ThemedBoard";
import { CHAPTERS, type Lesson } from "./course";
import { LearnMasthead } from "./LearnMasthead";
import { continueAt, figureAt, minutesLeft, recordOf, totalHours } from "./path";

/** "step 3 of 6", "puzzle 2 of 5", "done", or the lesson's size when not begun. */
function progressLine(lesson: Lesson, p: LessonProgress | undefined): string {
  if (p?.done) return "done";
  if (!p || p.at === 0) return `${lesson.steps.length} steps · ${lesson.practice.length} puzzles`;
  return p.at < lesson.steps.length
    ? `step ${p.at + 1} of ${lesson.steps.length}`
    : `puzzle ${p.at - lesson.steps.length + 1} of ${lesson.practice.length}`;
}

/**
 * Learn, the Path (design canvas "Royale Gambit v1.4: Learn", Path): nine chapters on a route,
 * the current one open; on the right where to continue and the record. Nothing is locked.
 */
export function PathPage() {
  const loaded = useLearn((s) => s.loaded);
  const progress = useLearn((s) => s.progress);
  useEffect(() => void learnDb.load(), []);

  const next = continueAt(progress);
  const record = recordOf(progress);
  const nowChapter = next?.placed.chapter.num;
  const [open, setOpen] = useState<string>();
  const openChapter = open ?? nowChapter;
  const percent = Math.round((record.done / record.lessons) * 100);
  const chapterIndex = CHAPTERS.findIndex((c) => c.num === nowChapter);

  return (
    <>
      <LearnMasthead
        kicker="Learn · The Path · Beginner"
        title="Learn"
        dateline={[
          `${record.done} of ${record.lessons} lessons · ${percent}%`,
          chapterIndex >= 0 ? `Chapter ${nowChapter} of ${CHAPTERS.at(-1)?.num}` : "The Path is done",
        ]}
      />
      <div className="flex flex-wrap gap-9 py-6">
        <section aria-labelledby="path-title" className="min-w-0 flex-[1_1_35rem]">
          <div className="flex items-baseline justify-between border-b-2 border-ink pb-2">
            <h2 id="path-title" className="font-masthead text-[length:var(--text-2xl)] font-bold">
              From your first move to your first endgame
            </h2>
            <span className="label text-ink-2">
              {CHAPTERS.length} chapters · about {totalHours()} hours
            </span>
          </div>
          <ol>
            {CHAPTERS.map((chapter, i) => {
              const done = chapter.lessons.every((l) => progress[l.id]?.done);
              const now = chapter.num === nowChapter;
              const expanded = chapter.num === openChapter;
              const last = i === CHAPTERS.length - 1;
              const count = chapter.lessons.filter((l) => progress[l.id]?.done).length;
              return (
                <li
                  key={chapter.num}
                  className="relative grid grid-cols-[2.75rem_1fr_auto] gap-3.5 border-b border-rule py-3"
                >
                  {/* The route: solid through chapters done, dashed ahead. */}
                  <span
                    aria-hidden
                    className={`absolute left-[1.3125rem] w-0.5 ${i === 0 ? "top-[1.375rem]" : "top-0"} ${last ? "h-[1.375rem]" : "bottom-0"} ${done ? "bg-ink" : "border-l-2 border-dashed border-rule"}`}
                  />
                  <span className="relative flex justify-center pt-0.5">
                    <span
                      aria-hidden
                      className={`flex size-[1.375rem] items-center justify-center rounded-[var(--radius)] ${
                        done
                          ? "bg-ink text-paper"
                          : now
                            ? "border-2 border-ink bg-paper text-ink"
                            : "border border-ink-2 bg-paper"
                      }`}
                    >
                      {done ? <Check size={14} strokeWidth={3} /> : now ? <Play size={11} fill="currentColor" /> : null}
                    </span>
                  </span>
                  <div className="min-w-0">
                    <button
                      type="button"
                      aria-expanded={expanded}
                      onClick={() => setOpen(expanded ? "" : chapter.num)}
                      className="flex flex-wrap items-baseline gap-x-2.5 text-left"
                    >
                      <span className="font-mono text-[length:var(--text-sm)] text-ink-2">{chapter.num}</span>
                      <span className="font-masthead text-[length:var(--text-xl)] leading-tight font-bold">
                        {chapter.title}
                      </span>
                      {now ? (
                        <span className="label rounded-[var(--radius)] border border-ink px-1.5 text-[0.625rem] text-ink">
                          You are here
                        </span>
                      ) : null}
                      <span className="sr-only">{done ? "(done)" : ""}</span>
                    </button>
                    {expanded ? (
                      <>
                        <p className="mt-1 mb-2.5 font-body text-ink-2 italic">{chapter.summary}</p>
                        <ul className="border-b border-rule">
                          {chapter.lessons.map((lesson, j) => {
                            const p = progress[lesson.id];
                            const current = next?.placed.lesson.id === lesson.id;
                            return (
                              <li key={lesson.id}>
                                <Link
                                  to={`/learn/lesson/${lesson.id}`}
                                  className={`grid h-[2.375rem] grid-cols-[1.375rem_1fr_9rem_6rem] items-center gap-2.5 border-t border-rule px-2.5 font-body hover:bg-ink/[0.035] ${current ? "bg-paper-2" : ""}`}
                                >
                                  <span className="font-mono text-[length:var(--text-xs)] text-ink-2">{j + 1}.</span>
                                  <span className={current ? "font-semibold" : ""}>
                                    {p?.done ? <span aria-hidden>✓ </span> : null}
                                    {lesson.name}
                                  </span>
                                  <span className="font-mono text-[length:var(--text-xs)] text-ink-2">
                                    {progressLine(lesson, p)}
                                  </span>
                                  <span className="label text-right text-ink">
                                    {current ? "Continue →" : p?.done ? "Again" : "Open"}
                                  </span>
                                </Link>
                              </li>
                            );
                          })}
                        </ul>
                      </>
                    ) : (
                      <p className="mt-1 font-body text-ink-2">
                        {chapter.lessons.map((l) => `${progress[l.id]?.done ? "✓ " : ""}${l.name}`).join("  ·  ")}
                      </p>
                    )}
                  </div>
                  <span className="pt-1 font-mono text-[length:var(--text-sm)] text-ink-2">
                    {count > 0 || now ? `${count} / ${chapter.lessons.length}` : `${chapter.lessons.length} lessons`}
                  </span>
                </li>
              );
            })}
          </ol>
        </section>

        <aside
          aria-label="Continue"
          className="min-w-[18.75rem] flex-[0_1_21.25rem] border-l border-rule pl-8 max-[1023px]:border-l-0 max-[1023px]:pl-0"
        >
          {next && loaded ? (
            <ContinueCard
              lesson={next.placed.lesson}
              chapter={next.placed.chapter.title}
              num={next.placed.chapter.num}
              n={next.placed.n}
              at={next.at}
            />
          ) : null}
          {!next && loaded ? (
            <p className="font-body text-[length:var(--text-lg)]">
              <span aria-hidden>✓ </span>You have finished the Path. Open any lesson to go over it again.
            </p>
          ) : null}
          <div className="mt-6 border-t-2 border-ink pt-2.5">
            <h2 className="font-masthead text-[length:var(--text-xl)] font-bold">Your record</h2>
            <dl className="mt-2 grid grid-cols-[1fr_auto] font-body">
              {[
                ["Lessons done", `${record.done} / ${record.lessons}`],
                ["Practice puzzles solved", `${record.solved} / ${record.puzzles}`],
                ["Solved at the first try", String(record.firstTry)],
              ].map(([term, value]) => (
                <div key={term} className="contents">
                  <dt className="border-b border-rule py-1.5">{term}</dt>
                  <dd className="numeric border-b border-rule py-1.5">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 font-body text-[length:var(--text-sm)] text-ink-2 italic">
              Nothing is locked. The order is the one we advise; open any lesson you like. Your place is kept on this
              computer.
            </p>
          </div>
        </aside>
      </div>
    </>
  );
}

function ContinueCard({
  lesson,
  chapter,
  num,
  n,
  at,
}: {
  lesson: Lesson;
  chapter: string;
  num: string;
  n: number;
  at: number;
}) {
  const figure = figureAt(lesson, at);
  const inSteps = at < lesson.steps.length;
  const total = inSteps ? lesson.steps.length : lesson.practice.length;
  const index = inSteps ? at : at - lesson.steps.length;
  return (
    <>
      <p className="label text-ink-2">{at > 0 ? "Continue where you left off" : "Up next"}</p>
      <div className="mt-2.5 border border-ink p-4">
        <ThemedBoard
          fen={figure.fen}
          orientation={figure.orientation}
          onMove={() => false}
          interactive={false}
          drawn={figure.drawn}
          lit={figure.lit}
          label={`${lesson.name}: the position where you left off`}
        />
        <p className="mt-3 font-mono text-[length:var(--text-xs)] text-ink-2">
          {num} · {chapter} · Lesson {n}
        </p>
        <p className="mt-0.5 font-masthead text-[length:var(--text-2xl)] leading-tight font-bold">{lesson.name}</p>
        <p className="mt-1.5 font-body">
          {inSteps
            ? `Step ${index + 1} of ${total}: ${lesson.steps[at].title.toLowerCase()}.`
            : `Practice: puzzle ${index + 1} of ${total}.`}
        </p>
        <div
          aria-hidden
          className="mt-3 grid gap-1"
          style={{ gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: total }, (_, i) => (
            <span key={i} className={`h-1 ${i < index ? "bg-ink" : i === index ? "bg-ink/50" : "bg-rule"}`} />
          ))}
        </div>
        <p className="mt-2 font-body text-[length:var(--text-sm)] text-ink-2">
          {inSteps ? `Then ${lesson.practice.length} practice puzzles · ` : ""}about {minutesLeft(lesson, at)} minutes
          left
        </p>
        <Link
          to={`/learn/lesson/${lesson.id}`}
          className="label mt-3.5 flex h-11 items-center justify-center rounded-[var(--radius)] border border-ink bg-ink text-[length:var(--text-sm)] text-paper hover:opacity-90"
        >
          {at > 0 ? "Continue the lesson" : "Start the lesson"}
        </Link>
      </div>
    </>
  );
}
