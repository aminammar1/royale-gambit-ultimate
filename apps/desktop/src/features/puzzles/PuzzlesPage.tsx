import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { puzzles, type AttemptResult, type Puzzle } from "../../api";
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
import { hintSquare, judge, playerMoves, solution, startPuzzle } from "../../chess/puzzle";
import { useSettings } from "../../db/settings";
import { Button } from "../../ui/Button";
import { Kicker } from "../../ui/Kicker";
import { ProgressBar } from "../../ui/ProgressBar";
import { Masthead } from "../../ui/Masthead";
import { ThemedBoard, landingMs, type MoveGesture, type PromotionPiece } from "../board/ThemedBoard";
import { LEVEL_GOAL, levelByNumber } from "./ladder";
import { refreshPuzzleRecord, usePuzzleRecord } from "./record";
import { advancePractice, loadPuzzle, localDay, recordPractice } from "./source";
import { motifOf, promptOf, themeLabel } from "./themes";

type Phase = "loading" | "empty" | "opening" | "yours" | "reply" | "wrong" | "solved" | "shown";

/** A line of today's sheet: a puzzle tried, and what it did to the rating. */
type Entry = { number: number; label: string; correct: boolean; change: number };

// The service's climb (services/puzzles/internal/puzzle/climb.go), shown to the player.
const CLIMB_STEP = 25;
const CLIMB_MAX = 300;
const climbOf = (streak: number) => `+${Math.min(CLIMB_STEP * streak, CLIMB_MAX)}`;

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "±0");

const sound = (game: Game, afterMs: number) => {
  const ply = game.plies.at(-1);
  if (ply && useSettings.getState().sounds) void playBoardSound(soundFor(ply.san), afterMs);
};

/** What a practice run keeps, since the service keeps nothing for it. */
type Practice = { streak: number; sheet: Entry[] };

/**
 * Puzzles (board `design/newsprint/puzzles.png`): the record and today's sheet on the left, the
 * board, the puzzle and its hint on the right. The opponent's move plays itself; any mate solves.
 * Signed in, puzzles are rated by the service; otherwise the starter pack is practice.
 */
