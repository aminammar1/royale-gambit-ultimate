import { useEffect, useState } from "react";
import { Link } from "react-router";
import { puzzles, type Puzzle } from "../../api";
import { useSession } from "../../api/auth/session";
import { fenAt, sideToMove } from "../../chess/game";
import { startPuzzle } from "../../chess/puzzle";
import { Kicker } from "../../ui/Kicker";
import { ThemedBoard } from "../board/ThemedBoard";
import { usePuzzleRecord } from "./record";
import { dailyPractice, localDay } from "./source";
import { motifOf, promptOf } from "./themes";

/** Today's puzzle: the service's when signed in, else the starter pack's, picked the same way. */
export function useDailyPuzzle(): { date: string; puzzle?: Puzzle } {
  const signedIn = useSession((s) => s.status === "signedIn");
  const date = localDay();
  const [got, setGot] = useState<{ key: string; puzzle?: Puzzle }>();
  const key = `${signedIn}|${date}`;
  useEffect(() => {
    if (!signedIn) return;
    let live = true;
    puzzles.daily(date).then(
      (d) => live && setGot({ key, puzzle: d.puzzle }),
      () => live && setGot({ key, puzzle: dailyPractice(date) }),
    );
    return () => {
      live = false;
    };
  }, [key, signedIn, date]);
  if (!signedIn) return { date, puzzle: dailyPractice(date) };
  return { date, puzzle: got?.key === key ? got.puzzle : undefined };
}

/**
 * The chess column (board `home.png`): today's puzzle, set like a newspaper problem, after the
 * opponent's move; SOLVE IT opens it on the Puzzles page.
 */
export function DailyPuzzle({
  date,
  puzzle,
  kicker = "The chess column",
  heading = "Daily puzzle",
  state,
  calendar = true,
}: {
  date: string;
  puzzle?: Puzzle;
  kicker?: string;
  heading?: string;
  /** The player's first attempt at it, on the calendar. */
  state?: "solved" | "missed" | "untried";
  /** A link to the calendar of daily puzzles (not on the calendar itself). */
  calendar?: boolean;
}) {
  const record = usePuzzleRecord((s) => s.record);
  const start = puzzle ? startPuzzle(puzzle) : undefined;
  const fen = start ? fenAt(start, start.plies.length) : undefined;
  const side = fen ? sideToMove(fen) : "w";
  const last = start?.plies.at(-1);
  const today = record?.recent.filter((a) => localDay(new Date(a.at)) === date).length ?? 0;
  return (
    <>
      <Kicker aside={puzzle ? `Rated ${puzzle.rating}` : undefined}>
        <span id="column">{kicker}</span>
      </Kicker>
      <h2 className="mt-4 font-masthead text-[length:var(--text-3xl)] font-bold">{heading}</h2>
      {puzzle && fen ? (
        <>
          <div className="mt-4 max-w-[26rem] max-[1599px]:max-w-[20rem]">
            <ThemedBoard
              fen={fen}
              orientation={side === "w" ? "white" : "black"}
              onMove={() => false}
              interactive={false}
              lastMove={last ? { from: last.from, to: last.to } : undefined}
              label={`Daily puzzle rated ${puzzle.rating}, ${side === "w" ? "White" : "Black"} to move`}
            />
          </div>
          <p className="mt-4 font-body text-[length:var(--text-xl)] font-semibold">{promptOf(puzzle.themes, side)}</p>
          <p className="mt-2 font-body text-[length:var(--text-lg)] text-ink-2 italic">
            {motifOf(puzzle.themes).advice}
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-4">
            <Link
              to={`/puzzles/solve?daily=${date}`}
              className="label rounded-[var(--radius)] border border-ink px-5 py-3 text-ink transition-colors duration-150 hover:bg-ink hover:text-paper"
            >
              {state === "solved" ? "See it again" : state === "missed" ? "Try again" : "Solve it"}
            </Link>
            {state === "solved" ? (
              <span className="font-body text-[length:var(--text-lg)]">
                <span aria-hidden>✓ </span>Solved
              </span>
            ) : state === "missed" ? (
              <span className="font-body text-[length:var(--text-lg)] text-accent">
                <span aria-hidden>✗ </span>Missed: a retry is not rated
              </span>
            ) : state ? null : record ? (
              <span className="numeric text-[length:var(--text-sm)] text-ink-2">
                Streak {record.streak} · {today} today
              </span>
            ) : null}
            {calendar ? (
              <Link to={`/puzzles/daily?date=${date}`} className="label text-ink underline underline-offset-4">
                The calendar
              </Link>
            ) : null}
          </div>
        </>
      ) : (
        <p className="mt-4 font-body text-ink-2 italic">Setting today’s position…</p>
      )}
    </>
  );
}
