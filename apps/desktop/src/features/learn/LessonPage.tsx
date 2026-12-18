import { Check } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";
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
import { judgeLesson } from "../../chess/lesson";
import { hintSquare, solution } from "../../chess/puzzle";
import { learnDb, useLearn } from "../../db/learn";
import { useSettings } from "../../db/settings";
import { Button } from "../../ui/Button";
import { landingMs, ThemedBoard, type MoveGesture, type PromotionPiece } from "../board/ThemedBoard";
import { piecesFor } from "../board/pieces";
import type { Lesson } from "./course";
import { LearnMasthead } from "./LearnMasthead";
import {
  bestMarks,
  blankMarks,
  figureAt,
  lengthOf,
  minutesLeft,
  nextOf,
  placedOf,
  puzzleOf,
  type Placed,
} from "./path";

const sound = (game: Game, afterMs: number) => {
  const ply = game.plies.at(-1);
  if (ply && useSettings.getState().sounds) void playBoardSound(soundFor(ply.san), afterMs);
};

const BOARD_WIDTH = "max-w-[min(100%,calc(100vh-15rem))]";

/** The route: a lesson by its id, remounted for each lesson. */
export function LessonRoute() {
  const { id } = useParams();
  const placed = placedOf(id);
  if (!placed)
    return (
      <p className="py-12 font-body text-ink-2 italic">
        No such lesson.{" "}
        <Link to="/learn" className="text-ink underline underline-offset-4">
          Back to the Path
        </Link>
      </p>
    );
  return <LessonPage key={placed.lesson.id} placed={placed} />;
}

/**
 * A lesson of the Path (design canvas "Royale Gambit v1.4: Learn", Lesson): the steps, each a
 * figure on the board and a few lines beside it, then the practice puzzles, then the done card.
 * The place and the puzzles' marks are saved as they change, so the lesson resumes at the step left.
 */
function LessonPage({ placed }: { placed: Placed }) {
  const loaded = useLearn((s) => s.loaded);
  useEffect(() => {
    if (!loaded) void learnDb.load();
  }, [loaded]);
  // The lesson opens once the saved place is known.
  return loaded ? <Lesson placed={placed} /> : <LessonHeader placed={placed} at={0} onRestart={() => undefined} />;
}

function Lesson({ placed }: { placed: Placed }) {
  const { lesson, chapter, n } = placed;
  const saved = useLearn((s) => s.progress[lesson.id]);
  const length = lengthOf(lesson);
  // Where the lesson opens: the step left, or the start of a lesson done or new.
  const [at, setAt] = useState(() => (saved && !saved.done ? Math.min(saved.at, length - 1) : 0));

  const marks = saved?.solved.length === lesson.practice.length ? saved.solved : blankMarks(lesson);
  const save = (nextAt: number, nextMarks = marks) =>
    learnDb.save({
      lesson: lesson.id,
      at: nextAt,
      solved: bestMarks(marks, nextMarks),
      done: !!saved?.done || nextAt >= length,
    });
  const go = (nextAt: number) => {
    setAt(nextAt);
    save(nextAt);
  };

  const inSteps = at < lesson.steps.length;
  return (
    <>
      <LessonHeader placed={placed} at={at} onRestart={() => go(0)} />
      {inSteps ? (
        <Steps lesson={lesson} at={at} onGo={go} />
      ) : at < length ? (
        <Practice
          key={at}
          lesson={lesson}
          index={at - lesson.steps.length}
          marks={marks}
          onMark={(mark) => {
            const k = at - lesson.steps.length;
            save(at, marks.slice(0, k) + mark + marks.slice(k + 1));
          }}
          onNext={() => go(at + 1)}
        />
      ) : (
        <Done lesson={lesson} chapter={`${chapter.num} ${chapter.title}`} marks={marks} n={n} onAgain={() => go(0)} />
      )}
    </>
  );
}