export function PuzzlesPage() {
  const edition = useEdition();
  const signedIn = useSession((s) => s.status === "signedIn");
  const [params, setParams] = useSearchParams();
  const daily = params.get("daily");
  const theme = params.get("theme");
  const levelNo = Number(params.get("level"));
  const level = levelByNumber(levelNo);
  const [levelSolved, setLevelSolved] = useState<number>();
  const countLevel = useCallback(() => {
    if (!level || !signedIn) return;
    void puzzles.progress().then(
      (p) => setLevelSolved(p.bands.find((b) => b.from === level.from)?.solved ?? 0),
      () => undefined,
    );
  }, [level, signedIn]);
  useEffect(countLevel, [countLevel]);

  const [round, setRound] = useState(0);
  const [puzzle, setPuzzle] = useState<Puzzle>();
  const [rated, setRated] = useState(false);
  const [offline, setOffline] = useState(false);
  const [phase, setPhase] = useState<Phase>("loading");
  const [game, setGame] = useState<Game>(() => newGame());
  const [selected, setSelected] = useState<string>();
  const [promotion, setPromotion] = useState<{ from: string; to: string }>();
  const [hinted, setHinted] = useState(false);
  /** The square the hint coloured, for the position it was asked in. */
  const [hintAt, setHintAt] = useState<{ square: string; ply: number }>();
  const [sent, setSent] = useState(false);
  const [retried, setRetried] = useState(false);
  const [outcome, setOutcome] = useState<AttemptResult>();
  const record = usePuzzleRecord((s) => s.record);
  const [practice, setPractice] = useState<Practice>({ streak: 0, sheet: [] });
  const timers = useRef<number[]>([]);
  // The first attempt being filed: the calendar is opened once it is, so it shows the day done.
  const filing = useRef<Promise<unknown>>(Promise.resolve());
  const navigate = useNavigate();
  const later = (fn: () => void, ms: number) => timers.current.push(window.setTimeout(fn, ms));

  useEffect(() => void refreshPuzzleRecord(), [signedIn]);

  // A new puzzle: its position first, then the opponent's move glides in.
  useEffect(() => {
    let live = true;
    void loadPuzzle(signedIn, { daily, theme, level }).then(({ puzzle: p, rated: r, offline: o }) => {
      if (!live) return;
      setPuzzle(p);
      setRated(r);
      setOffline(o);
      setHinted(false);
      setHintAt(undefined);
      setSent(false);
      setRetried(false);
      setOutcome(undefined);
      setSelected(undefined);
      setPromotion(undefined);
      if (!p) {
        setPhase("empty");
        return;
      }
      setGame(newGame(p.fen));
      setPhase("opening");
      later(() => {
        const start = startPuzzle(p);
        setGame(start);
        sound(start, landingMs());
        setPhase("yours");
      }, 700);
    });
    const pending = timers.current;
    return () => {
      live = false;
      pending.forEach((t) => window.clearTimeout(t));
      timers.current = [];
    };
    // `level` is found again from `levelNo` on each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn, daily, theme, levelNo, round]);

  const next = () => {
    if (!rated && !daily) advancePractice();
    setPhase("loading");
    if (daily) setParams({});
    else setRound((r) => r + 1);
  };

  const motif = puzzle ? motifOf(puzzle.themes) : undefined;
  const start = useMemo(() => (puzzle ? startPuzzle(puzzle) : undefined), [puzzle]);
  const side = start ? sideToMove(fenAt(start, start.plies.length)) : "w";
  const fen = fenAt(game, game.plies.length);
  const last = game.plies.at(-1);
  const check = inCheck(fen) ? kingSquare(fen, sideToMove(fen)) : undefined;
  const targets = useMemo(() => (selected ? legalTargets(fen, selected) : []), [fen, selected]);

  /** The first attempt at a puzzle goes to the service (rated) or to the practice sheet. */
  const submit = (moves: string[], correct: boolean, flags: { hint: boolean; solution_shown: boolean }) => {
    if (!puzzle || sent) return;
    setSent(true);
    const label = motifOf(puzzle.themes).label;
    if (!rated) {
      recordPractice(correct && !flags.hint && !flags.solution_shown);
      setPractice((p) => ({
        streak: correct && !flags.hint ? p.streak + 1 : 0,
        sheet: [...p.sheet, { number: puzzle.number, label, correct, change: 0 }],
      }));
      return;
    }
    filing.current = puzzles.attempt(puzzle.id, { moves, ...flags }).then(
      (r) => {
        setOutcome(r);
        void refreshPuzzleRecord();
        countLevel();
      },
      () => setOffline(true),
    );
  };

  const tryMove = (from: string, to: string, piece?: PromotionPiece, gesture: MoveGesture = "click"): boolean => {
    if (!puzzle || phase !== "yours") return false;
    if (!piece && isPromotion(fen, from, to)) {
      setPromotion({ from, to });
      setSelected(undefined);
      return false;
    }
    const r = judge(puzzle, game, from + to + (piece ?? ""));
    setSelected(undefined);
    setPromotion(undefined);
    if (r.game === game) return false; // illegal: the piece goes back
    const played = r.verdict === "continue" ? { ...r.game, plies: r.game.plies.slice(0, -1) } : r.game;
    setGame(played);
    sound(played, gesture === "drop" ? 0 : landingMs());
    if (r.verdict === "continue") {
      setPhase("reply");
      later(() => {
        setGame(r.game);
        sound(r.game, landingMs());
        setPhase("yours");
      }, landingMs() + 350);
      return true;
    }
    setPhase(r.verdict);
    submit(playerMoves(r.game), r.verdict === "solved", { hint: hinted, solution_shown: false });
    return true;
  };

  const retry = () => {
    setGame({ ...game, plies: game.plies.slice(0, -1) });
    setRetried(true);
    setPhase("yours");
  };
  const showSolution = () => {
    if (!puzzle) return;
    submit(playerMoves(game), false, { hint: hinted, solution_shown: true });
    setSelected(undefined);
    setPromotion(undefined);
    setPhase("shown");
    // Played out move by move from the opponent's first, each landing before the next starts.
    const [start, ...rest] = solution(puzzle);
    if (start) setGame(start);
    const step = landingMs() + 650;
    rest.forEach((g, i) =>
      later(
        () => {
          setGame(g);
          sound(g, landingMs());
        },
        step * (i + 1),
      ),
    );
  };
  const hint = () => {
    if (!puzzle) return;
    setHinted(true);
    setSelected(undefined);
    const square = hintSquare(puzzle, game);
    if (square) setHintAt({ square, ply: game.plies.length });
  };

  // The record: the service's when rated, this run's practice otherwise.
  const today = localDay();
  const sheet: Entry[] = rated
    ? (record?.recent ?? [])
        .filter((a) => localDay(new Date(a.at)) === today)
        .reverse()
        .map((a) => ({ number: a.number, label: motifOf(a.themes).label, correct: a.correct, change: a.rating_change }))
    : practice.sheet;
  const rating = rated ? (outcome?.rating.rating ?? record?.rating.rating) : undefined;
  const streak = rated ? (outcome?.streak ?? record?.streak ?? 0) : practice.streak;

  return (
    <>
      <Masthead
        kicker="Puzzles"
        title={
          daily
            ? "Daily puzzle"
            : theme
              ? themeLabel(theme)
              : level
                ? `Level ${level.n} · ${level.name}`
                : "Rated puzzles"
        }
        dateline={[
          `${edition} edition`,
          editionDate(new Date()),
          puzzle ? `Puzzle rated ${puzzle.rating}` : "",
          rated ? `Rating ${rating ?? "—"}` : "Practice",
        ]}
        actions={
          <>
            <Link to="/puzzles" className="label text-ink underline underline-offset-4">
              All modes
            </Link>
            {daily ? (
              <Link to={`/puzzles/daily?date=${daily}`} className="label text-ink underline underline-offset-4">
                The calendar
              </Link>
            ) : null}
            <Link to="/settings/board" className="label text-ink underline underline-offset-4">
              Board settings
            </Link>
            {daily ? null : (
              <button
                type="button"
                className="label text-ink underline underline-offset-4 disabled:opacity-50"
                onClick={next}
                disabled={phase === "loading"}
              >
                Skip
              </button>
            )}
          </>
        }
      />
      <div className="grid grid-cols-[minmax(16rem,0.8fr)_minmax(0,2.2fr)_minmax(0,1.1fr)] gap-0 py-8 max-[1279px]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section aria-labelledby="record" className="pr-8 max-[1279px]:hidden">
          <h2 id="record" className="font-masthead text-[length:var(--text-2xl)] font-bold">
            The record
          </h2>
          <dl className="mt-3 grid grid-cols-3 border-y border-ink">
            {[
              ["Streak", String(streak)],
              ["Rating", rated ? String(rating ?? "—") : "—"],
              ["Today", String(sheet.length)],
            ].map(([term, value], i) => (
              <div key={term} className={`px-2 py-3 ${i > 0 ? "border-l border-rule" : ""}`}>
                <dt className="label text-ink-2">{term}</dt>
                <dd className="numeric mt-1 text-[length:var(--text-xl)]">{value}</dd>
              </div>
            ))}
          </dl>
          {!rated && !daily ? (
            <p className="mt-3 font-body text-[length:var(--text-base)] text-ink-2">
              Practice climbs too: a puzzle solved first try brings a harder one, a miss an easier one.
            </p>
          ) : null}
          {rated && !daily && !level ? (
            <p className="mt-3 font-body text-[length:var(--text-base)] text-ink-2">
              {streak > 0
                ? `The climb, step ${streak + 1}: puzzles now aim ${climbOf(streak)} above your rating. A miss starts it again.`
                : `The climb: each puzzle solved first try aims the next ${CLIMB_STEP} points higher, up to +${CLIMB_MAX}.`}
            </p>
          ) : null}
          <p className="label mt-6 text-ink-2">Today’s sheet</p>
          {sheet.length === 0 ? (
            <p className="mt-2 border-b border-rule pb-3 font-body text-ink-2 italic">Nothing filed yet today.</p>
          ) : (
            <ul className="mt-1">
              {sheet.map((e, i) => (
                <li key={i} className="flex items-baseline gap-3 border-b border-rule py-3 font-body">
                  <span aria-hidden className={e.correct ? "text-ink" : "text-accent"}>
                    {e.correct ? "✓" : "✗"}
                  </span>
                  <span className="sr-only">{e.correct ? "Solved:" : "Missed:"}</span>
                  <span className="flex-1">{e.label}</span>
                  {rated ? <span className="numeric text-ink-2">{signed(e.change)}</span> : null}
                </li>
              ))}
            </ul>
          )}
          {!rated ? (
            <p className="mt-4 font-body text-[length:var(--text-sm)] text-ink-2 italic">
              {offline
                ? "The puzzle desk cannot be reached: practice puzzles, not rated."
                : "Practice puzzles, not rated. Sign in to keep a rating."}
            </p>
          ) : null}
        </section>

        <section
          aria-label="Puzzle board"
          className="border-l border-rule px-8 max-[1279px]:border-l-0 max-[1279px]:pl-0"
        >
          {phase === "empty" ? (
            <div className="flex h-64 items-center justify-center border border-dashed border-ink-2">
              <p className="font-body text-ink-2 italic">
                {theme || level
                  ? `No puzzle left to try ${theme ? `in ${themeLabel(theme)}` : `at level ${level?.n}`}${rated ? "" : " among the practice puzzles"}.`
                  : rated
                    ? "You have tried every puzzle in the set. More go to press soon."
                    : "No puzzles bundled."}
              </p>
            </div>
          ) : (
            <>
              <div className="mx-auto max-w-[min(100%,calc(100vh-14rem))]">
                <ThemedBoard
                  fen={fen}
                  orientation={side === "w" ? "white" : "black"}
                  onMove={(from, to, gesture) => tryMove(from, to, undefined, gesture)}
                  lastMove={last ? { from: last.from, to: last.to } : undefined}
                  check={check}
                  selected={selected}
                  hint={phase === "yours" && hintAt?.ply === game.plies.length ? hintAt.square : undefined}
                  targets={targets}
                  onPick={setSelected}
                  interactive={phase === "yours"}
                  promotion={promotion ? { square: promotion.to, color: side } : undefined}
                  onPromote={(piece) =>
                    piece && promotion ? tryMove(promotion.from, promotion.to, piece) : setPromotion(undefined)
                  }
                  label={`Board, ${side === "w" ? "White" : "Black"} to move${check ? ", in check" : ""}`}
                />
              </div>
              <p className="mx-auto mt-3 max-w-[min(100%,calc(100vh-14rem))] font-mono text-[length:var(--text-sm)] text-ink-2">
                {puzzle?.themes.includes("oneMove")
                  ? "Click a piece, then its square. One move solves it."
                  : "Click a piece, then its square. The other side answers each of your moves."}
              </p>
            </>
          )}
        </section>

        <section aria-labelledby="puzzle" className="border-l border-rule pl-8">
          {puzzle && motif ? (
            <>
              <Kicker>
                <span id="puzzle">
                  {motif.label}
                  {daily ? " · Daily" : ""}
                </span>
              </Kicker>
              {level && levelSolved !== undefined ? (
                <div className="mt-3">
                  <p className="numeric text-[length:var(--text-sm)] text-ink-2">
                    {levelSolved >= LEVEL_GOAL
                      ? `Level ${level.n} done: ${levelSolved} solved`
                      : `Level ${level.n} · ${levelSolved} of ${LEVEL_GOAL} solved`}
                  </p>
                  <ProgressBar value={levelSolved / LEVEL_GOAL} label={`Level ${level.n} progress`} className="mt-2" />
                </div>
              ) : null}
              <h2 className="mt-4 font-masthead text-[length:var(--text-3xl)] leading-tight font-bold">
                {promptOf(puzzle.themes, side)}
              </h2>
              {hinted || phase === "shown" ? (
                <p className="mt-3 font-body text-[length:var(--text-lg)] text-ink-2 italic">{motif.advice}</p>
              ) : null}
              <div className="mt-5 flex flex-wrap gap-2 border-b border-rule pb-5">
                {phase === "yours" || phase === "reply" ? (
                  <Button onClick={hint} disabled={hinted || phase !== "yours"}>
                    Hint
                  </Button>
                ) : null}
                {phase === "wrong" ? (
                  <>
                    <Button variant="primary" onClick={retry}>
                      Try again
                    </Button>
                    <Button onClick={showSolution}>Show the solution</Button>
                  </>
                ) : null}
                {phase === "yours" && sent ? <Button onClick={showSolution}>Show the solution</Button> : null}
                {(phase === "solved" || phase === "shown") && daily ? (
                  // The day's puzzle leads back to its calendar, where the day is marked as it fills in.
                  <Button
                    variant="primary"
                    onClick={() =>
                      void filing.current.finally(() => navigate(`/puzzles/daily?date=${daily}&filed=${daily}`))
                    }
                  >
                    To the calendar
                  </Button>
                ) : phase === "solved" || phase === "shown" ? (
                  <Button variant="primary" onClick={next}>
                    Next puzzle
                  </Button>
                ) : null}
              </div>
              <Status phase={phase} rated={rated} hinted={hinted} retried={retried} outcome={outcome} />
            </>
          ) : (
            <p className="font-body text-ink-2 italic">{phase === "loading" ? "Setting the position…" : ""}</p>
          )}
        </section>
      </div>
    </>
  );
}

function Status({
  phase,
  rated,
  hinted,
  retried,
  outcome,
}: {
  phase: Phase;
  rated: boolean;
  hinted: boolean;
  retried: boolean;
  outcome?: AttemptResult;
}) {
  const line = "mt-4 font-body text-[length:var(--text-lg)]";
  switch (phase) {
    case "opening":
      return <p className={`${line} text-ink-2 italic`}>The opponent moves…</p>;
    case "yours":
      return <p className={`${line} italic`}>Your move.</p>;
    case "reply":
      return <p className={`${line} italic`}>Good. Keep going.</p>;
    case "wrong":
      return (
        <p className={`${line} text-accent`} role="status">
          <span aria-hidden>✗ </span>Not the move. Try again, or see the solution.
        </p>
      );
    case "solved":
      return (
        <p className={line} role="status">
          <span aria-hidden>✓ </span>Solved.{" "}
          {!rated ? (
            <span className="text-ink-2">Practice, not rated.</span>
          ) : retried ? (
            <span className="text-ink-2">
              The first try counted{outcome?.rated ? `: ${signed(outcome.rating.rating - outcome.rating_before)}` : ""}.
            </span>
          ) : outcome && outcome.rated ? (
            <span className="numeric">
              {signed(outcome.rating.rating - outcome.rating_before)} · {outcome.rating.rating}
            </span>
          ) : outcome ? (
            <span className="text-ink-2">{hinted ? "Not rated: a hint was used." : "Not rated: tried before."}</span>
          ) : null}
        </p>
      );
    case "shown":
      return (
        <p className={`${line} text-ink-2`} role="status">
          The solution is on the board.
          {rated && outcome?.rated ? ` ${signed(outcome.rating.rating - outcome.rating_before)}.` : ""}
        </p>
      );
    default:
      return null;
  }
}
