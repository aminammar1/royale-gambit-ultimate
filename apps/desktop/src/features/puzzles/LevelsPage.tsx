import { useEffect } from "react";
import { Link } from "react-router";
import { useSession } from "../../api/auth/session";
import { useEdition } from "../../app/edition";
import { editionDate } from "../../app/editionDate";
import { Masthead } from "../../ui/Masthead";
import { ProgressBar } from "../../ui/ProgressBar";
import { LEVEL_GOAL, levelStates } from "./ladder";
import { usePuzzleProgress } from "./progress";
import { refreshPuzzleRecord, usePuzzleRecord } from "./record";

const stars = (n: number) => "★".repeat(n) + "☆".repeat(3 - n);

/** The ladder: twelve levels of 200 rating points; ten solves finish one and open the next. */
export function LevelsPage() {
  const edition = useEdition();
  const signedIn = useSession((s) => s.status === "signedIn");
  const progress = usePuzzleProgress((s) => s.progress);
  const rating = usePuzzleRecord((s) => s.record?.rating.rating);
  useEffect(() => {
    void refreshPuzzleRecord();
    void usePuzzleProgress.getState().refresh();
  }, [signedIn]);

  // A guest keeps no progress: every level is open as practice.
  const levels = levelStates(progress?.bands ?? [], signedIn ? (rating ?? 0) : Infinity);
  const done = levels.filter((l) => l.done).length;

  return (
    <>
      <Masthead
        kicker="Puzzles"
        title="The ladder"
        dateline={[
          `${edition} edition`,
          editionDate(new Date()),
          `${done} of ${levels.length} levels done`,
          signedIn ? `Rating ${rating ?? "—"}` : "Practice",
        ]}
        actions={
          <Link to="/puzzles" className="label text-ink underline underline-offset-4">
            All modes
          </Link>
        }
      />
      <div className="py-8">
        <p className="max-w-[48rem] font-body text-[length:var(--text-lg)] text-ink-2 italic">
          Each level holds puzzles of one 200-point band. Solve {LEVEL_GOAL} on the first try to finish it; stars are
          for accuracy. A level opens when the one before is done, or once your rating reaches it.
          {signedIn ? "" : " Sign in to keep your progress."}
        </p>
        <ol className="mt-6 border-t-2 border-ink">
          {levels.map((l) => (
            <li
              key={l.n}
              className={`grid grid-cols-[6rem_minmax(0,1fr)_minmax(10rem,16rem)_6rem_8rem] items-center gap-6 border-b border-rule py-4 ${l.open ? "" : "text-ink-2"}`}
            >
              <span className="numeric text-[length:var(--text-2xl)]">{String(l.n).padStart(2, "0")}</span>
              <span>
                <span className="block font-masthead text-[length:var(--text-xl)] font-bold">{l.name}</span>
                <span className="numeric text-[length:var(--text-sm)] text-ink-2">
                  {l.from}–{l.to - 1}
                </span>
              </span>
              <span>
                <ProgressBar
                  value={Math.min(1, l.solved / LEVEL_GOAL)}
                  label={`Level ${l.n}: ${l.solved} of ${LEVEL_GOAL}`}
                />
                <span className="numeric mt-1 block text-[length:var(--text-sm)] text-ink-2">
                  {Math.min(l.solved, LEVEL_GOAL)} of {LEVEL_GOAL}
                  {l.tried ? ` · ${Math.round((l.solved / l.tried) * 100)}% first try` : ""}
                </span>
              </span>
              <span className="text-[length:var(--text-lg)]" aria-label={`${l.stars} of 3 stars`}>
                {l.done ? stars(l.stars) : ""}
              </span>
              <span className="text-right">
                {l.open ? (
                  <Link
                    to={`/puzzles/solve?level=${l.n}`}
                    className={`label inline-block rounded-[var(--radius)] border px-4 py-2 text-[length:var(--text-sm)] transition-colors duration-150 ${l.done ? "border-ink-2 text-ink hover:border-ink" : "border-ink bg-ink text-paper hover:opacity-90"}`}
                  >
                    {l.done ? "Again" : l.solved ? "Go on" : "Play"}
                  </Link>
                ) : (
                  <span className="label text-[length:var(--text-sm)]">Locked</span>
                )}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </>
  );
}
