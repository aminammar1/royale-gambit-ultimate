import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { puzzles, type Puzzle, type RunMode, type RunRecord } from "../../api";
import { useSession } from "../../api/auth/session";
import { useEdition } from "../../app/edition";
import { editionDate } from "../../app/editionDate";
import { playBoardSound, soundFor } from "../../audio/boardSounds";
import {
  fenAt,
  inCheck,
  isPromotion,
  kingSquare,
  legalTargets,
  newGame,
  sideToMove,
  type Game,
} from "../../chess/game";
import { judge, startPuzzle } from "../../chess/puzzle";
import { useSettings } from "../../db/settings";
import { Button } from "../../ui/Button";
import { Kicker } from "../../ui/Kicker";
import { Masthead } from "../../ui/Masthead";
import { ProgressBar } from "../../ui/ProgressBar";
import { ThemedBoard, landingMs, type MoveGesture } from "../board/ThemedBoard";
import { usePuzzleProgress } from "./progress";
import { COMBO_EVERY, RUSH_STRIKES, clock, missed, remaining, solved, startRun, tick, type Run } from "./run";
import { practiceLadder } from "./source";
import { motifOf, promptOf } from "./themes";

const NAMES: Record<RunMode, string> = { storm: "Puzzle Storm", rush: "Puzzle Rush" };
const RULES: Record<RunMode, string> = {
  storm:
    "Three minutes. Solve as many as you can; they get harder. A mistake costs ten seconds, five in a row add three.",
  rush: "No clock. Solve as many as you can; they get harder. Three mistakes and the run is over.",
};

const sound = (game: Game, afterMs: number) => {
  const ply = game.plies.at(-1);
  if (ply && useSettings.getState().sounds) void playBoardSound(soundFor(ply.san), afterMs);
};

type Step = "opening" | "yours" | "reply" | "missed";

/**
 * A run (Storm or Rush): a ladder of puzzles rising in rating, played back to back. Unrated; the
 * app checks the moves with the same rules as the service, then files the score when signed in.
 * As on Lichess, nothing covers the board: the first puzzle is set up at once and the first move
 * starts the clock; the rules and the results read in the side column.
 */