function LessonHeader({ placed, at, onRestart }: { placed: Placed; at: number; onRestart: () => void }) {
  const { lesson, chapter, n } = placed;
  const inSteps = at < lesson.steps.length;
  const done = at >= lengthOf(lesson);
  return (
    <>
      <LearnMasthead
        kicker={`Learn · ${chapter.num} ${chapter.title} · Lesson ${n} of ${chapter.lessons.length}`}
        title={lesson.name}
        dateline={[
          done
            ? "Lesson done"
            : inSteps
              ? `Step ${at + 1} of ${lesson.steps.length}`
              : `Practice · puzzle ${at - lesson.steps.length + 1} of ${lesson.practice.length}`,
          done
            ? ""
            : inSteps
              ? `Then ${lesson.practice.length} practice puzzles`
              : `About ${minutesLeft(lesson, at)} minutes left`,
          "Saved as you go",
        ]}
      />
      <div className="flex justify-end gap-6 pt-3">
        <Link to="/learn" className="label border-b border-ink text-ink">
          ← The Path
        </Link>
        {at > 0 && !done ? (
          <button type="button" className="label border-b border-ink text-ink" onClick={onRestart}>
            Start the lesson again
          </button>
        ) : null}
      </div>
    </>
  );
}

/** The board on the left with its caption, the lesson's column on the right. */
function Body({ board, caption, aside }: { board: ReactNode; caption: string; aside: ReactNode }) {
  return (
    <div className="flex flex-wrap gap-9 pt-2 pb-8">
      <section aria-label="Board" className="flex min-w-0 flex-[1_1_35rem] flex-col items-center">
        <div className={`relative w-full ${BOARD_WIDTH}`}>{board}</div>
        <p className={`mt-2.5 w-full ${BOARD_WIDTH} font-body text-ink-2 italic`}>{caption}</p>
      </section>
      <aside
        aria-label="The lesson"
        className="flex min-w-[20rem] flex-[0_1_23.75rem] flex-col border-l border-rule pl-8 max-[1023px]:border-l-0 max-[1023px]:pl-0"
      >
        {aside}
      </aside>
    </div>
  );
}