export function RunPage({ mode }: { mode: RunMode }) {
  const edition = useEdition();
  const signedIn = useSession((s) => s.status === "signedIn");
  const best = usePuzzleProgress((s) => s.progress?.[mode] ?? undefined);
  const [ladder, setLadder] = useState<Puzzle[]>();
  const [practice, setPractice] = useState(false);
  const [run, setRun] = useState<Run>();
  const [now, setNow] = useState(() => Date.now());
  const [game, setGame] = useState<Game>(() => newGame());
  const [step, setStep] = useState<Step>("opening");
  const [selected, setSelected] = useState<string>();
  const [filed, setFiled] = useState<RunRecord>();
  const [log, setLog] = useState<Array<{ id: string; label: string; rating: number; ok: boolean }>>([]);
  const timers = useRef<number[]>([]);
  // A solve or a miss waiting to be counted: the clock does not end the run under it.
  const pending = useRef(false);
  const [runId, setRunId] = useState("");
  const later = (fn: () => void, ms: number) => timers.current.push(window.setTimeout(fn, ms));
  const clear = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  };
  useEffect(() => clear, []);
  useEffect(() => void usePuzzleProgress.getState().refresh(), [signedIn]);

  const puzzle = ladder && !run?.over ? ladder[run?.index ?? 0] : undefined;

  // The clock: every quarter second, and the run ends when it runs out.
  useEffect(() => {
    if (!run || run.over) return;
    const id = window.setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (!pending.current) setRun((r) => (r ? tick(r, t) : r));
    }, 250);
    return () => window.clearInterval(id);
  }, [run]);

  // Each puzzle: its position, then the opponent's move.
  useEffect(() => {
    if (!puzzle) return;
    clear();
    later(() => {
      setGame(newGame(puzzle.fen));
      setSelected(undefined);
      setStep("opening");
    }, 0);
    later(() => {
      const start = startPuzzle(puzzle);
      setGame(start);
      sound(start, 0);
      setStep("yours");
    }, 350);
    return clear;
  }, [puzzle]);

  // A finished run is filed once, when signed in and not practice.
  const over = run?.over ?? false;
  useEffect(() => {
    if (!over || !run || practice || !signedIn) return;
    void puzzles
      .fileRun({
        id: runId,
        mode,
        score: run.score,
        mistakes: Math.min(100, run.mistakes),
        best_combo: run.bestCombo,
        duration_ms: Math.min(3_600_000, Date.now() - run.startedAt),
      })
      .then(setFiled, () => undefined)
      .then(() => usePuzzleProgress.getState().refresh());
    // Filed when the run ends; `run` holds its final numbers then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);

  /** A fresh ladder on the board; the clock waits for the first move. */
  const begin = async () => {
    setRun(undefined);
    setFiled(undefined);
    setRunId(crypto.randomUUID());
    setLog([]);
    let l: Puzzle[] = [];
    let offline = !signedIn;
    if (signedIn) {
      try {
        l = await puzzles.run(60);
      } catch {
        offline = true;
      }
    }
    if (offline || l.length === 0) l = practiceLadder();
    setPractice(offline);
    setLadder(l);
  };

  // The ladder is set up on arrival, and again with the player's sign-in.
  useEffect(() => {
    const id = window.setTimeout(() => void begin(), 0);
    return () => window.clearTimeout(id);
    // `begin` reads the sign-in it is set up for.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn]);

  const fen = fenAt(game, game.plies.length);
  // After the run, the board stays as the last puzzle was played.
  const shown = puzzle ?? (run && ladder && run.index > 0 ? ladder[Math.min(run.index, ladder.length) - 1] : undefined);
  const side = shown ? sideToMove(fenAt(startPuzzle(shown), 1)) : "w";
  const check = inCheck(fen) ? kingSquare(fen, sideToMove(fen)) : undefined;
  const targets = selected ? legalTargets(fen, selected) : [];
  const last = game.plies.at(-1);

  const move = (from: string, to: string, gesture: MoveGesture): boolean => {
    if (!puzzle || !ladder || step !== "yours") return false;
    // Runs are fast, so no picker: a pawn reaching the last rank becomes what the line asks for
    // when it is the line's move (an underpromotion puzzle stays solvable), else a queen.
    const want = puzzle.moves[game.plies.length];
    const promo = !isPromotion(fen, from, to)
      ? ""
      : want?.startsWith(from + to)
        ? (want[4] ?? "q")
        : // Off the line, an alternative mate may need a lesser piece.
          (["q", "r", "b", "n"].find((piece) => judge(puzzle, game, from + to + piece).verdict === "solved") ?? "q");
    const r = judge(puzzle, game, from + to + promo);
    setSelected(undefined);
    if (r.game === game) return false;
    // The first move starts the run, and its clock.
    if (!run) {
      const t = Date.now();
      setNow(t);
      setRun(startRun(mode, t));
    }
    const shown = r.verdict === "continue" ? { ...r.game, plies: r.game.plies.slice(0, -1) } : r.game;
    setGame(shown);
    sound(shown, gesture === "drop" ? 0 : landingMs());
    const t = Date.now();
    if (r.verdict === "continue") {
      setStep("reply");
      later(() => {
        setGame(r.game);
        sound(r.game, 0);
        setStep("yours");
      }, landingMs() + 120);
    } else if (r.verdict === "solved") {
      setLog((l) => [{ id: puzzle.id, label: motifOf(puzzle.themes).label, rating: puzzle.rating, ok: true }, ...l]);
      // Counted at the time of the move, after the move is seen.
      pending.current = true;
      later(() => {
        pending.current = false;
        setRun((x) => (x ? solved(x, t, puzzle.rating, ladder.length) : x));
      }, landingMs() + 150);
      setStep("reply");
    } else {
      setLog((l) => [{ id: puzzle.id, label: motifOf(puzzle.themes).label, rating: puzzle.rating, ok: false }, ...l]);
      setStep("missed");
      pending.current = true;
      later(() => {
        pending.current = false;
        setRun((x) => (x ? missed(x, t, ladder.length) : x));
      }, 700);
    }
    return true;
  };

  const left = run ? remaining(run, now) : 0;
  const strikes = run?.mistakes ?? 0;

  return (
    <>
      <Masthead
        kicker="Puzzles"
        title={NAMES[mode]}
        dateline={[
          `${edition} edition`,
          editionDate(new Date()),
          best ? `Your best ${best.score}` : signedIn ? "No run filed yet" : "Practice",
          mode === "storm" ? "Three minutes" : "Three strikes",
        ]}
        actions={
          <Link to="/puzzles" className="label text-ink underline underline-offset-4">
            All modes
          </Link>
        }
      />
      <div className="grid grid-cols-[minmax(14rem,0.7fr)_minmax(0,2.2fr)_minmax(0,1fr)] py-8 max-[1279px]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section aria-label="Score" className="pr-8 max-[1279px]:hidden">
          <p className="label text-ink-2">Score</p>
          <p className="numeric text-[4rem] leading-none" aria-live="polite">
            {run?.score ?? 0}
          </p>
          {mode === "storm" ? (
            <div className="mt-6 border-t border-ink pt-3">
              <p className="label text-ink-2">Clock</p>
              <p
                className={`numeric text-[length:var(--text-3xl)] ${run && !run.over && left < 20_000 ? "font-bold underline underline-offset-4" : ""}`}
              >
                {clock(run ? left : 180_000)}
              </p>
              <p className="label mt-4 text-ink-2">Combo {run?.combo ?? 0}</p>
              <ProgressBar
                value={((run?.combo ?? 0) % COMBO_EVERY) / COMBO_EVERY}
                label={`Next bonus in ${COMBO_EVERY - ((run?.combo ?? 0) % COMBO_EVERY)} solves`}
                className="mt-2"
              />
              <p className="mt-1 font-body text-[length:var(--text-sm)] text-ink-2 italic">
                {COMBO_EVERY} in a row: three more seconds.
              </p>
            </div>
          ) : (
            <div className="mt-6 border-t border-ink pt-3">
              <p className="label text-ink-2">Strikes</p>
              <p
                className="mt-1 flex gap-3 text-[length:var(--text-3xl)]"
                aria-label={`${strikes} of ${RUSH_STRIKES} mistakes`}
              >
                {Array.from({ length: RUSH_STRIKES }, (_, i) => (
                  <span key={i} aria-hidden className={i < strikes ? "text-accent" : "text-rule"}>
                    ✗
                  </span>
                ))}
              </p>
              <p className="label mt-4 text-ink-2">In a row {run?.combo ?? 0}</p>
            </div>
          )}
          {practice ? (
            <p className="mt-6 font-body text-[length:var(--text-sm)] text-ink-2 italic">
              {signedIn ? "The puzzle desk cannot be reached: " : ""}practice puzzles, the score is not kept.
              {signedIn ? "" : " Sign in to keep your best."}
            </p>
          ) : null}
        </section>

        <section aria-label="Run board" className="border-l border-rule px-8 max-[1279px]:border-l-0 max-[1279px]:pl-0">
          <div className="relative mx-auto max-w-[min(100%,calc(100vh-14rem))]">
            <ThemedBoard
              fen={fen}
              orientation={side === "w" ? "white" : "black"}
              onMove={move}
              lastMove={last ? { from: last.from, to: last.to } : undefined}
              check={check}
              selected={selected}
              targets={targets}
              onPick={setSelected}
              interactive={!!puzzle && step === "yours"}
              label={`Board, ${side === "w" ? "White" : "Black"} to move${check ? ", in check" : ""}`}
            />
          </div>
        </section>

        <section aria-label="This puzzle" className="border-l border-rule pl-8">
          {run?.over ? (
            <div className="mb-6">
              <Results run={run} filed={filed} practice={practice || !signedIn} again={() => void begin()} />
            </div>
          ) : !run ? (
            <div className="mb-6 border-b border-ink pb-4">
              <Kicker>{NAMES[mode]}</Kicker>
              <p className="mt-3 font-body text-[length:var(--text-lg)]">{RULES[mode]}</p>
              {best ? (
                <p className="numeric mt-2 text-ink-2">
                  Your best: {best.score} · {best.runs} run{best.runs === 1 ? "" : "s"}
                </p>
              ) : null}
            </div>
          ) : null}
          {puzzle ? (
            <>
              <Kicker aside={`${puzzle.rating}`}>
                Puzzle {(run?.index ?? 0) + 1} · {motifOf(puzzle.themes).label}
              </Kicker>
              <h2 className="mt-4 font-masthead text-[length:var(--text-2xl)] leading-tight font-bold">
                {promptOf(puzzle.themes, side)}
              </h2>
              <p
                className={`mt-3 font-body text-[length:var(--text-lg)] ${step === "missed" ? "text-accent" : "italic"}`}
                role="status"
              >
                {step === "missed" ? (
                  <>
                    <span aria-hidden>✗ </span>Missed. Next one.
                  </>
                ) : step === "opening" ? (
                  "The opponent moves…"
                ) : step === "reply" ? (
                  <>
                    <span aria-hidden>✓ </span>Good.
                  </>
                ) : run ? (
                  "Your move."
                ) : (
                  <span className="font-semibold not-italic">
                    Your move{mode === "storm" ? " starts the clock" : " starts the run"}.
                  </span>
                )}
              </p>
            </>
          ) : null}
          {log.length ? (
            <ul className="mt-6 border-t border-ink" aria-label="This run">
              {log.slice(0, 12).map((e, i) => (
                <li
                  key={`${log.length - i}${e.id}`}
                  className="flex items-baseline gap-3 border-b border-rule py-2 font-body"
                >
                  <span aria-hidden className={e.ok ? "text-ink" : "text-accent"}>
                    {e.ok ? "✓" : "✗"}
                  </span>
                  <span className="sr-only">{e.ok ? "Solved:" : "Missed:"}</span>
                  <span className="flex-1">{e.label}</span>
                  <span className="numeric text-ink-2">{e.rating}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      </div>
    </>
  );
}

function Results({
  run,
  filed,
  practice,
  again,
}: {
  run: Run;
  filed?: RunRecord;
  practice: boolean;
  again: () => void;
}) {
  const why =
    run.ending === "time" ? "Time is up." : run.ending === "strikes" ? "Three strikes." : "You cleared the ladder.";
  return (
    <>
      <Kicker>{why}</Kicker>
      <p className="numeric mt-3 text-[4rem] leading-none">{run.score}</p>
      <p className="font-body text-ink-2">solved</p>
      {filed?.new_best && run.score > 0 ? (
        <p className="mt-2 font-masthead text-[length:var(--text-xl)] font-bold">A new best.</p>
      ) : filed ? (
        <p className="numeric mt-2 text-ink-2">Your best: {filed.best.score}</p>
      ) : practice ? (
        <p className="mt-2 font-body text-[length:var(--text-sm)] text-ink-2 italic">Practice: not kept.</p>
      ) : null}
      <dl className="mt-4 grid grid-cols-3 border-y border-rule">
        {[
          ["Mistakes", run.mistakes],
          ["Combo", run.bestCombo],
          ["Hardest", run.top || "—"],
        ].map(([term, value], i) => (
          <div key={term} className={`px-2 py-2 ${i ? "border-l border-rule" : ""}`}>
            <dt className="label text-[length:var(--text-xs)] whitespace-nowrap text-ink-2">{term}</dt>
            <dd className="numeric text-[length:var(--text-xl)]">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-5 flex flex-wrap gap-2 whitespace-nowrap">
        <Button variant="primary" onClick={again} autoFocus>
          Play again
        </Button>
        <Link
          to="/puzzles"
          className="label rounded-[var(--radius)] border border-ink-2 px-4 py-2.5 text-[length:var(--text-sm)] text-ink hover:border-ink"
        >
          All modes
        </Link>
      </div>
    </>
  );
}