function Segments({ total, index, label }: { total: number; index: number; label: string }) {
  return (
    <div
      aria-label={label}
      role="img"
      className="grid gap-1"
      style={{ gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))` }}
    >
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={`h-1 ${i <= index ? "bg-ink" : "bg-rule"}`} />
      ))}
    </div>
  );
}

function Steps({ lesson, at, onGo }: { lesson: Lesson; at: number; onGo: (at: number) => void }) {
  const step = lesson.steps[at];
  const figure = figureAt(lesson, at);
  const last = at === lesson.steps.length - 1;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === "ArrowRight") onGo(at + 1);
      if (event.key === "ArrowLeft" && at > 0) onGo(at - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [at, onGo]);
  return (
    <Body
      board={
        <ThemedBoard
          fen={figure.fen}
          orientation="white"
          onMove={() => false}
          interactive={false}
          drawn={figure.drawn}
          lit={figure.lit}
          label={`Figure ${at + 1}: ${step.caption}`}
        />
      }
      caption={`Fig. ${at + 1}  ${step.caption}`}
      aside={
        <>
          <Segments total={lesson.steps.length} index={at} label={`Step ${at + 1} of ${lesson.steps.length}`} />
          <p className="label mt-3.5 text-ink-2">
            Step {at + 1} of {lesson.steps.length}
          </p>
          <h2 className="mt-1 font-masthead text-[length:var(--text-3xl)] leading-tight font-bold">{step.title}</h2>
          {step.text.map((para) => (
            <p key={para} className="mt-3 font-body text-[length:var(--text-lg)] leading-relaxed">
              {para}
            </p>
          ))}
          {step.key ? (
            <div className="mt-4 border border-rule bg-paper-2 px-4 py-3.5">
              <p className="label text-ink">Key idea</p>
              <p className="mt-1 font-body">{step.key}</p>
            </div>
          ) : null}
          <div className="mt-auto grid grid-cols-2 gap-2 pt-4">
            <Button onClick={() => onGo(at - 1)} disabled={at === 0}>
              ← Back
            </Button>
            <Button variant="primary" onClick={() => onGo(at + 1)}>
              {last ? "To the practice →" : "Next step →"}
            </Button>
          </div>
          <p className="mt-2 font-body text-[length:var(--text-sm)] text-ink-2">The arrow keys turn the steps too.</p>
        </>
      }
    />
  );
}

type Phase = "yours" | "reply" | "wrong" | "solved" | "shown";

function Practice({
  lesson,
  index,
  marks,
  onMark,
  onNext,
}: {
  lesson: Lesson;
  index: number;
  marks: string;
  onMark: (mark: "f" | "s") => void;
  onNext: () => void;
}) {
  const puzzle = lesson.practice[index];
  const { line, accept } = useMemo(() => puzzleOf(lesson, index), [lesson, index]);
  const side = sideToMove(puzzle.fen);
  const [game, setGame] = useState<Game>(() => newGame(puzzle.fen));
  const [phase, setPhase] = useState<Phase>("yours");
  // A hint, a wrong move or the solution: the puzzle then counts as solved, not at the first try.
  const [helped, setHelped] = useState(false);
  const [hintAt, setHintAt] = useState<{ square: string; ply: number }>();
  const [selected, setSelected] = useState<string>();
  const [promotion, setPromotion] = useState<{ from: string; to: string }>();
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);
  const later = (fn: () => void, ms: number) => timers.current.push(window.setTimeout(fn, ms));

  const fen = fenAt(game, game.plies.length);
  const last = game.plies.at(-1);
  const check = inCheck(fen) ? kingSquare(fen, sideToMove(fen)) : undefined;
  const targets = useMemo(() => (selected ? legalTargets(fen, selected) : []), [fen, selected]);
  const pieces = piecesFor(useSettings((s) => s.pieces));
  const k = index + 1;
  const total = lesson.practice.length;

  const tryMove = (from: string, to: string, piece?: PromotionPiece, gesture: MoveGesture = "click"): boolean => {
    if (phase !== "yours") return false;
    if (!piece && isPromotion(fen, from, to)) {
      setPromotion({ from, to });
      setSelected(undefined);
      return false;
    }
    const r = judgeLesson(line, game, from + to + (piece ?? ""), accept);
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
    if (r.verdict === "solved") onMark(helped ? "s" : "f");
    else setHelped(true);
    setPhase(r.verdict);
    return true;
  };

  const retry = () => {
    setGame({ ...game, plies: game.plies.slice(0, -1) });
    setPhase("yours");
  };
  const hint = () => {
    setHelped(true);
    setSelected(undefined);
    const square = hintSquare(line, game);
    if (square) setHintAt({ square, ply: game.plies.length });
  };
  const showSolution = () => {
    onMark("s");
    setHelped(true);
    setSelected(undefined);
    setPromotion(undefined);
    setPhase("shown");
    const steps = solution(line);
    setGame(newGame(puzzle.fen));
    const step = landingMs() + 650;
    steps.forEach((g, i) =>
      later(
        () => {
          setGame(g);
          sound(g, landingMs());
        },
        step * (i + 1),
      ),
    );
  };

  const feedback =
    phase === "wrong" ? (
      <span className="text-accent">
        <span aria-hidden>✗ </span>Not this one. Try again, or ask for a hint.
      </span>
    ) : phase === "solved" ? (
      <span className="text-ink not-italic">
        <span aria-hidden>✓ </span>Solved{helped ? "." : ", at the first try."}
      </span>
    ) : phase === "shown" ? (
      "The solution is on the board."
    ) : phase === "reply" ? (
      "Good. Keep going."
    ) : selected ? (
      "The piece is picked up: the dots show where it can go."
    ) : (
      "Your move. Pick up a piece and put it on its square."
    );

  return (
    <Body
      board={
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
          onPromote={(p) => (p && promotion ? tryMove(promotion.from, promotion.to, p) : setPromotion(undefined))}
          label={`Practice puzzle ${k}: ${side === "w" ? "White" : "Black"} to move${check ? ", in check" : ""}`}
        />
      }
      caption={`Puzzle ${k}  ${puzzle.prompt}`}
      aside={
        <>
          <p className="label text-ink-2">
            Practice · Puzzle {k} of {total}
          </p>
          <ol aria-label={`Practice · Puzzle ${k} of ${total}`} className="mt-2 flex gap-1.5">
            {[...marks].map((m, i) => {
              const solved = m !== "." || (i === index && (phase === "solved" || phase === "shown"));
              return (
                <li
                  key={i}
                  aria-label={`Puzzle ${i + 1}${solved ? ", solved" : ""}`}
                  className={`flex size-7 items-center justify-center rounded-[var(--radius)] font-mono text-[length:var(--text-sm)] ${
                    solved
                      ? "bg-ink text-paper"
                      : i === index
                        ? "border-2 border-ink text-ink"
                        : "border border-ink-2 text-ink-2"
                  }`}
                >
                  {solved ? <Check aria-hidden size={14} strokeWidth={3} /> : i + 1}
                </li>
              );
            })}
          </ol>
          <h2 className="mt-3.5 font-masthead text-[length:var(--text-3xl)] leading-tight font-bold">{puzzle.title}</h2>
          <p className="mt-2.5 flex items-center gap-2 font-body text-[length:var(--text-lg)] font-semibold">
            <span aria-hidden className="inline-block size-[1.375rem]">
              {pieces[`${side}K`]?.()}
            </span>
            {side === "w" ? "White" : "Black"} to move
          </p>
          <p className="mt-1.5 font-body text-[length:var(--text-lg)] leading-relaxed">{puzzle.prompt}</p>
          <p aria-live="polite" className="mt-3.5 border-y border-rule py-2.5 font-body text-ink-2 italic">
            {feedback}
          </p>
          <div className="mt-auto grid gap-2 pt-4">
            {phase === "solved" || phase === "shown" ? (
              <Button variant="primary" onClick={onNext}>
                {k === total ? "Finish the lesson →" : "Next puzzle →"}
              </Button>
            ) : phase === "wrong" ? (
              <div className="grid grid-cols-2 gap-2">
                <Button variant="primary" onClick={retry}>
                  Try again
                </Button>
                <Button onClick={showSolution}>Show the solution</Button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <Button onClick={hint} disabled={phase !== "yours" || hintAt?.ply === game.plies.length}>
                    Hint
                  </Button>
                  <Button onClick={showSolution} disabled={phase !== "yours"}>
                    Show the solution
                  </Button>
                </div>
                <Button variant="ghost" className="border-ink-2" onClick={onNext}>
                  Skip this puzzle
                </Button>
              </>
            )}
          </div>
          <p className="mt-2 font-body text-[length:var(--text-sm)] text-ink-2">
            A hint or the solution still counts the puzzle as done, not at the first try.
          </p>
        </>
      }
    />
  );
}

function Done({
  lesson,
  chapter,
  marks,
  n,
  onAgain,
}: {
  lesson: Lesson;
  chapter: string;
  marks: string;
  n: number;
  onAgain: () => void;
}) {
  const navigate = useNavigate();
  const next = nextOf(lesson.id);
  const solved = [...marks].filter((m) => m !== ".").length;
  const first = [...marks].filter((m) => m === "f").length;
  const figure = figureAt(lesson, lengthOf(lesson) - 1);
  return (
    <Body
      board={
        <>
          <ThemedBoard
            fen={figure.fen}
            orientation={figure.orientation}
            onMove={() => false}
            interactive={false}
            label={`${lesson.name}: lesson done`}
          />
          <div className="absolute inset-0 z-[35] flex items-center justify-center bg-paper/55">
            <div
              role="dialog"
              aria-label="Lesson done"
              className="w-[22.5rem] max-w-[90%] border border-ink bg-paper px-6 pt-5.5 pb-5 text-center"
            >
              <span aria-hidden className="inline-flex size-10 items-center justify-center bg-ink text-paper">
                <Check size={22} strokeWidth={2.5} />
              </span>
              <p className="label mt-2.5 text-ink-2">Lesson done · {chapter}</p>
              <h2 className="mt-0.5 font-masthead text-[2.125rem] leading-tight font-black">{lesson.name}</h2>
              <p className="mt-1.5 font-body">
                {solved} of {lesson.practice.length} puzzles solved, {first} at the first try.
              </p>
              {next ? (
                <Button
                  variant="primary"
                  className="mt-4 w-full"
                  autoFocus
                  onClick={() => navigate(`/learn/lesson/${next.lesson.id}`)}
                >
                  Next lesson: {next.lesson.name}
                </Button>
              ) : (
                <p className="mt-4 font-body italic">That was the last lesson of the Path.</p>
              )}
              <Button className="mt-2 w-full" onClick={() => navigate("/learn")}>
                Back to the Path
              </Button>
              <button type="button" className="label mt-3 text-ink-2 underline underline-offset-4" onClick={onAgain}>
                Go over lesson {n} again
              </button>
            </div>
          </div>
        </>
      }
      caption={`${lesson.name}: done.`}
      aside={
        <p className="font-body text-[length:var(--text-lg)] text-ink-2 italic">
          Your marks are kept on this computer. Open the lesson again whenever you like.
        </p>
      }
    />
  );
}
