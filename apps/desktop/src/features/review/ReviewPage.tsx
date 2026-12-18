import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import { games } from "../../api";
import { describeError, toApiError } from "../../api/problem";
import type { Review, ReviewClass, ReviewPhase, ReviewPly } from "../../api/review";
import { useEdition } from "../../app/edition";
import { editionDate } from "../../app/editionDate";
import { playBoardSound, soundFor } from "../../audio/boardSounds";
import { fenAt, inCheck, kingSquare, moveNumberLabel, newGame, sideToMove, type Game } from "../../chess/game";
import { formatScore } from "../../chess/score";
import { useSettings } from "../../db/settings";
import { Button } from "../../ui/Button";
import { EvalBar } from "../../ui/EvalBar";
import { Masthead } from "../../ui/Masthead";
import { ScoreSheet } from "../analysis/ScoreSheet";
import { ThemedBoard, landingMs } from "../board/ThemedBoard";
import { ClassStamp, SquareStamp } from "./ClassStamp";
import { EvalGraph } from "./EvalGraph";
import { ImportPanel } from "./ImportPanel";
import { Plate } from "./Plate";
import { CLASS_NAMES, CLASS_ORDER, LIVE, classColour } from "./reviewState";
import { CoachAsk, CoachSays, CoachShow } from "../coach/CoachBubble";
import { moodFor, speaks } from "../coach/coach";
import { useCoachLines } from "../coach/useCoachLines";
import type { ReviewCoach } from "../../api/review";
import { reviewActions, useReview, type ReviewView } from "./reviewStore";

const navButton =
  "flex h-11 flex-1 items-center justify-center rounded-[var(--radius)] border border-ink-2 text-ink hover:border-ink disabled:opacity-40";

const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.tagName === "TEXTAREA" || target.tagName === "INPUT" || target.isContentEditable);

/** "19… Nxe4" for the move at `ply` (1 is the first). */
const moveName = (game: Game, ply: number, san: string) => `${moveNumberLabel(fenAt(game, ply - 1))} ${san}`;

/** A move's eval change as the board prints it: "+0.40 → +2.85"; a mate given ends on "#". */
const change = (p: ReviewPly) =>
  `${formatScore(p.eval_before)} → ${p.san.endsWith("#") ? "#" : formatScore(p.eval_after)}`;

/** The classes the coach speaks on (the review's key moments). */
const KEY = new Set(["brilliant", "great", "miss", "mistake", "blunder"]);

/** Moves the engine prefers, so the best move is not shown again under them. */
const GOOD = new Set(["best", "book", "forced", "brilliant", "great"]);

const START = newGame();

/** Full moves the game spans, by their numbers: a game from Black's move starts mid-move. */
const movesIn = (game: Game, plies = game.plies.length) => {
  if (plies === 0) return 0;
  const number = (fen: string) => Number(fen.split(" ")[5]);
  const end = fenAt(game, plies);
  return number(end) - number(game.startFen) + (sideToMove(end) === "b" ? 1 : 0);
};

/**
 * The Review page, laid out as chess sites lay out a game review (Amine, 2026-12-08): the board
 * with the players above and below it on the left; on the right one panel with the eval graph,
 * then the report (accuracy, the moves of each class, key moments) or the moves one by one. A
 * game is opened in that panel too. The review is the server's (contracts/openapi/review.yaml) and
 * lives in `useReview`, so leaving the page keeps it while it fills in.
 */
export function ReviewPage() {
  const edition = useEdition();
  const navigate = useNavigate();
  const { game: loaded, pgn, review, error, cursor, flipped, view, openError, local } = useReview();
  const coach = useCoachLines(review, local === true);
  const coachOn = useSettings((s) => s.coachOn);
  const coachNamed = useSettings((s) => s.coachName !== null);
  const [copied, setCopied] = useState(false);

  // A game handed over (Play, Analysis, Profile, Home), once per hand-over.
  const location = useLocation();
  const handed = (location.state as { pgn?: unknown } | null)?.pgn;
  useEffect(() => {
    if (typeof handed !== "string") return;
    const problem = reviewActions.open(handed);
    if (problem) useReview.setState({ openError: `This game could not be opened: ${problem}` });
  }, [handed, location.key]);

  // A Library game (?game=<id>): fetched unless it is the one on show.
  const [params] = useSearchParams();
  const wanted = params.get("game");
  useEffect(() => {
    if (!wanted || wanted === useReview.getState().gameId) return;
    let live = true;
    games
      .get(wanted)
      .then((g) => {
        const problem = live ? reviewActions.open(g.pgn, wanted) : undefined;
        if (problem) useReview.setState({ openError: `This game could not be opened: ${problem}` });
      })
      .catch(
        (e: unknown) =>
          live && useReview.setState({ openError: `This game could not be opened: ${describeError(toApiError(e))}` }),
      );
    return () => {
      live = false;
    };
  }, [wanted]);

  const game = loaded ?? START;
  const total = game.plies.length;
  const plies = review?.plies ?? [];
  const live = review !== undefined && LIVE.has(review.status);

  const go = useCallback(
    (ply: number, to: ReviewView = "moves") => {
      const at = Math.max(0, Math.min(ply, total));
      const stepped = at === cursor + 1 ? game.plies[cursor] : at === cursor - 1 ? game.plies[at] : undefined;
      if (stepped && useSettings.getState().sounds) void playBoardSound(soundFor(stepped.san), landingMs());
      reviewActions.go(at);
      if (loaded) reviewActions.show(to);
    },
    [game, total, cursor, loaded],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (typing(event.target) || event.metaKey || event.ctrlKey || event.altKey) return;
      const keys: Record<string, () => void> = {
        ArrowLeft: () => go(cursor - 1),
        ArrowRight: () => go(cursor + 1),
        Home: () => go(0),
        End: () => go(total),
        f: reviewActions.flip,
      };
      const act = keys[event.key];
      if (act) {
        event.preventDefault();
        act();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cursor, total, go]);

  const copy = async () => {
    if (!pgn) return;
    try {
      await navigator.clipboard.writeText(pgn);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };
  const analyze = () => navigate("/analyze", { state: { pgn, ply: cursor } });

  const status = !review ? (error ? "off" : "thinking") : live ? "thinking" : review.status === "done" ? "done" : "off";
  const moment = cursor > 0 ? plies[cursor - 1] : undefined;
  const fen = fenAt(game, cursor);
  const last = cursor > 0 ? game.plies[cursor - 1] : undefined;
  const check = inCheck(fen) ? kingSquare(fen, sideToMove(fen)) : undefined;
  const barScore = cursor === 0 ? plies[0]?.eval_before : moment?.eval_after;
  const showBest = moment && !GOOD.has(moment.class);
  const names = {
    w: review?.white ?? loaded?.headers.White ?? "White",
    b: review?.black ?? loaded?.headers.Black ?? "Black",
  };
  const top = flipped ? "w" : "b";
  const bottom = flipped ? "b" : "w";
  const full = movesIn(game);

  return (
    <>
      <Masthead
        kicker="Review"
        title="Game review"
        dateline={[
          `${edition} edition`,
          editionDate(new Date()),
          loaded ? `${names.w} – ${names.b}` : "No game yet",
          last ? moveName(game, cursor, last.san) : full ? `${full} moves` : "",
        ]}
        actions={
          loaded ? (
            <>
              <div className="flex items-center gap-3">
                <span className="label text-ink-2">Engine</span>
                <div role="status" aria-label="Engine" className="flex">
                  {(["off", "thinking", "done"] as const).map((s) => (
                    <span
                      key={s}
                      aria-current={status === s ? "true" : undefined}
                      className={`label -ml-px border px-4 py-2.5 text-[length:var(--text-sm)] first:ml-0 ${
                        status === s ? "relative border-ink bg-ink text-paper" : "border-ink-2 text-ink-2"
                      }`}
                    >
                      {s === "off" ? "Off" : s === "thinking" ? "Thinking" : "Done"}
                    </span>
                  ))}
                </div>
              </div>
              {live ? (
                <Button variant="ghost" onClick={() => void reviewActions.cancel()}>
                  Stop
                </Button>
              ) : null}
              <Button variant="ghost" onClick={reviewActions.flip} aria-keyshortcuts="F">
                Flip
              </Button>
              <Button variant="ghost" onClick={() => void copy()}>
                {copied ? "Copied" : "Copy PGN"}
              </Button>
              <Button onClick={analyze} title="This game on the Analysis board, at the move on show">
                Analyze
              </Button>
            </>
          ) : undefined
        }
      />

      <div className="grid grid-cols-[minmax(0,1fr)_26rem] gap-x-8 gap-y-6 py-6 max-[1279px]:grid-cols-[minmax(0,1fr)_21rem] max-[1279px]:gap-x-6 max-[1023px]:grid-cols-1">
        <section aria-label="Board" className="min-w-0">
          <div className="mx-auto w-full max-w-[min(100%,calc(100vh-19rem))]">
            <Plate
              name={names[top]}
              elo={review?.[top === "w" ? "white_elo" : "black_elo"]}
              accuracy={review?.summary[top === "w" ? "white" : "black"].accuracy}
              gameRating={review?.summary[top === "w" ? "white" : "black"].game_rating}
              color={top}
            />
            <div className="flex items-stretch gap-3">
              <EvalBar score={barScore} depth={review?.depth} flipped={flipped} />
              <div className="relative min-w-0 flex-1">
                <ThemedBoard
                  fen={fen}
                  orientation={flipped ? "black" : "white"}
                  onMove={() => false}
                  interactive={false}
                  lastMove={last ? { from: last.from, to: last.to } : undefined}
                  lastMoveColour={moment ? classColour(moment.class) : undefined}
                  check={check}
                  arrows={
                    showBest && moment.best.uci.length >= 4
                      ? [{ from: moment.best.uci.slice(0, 2), to: moment.best.uci.slice(2, 4), best: true }]
                      : []
                  }
                  label={`Board, ${sideToMove(fen) === "w" ? "White" : "Black"} to move${check ? ", in check" : ""}`}
                />
                {moment && last ? <SquareStamp square={last.to} flipped={flipped} cls={moment.class} /> : null}
              </div>
            </div>
            <Plate
              name={names[bottom]}
              elo={review?.[bottom === "w" ? "white_elo" : "black_elo"]}
              accuracy={review?.summary[bottom === "w" ? "white" : "black"].accuracy}
              gameRating={review?.summary[bottom === "w" ? "white" : "black"].game_rating}
              color={bottom}
            />
            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                className={navButton}
                onClick={() => go(0)}
                disabled={cursor === 0}
                aria-label="First move"
                aria-keyshortcuts="Home"
              >
                <ChevronFirst aria-hidden size={18} strokeWidth={1.5} />
              </button>
              <button
                type="button"
                className={navButton}
                onClick={() => go(cursor - 1)}
                disabled={cursor === 0}
                aria-label="Previous move"
                aria-keyshortcuts="ArrowLeft"
              >
                <ChevronLeft aria-hidden size={18} strokeWidth={1.5} />
              </button>
              <button
                type="button"
                className={navButton}
                onClick={() => go(cursor + 1)}
                disabled={cursor === total}
                aria-label="Next move"
                aria-keyshortcuts="ArrowRight"
              >
                <ChevronRight aria-hidden size={18} strokeWidth={1.5} />
              </button>
              <button
                type="button"
                className={navButton}
                onClick={() => go(total)}
                disabled={cursor === total}
                aria-label="Last move"
                aria-keyshortcuts="End"
              >
                <ChevronLast aria-hidden size={18} strokeWidth={1.5} />
              </button>
            </div>
          </div>
        </section>

        <aside
          aria-label="Game review"
          className="sticky top-4 max-h-[calc(100vh-2rem)] min-w-0 self-start overflow-y-auto border-l border-rule pr-2 pl-8 max-[1279px]:pl-6 max-[1023px]:static max-[1023px]:max-h-none max-[1023px]:overflow-visible max-[1023px]:border-t max-[1023px]:border-l-0 max-[1023px]:pt-6 max-[1023px]:pl-0"
        >
          {!loaded ? (
            <>
              <ImportPanel
                onOpen={(text, id) => {
                  useReview.setState({ openError: undefined });
                  return reviewActions.open(text, id);
                }}
              />
              {openError ? (
                <p role="alert" className="mt-3 font-body text-[length:var(--text-sm)] text-ink">
                  {openError}
                </p>
              ) : null}
            </>
          ) : (
            <>
              <div className="mb-1.5 flex items-baseline justify-between">
                <span className="label text-ink-2">Eval graph</span>
                <span className="numeric text-[length:var(--text-sm)] text-ink-2">
                  {live ? `Graded ${movesIn(game, plies.length)} of ${full} moves` : `${full} moves`}
                </span>
              </div>
              <EvalGraph plies={plies} total={total} cursor={cursor} onGo={(p) => go(p)} />

              <div role="tablist" aria-label="Review" className="mt-4 flex">
                {(["report", "moves"] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    role="tab"
                    aria-selected={view === v}
                    onClick={() => reviewActions.show(v)}
                    className={`label -ml-px flex-1 border px-3 py-2 text-[length:var(--text-sm)] first:ml-0 ${
                      view === v ? "relative border-ink bg-ink text-paper" : "border-ink-2 text-ink hover:border-ink"
                    }`}
                  >
                    {v === "report" ? "Report" : "Moves"}
                  </button>
                ))}
              </div>

              <Problem review={review} total={total} />

              <div role="tabpanel" className="mt-4">
                {view === "report" ? (
                  <Report
                    review={review}
                    game={game}
                    cursor={cursor}
                    onGo={(p) => go(p)}
                    onStart={() => go(cursor > 0 ? cursor : 1)}
                  />
                ) : (
                  <>
                    {/* The coach: on a server review only; offline, the page is as it was. */}
                    {review?.status === "done" &&
                    !local &&
                    coachOn &&
                    !coachNamed &&
                    moment &&
                    KEY.has(moment.class) ? (
                      <div className="mb-4">
                        <CoachAsk />
                      </div>
                    ) : null}
                    <Moment
                      game={game}
                      cursor={cursor}
                      moment={moment}
                      depth={review?.depth}
                      coach={coachOn ? coach : undefined}
                    />
                    {review?.status === "done" && !local && !coachOn ? (
                      <p className="mt-2">
                        <CoachShow />
                      </p>
                    ) : null}
                    <div className="mt-4">
                      <ScoreSheet game={game} cursor={cursor} onGo={(p) => go(p)} marks={plies.map((p) => p.class)} />
                    </div>
                  </>
                )}
              </div>

              <div className="mt-6 flex flex-wrap gap-2 border-t border-rule pt-4">
                <Button onClick={analyze}>Analyze this position</Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    reviewActions.clear();
                    if (wanted || typeof handed === "string") navigate("/review", { replace: true });
                  }}
                >
                  Another game
                </Button>
              </div>
            </>
          )}
        </aside>
      </div>
    </>
  );
}

/** A player's name over or under the board, with their accuracy once known. */
/** A stopped, failed or unreachable review, and the way on. */
function Problem({ review, total }: { review?: Review; total: number }) {
  const error = useReview((s) => s.error);
  const local = useReview((s) => s.local);
  if (local && !error && review?.status !== "cancelled")
    return (
      <div className="mt-4 border-l-2 border-ink pl-3" role="status">
        <p className="font-body text-[length:var(--text-md)] text-ink">
          Reviewed on this computer: the review server cannot be reached. Same engine, depth and grading as the server;
          this review is not saved to your account.
        </p>
        {review?.status === "done" ? (
          <Button className="mt-2" onClick={reviewActions.retry}>
            Try the server again
          </Button>
        ) : null}
      </div>
    );
  if (error)
    return (
      <div className="mt-4 border-l-2 border-accent pl-3" role="alert">
        <p className="font-body text-[length:var(--text-md)] text-ink">
          {error.kind === "offline"
            ? "Needs connection: the review server cannot be reached, and the engine on this computer could not review the game either."
            : `The review stopped: ${describeError(error)}`}
        </p>
        <Button className="mt-2" onClick={reviewActions.retry}>
          Try again
        </Button>
      </div>
    );
  if (review && (review.status === "cancelled" || review.status === "failed"))
    return (
      <div className="mt-4 border-l-2 border-ink pl-3">
        <p className="font-body text-[length:var(--text-md)] text-ink">
          {review.status === "cancelled"
            ? `Stopped after ${review.plies.length} of ${total} half-moves.`
            : `The review failed${review.error ? `: ${review.error}` : "."}`}
        </p>
        <Button className="mt-2" onClick={reviewActions.retry}>
          {review.status === "cancelled" ? "Resume" : "Try again"}
        </Button>
      </div>
    );
  return null;
}

/** Both sides' accuracy, the moves of each class, the game rating and the key moments. */
function Report({
  review,
  game,
  cursor,
  onGo,
  onStart,
}: {
  review?: Review;
  game: Game;
  cursor: number;
  onGo: (ply: number) => void;
  onStart: () => void;
}) {
  if (!review)
    return <p className="font-body text-[length:var(--text-md)] text-ink-2 italic">Sending the game to the engine…</p>;
  const { white, black } = review.summary;
  // The next move of `cls` after the one on show (by `color`, or either side), back to the first.
  const step = (cls: ReviewClass, color?: "w" | "b") => {
    const at = review.plies.filter((p) => p.class === cls && (!color || p.color === color)).map((p) => p.ply);
    const next = at.find((n) => n > cursor) ?? at[0];
    if (next !== undefined) onGo(next);
  };
  const count = (cls: ReviewClass, color: "w" | "b", n: number) =>
    n ? (
      <button
        type="button"
        onClick={() => step(cls, color)}
        aria-label={`${color === "w" ? review.white : review.black}: ${n} ${CLASS_NAMES[cls]}, go to the next`}
        className="numeric w-full rounded-[var(--radius)] font-bold hover:bg-paper-2"
        style={{ color: classColour(cls) }}
      >
        {n}
      </button>
    ) : (
      <span className="numeric font-bold">0</span>
    );
  const rated = white.game_rating !== null || black.game_rating !== null;
  const opening = review.summary.opening;
  return (
    <div aria-live="polite">
      {opening ? (
        <p className="mb-3 font-body text-[length:var(--text-md)] text-ink">
          <span className="label mr-2 text-ink-2">{opening.eco}</span>
          {opening.name}
        </p>
      ) : null}
      <table className="w-full table-fixed text-[length:var(--text-sm)]">
        <caption className="sr-only">Accuracy and the moves of each class, White and Black</caption>
        <colgroup>
          <col />
          <col className="w-24" />
          <col className="w-10" />
          <col className="w-24" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col" className="sr-only">
              Class
            </th>
            <th scope="col" className="truncate pb-1 text-center font-body font-semibold text-ink">
              {review.white}
            </th>
            <th scope="col" className="sr-only">
              Sign
            </th>
            <th scope="col" className="truncate pb-1 text-center font-body font-semibold text-ink">
              {review.black}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-b border-rule">
            <th scope="row" className="py-1.5 text-left font-body font-normal text-ink">
              Accuracy
            </th>
            <td className="py-1.5 text-center">
              <Score value={white.accuracy?.toFixed(1)} light />
            </td>
            <td />
            <td className="py-1.5 text-center">
              <Score value={black.accuracy?.toFixed(1)} />
            </td>
          </tr>
          {CLASS_ORDER.map((c) => {
            const w = white.counts[c] ?? 0;
            const b = black.counts[c] ?? 0;
            return (
              <tr key={c} className={w + b === 0 ? "text-ink-2" : "text-ink"}>
                <th scope="row" className="py-0.5 text-left font-body font-normal">
                  {w + b ? (
                    <button
                      type="button"
                      onClick={() => step(c)}
                      className="hover:underline"
                      title="Go to the next one"
                    >
                      {CLASS_NAMES[c]}
                    </button>
                  ) : (
                    CLASS_NAMES[c]
                  )}
                </th>
                <td className="text-center">{count(c, "w", w)}</td>
                <td className="text-center">
                  <span className="inline-flex align-middle">
                    <ClassStamp cls={c} size={18} />
                  </span>
                </td>
                <td className="text-center">{count(c, "b", b)}</td>
              </tr>
            );
          })}
          <tr className="border-t border-rule">
            <th
              scope="row"
              className="py-1.5 text-left font-body font-normal text-ink"
              title={
                rated
                  ? "How strongly each side played, as a rating: the opponent's rating moved by the gap between the two accuracies"
                  : "Needs the players' ratings in the game (WhiteElo and BlackElo)"
              }
            >
              Game rating
            </th>
            <td className="py-1.5 text-center">
              <Score value={white.game_rating?.toString()} light />
            </td>
            <td />
            <td className="py-1.5 text-center">
              <Score value={black.game_rating?.toString()} />
            </td>
          </tr>
          {PHASE_ORDER.map((phase) => (
            <tr key={phase} className="text-ink">
              <th scope="row" className="py-0.5 text-left font-body font-normal">
                {PHASE_NAMES[phase]}
              </th>
              <td className="numeric text-center font-bold">{white.phases[phase]?.toFixed(1) ?? "—"}</td>
              <td />
              <td className="numeric text-center font-bold">{black.phases[phase]?.toFixed(1) ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-1 font-body text-[length:var(--text-xs)] text-ink-2">Engine depth {review.depth}.</p>

      <Button variant="primary" className="mt-3 w-full" onClick={onStart}>
        {cursor > 0 ? "Back to the moves" : "Start review"}
      </Button>

      <h3 className="mt-5 border-b border-ink pb-1.5 font-masthead text-[length:var(--text-xl)] font-bold text-ink">
        Key moments
      </h3>
      <KeyMoments review={review} game={game} cursor={cursor} onGo={onGo} />
    </div>
  );
}

const PHASE_ORDER = ["opening", "middlegame", "endgame"] as const;
const PHASE_NAMES: Record<ReviewPhase, string> = { opening: "Opening", middlegame: "Middlegame", endgame: "Endgame" };

/** A score in a box: White's light, Black's dark, as the players' colours. */
function Score({ value, light = false }: { value?: string; light?: boolean }) {
  return (
    <span
      className={`numeric inline-block min-w-16 rounded-[var(--radius)] border border-ink px-2 py-0.5 text-[length:var(--text-md)] font-bold ${
        light ? "bg-paper text-ink" : "bg-ink text-paper"
      }`}
    >
      {value ?? "—"}
    </span>
  );
}

function KeyMoments({
  review,
  game,
  cursor,
  onGo,
}: {
  review: Review;
  game: Game;
  cursor: number;
  onGo: (ply: number) => void;
}) {
  const moments = review.summary.key_moments
    .map((n) => review.plies[n - 1])
    .filter((p): p is ReviewPly => p !== undefined);
  if (moments.length === 0)
    return (
      <p className="mt-3 font-body text-[length:var(--text-md)] text-ink-2 italic">
        {LIVE.has(review.status) ? "Moments appear as the engine reaches them." : "No moment stood out."}
      </p>
    );
  return (
    <ol className="mt-1">
      {moments.map((p) => (
        <li key={p.ply}>
          <button
            type="button"
            onClick={() => onGo(p.ply)}
            aria-current={cursor === p.ply ? "step" : undefined}
            className={`flex w-full items-center justify-between gap-3 border-b border-rule px-2 py-2 text-left ${
              cursor === p.ply ? "bg-paper-2" : "hover:bg-paper-2"
            }`}
          >
            <span className="numeric flex items-center gap-2 text-ink">
              <ClassStamp cls={p.class} size={18} /> {moveName(game, p.ply, p.san)}
            </span>
            <span className="numeric text-[length:var(--text-sm)] text-ink-2">{change(p)}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

/** The move on show: its class, the change it made, and the engine's move when it was not that. */
function Moment({
  game,
  cursor,
  moment,
  depth,
  coach,
}: {
  game: Game;
  cursor: number;
  moment?: ReviewPly;
  depth?: number;
  coach?: ReviewCoach;
}) {
  const choice = useSettings((s) => s.coachSpeaks);
  if (cursor === 0 && coach) return <CoachSays mood="idle" text={coach.intro} />;
  if (cursor === 0)
    return (
      <p className="font-body text-[length:var(--text-md)] text-ink-2">
        The start position. Step through the moves with the arrows, or click a move.
      </p>
    );
  if (!moment)
    return (
      <p className="font-body text-[length:var(--text-md)] text-ink-2 italic" aria-live="polite">
        The engine has not reached this move yet.
      </p>
    );
  const good = GOOD.has(moment.class);
  const line = coach?.lines.find((l) => l.ply === cursor && speaks(choice, l.class, l.mine));
  const details = (
    <>
      <p className="numeric mt-1 text-[length:var(--text-sm)] text-ink-2">
        {change(moment)} · move accuracy {moment.accuracy.toFixed(1)}
      </p>
      {!good ? (
        <p className="mt-2 font-body text-[length:var(--text-md)] text-ink">
          Best was <span className="numeric font-semibold">{moveName(game, cursor, moment.best.san)}</span>{" "}
          <span className="numeric text-ink-2">
            ({formatScore(moment.best.score)}
            {depth ? `, depth ${depth}` : ""})
          </span>
        </p>
      ) : null}
    </>
  );
  // The bubble takes the verdict line's place: the stamp, the coach's sentence, then the numbers.
  if (line)
    return (
      <CoachSays
        mood={moodFor(line.class, line.mine)}
        text={line.text}
        stamp={<ClassStamp cls={moment.class} size={22} />}
      >
        {details}
      </CoachSays>
    );
  return (
    <div aria-live="polite" className="border-l-4 pl-3" style={{ borderColor: classColour(moment.class) }}>
      <p className="flex items-center gap-2 font-body text-[length:var(--text-lg)] font-semibold text-ink">
        <ClassStamp cls={moment.class} size={22} />
        {moveName(game, cursor, moment.san)} {VERDICT[moment.class]}
      </p>
      {details}
    </div>
  );
}

const VERDICT: Record<ReviewPly["class"], string> = {
  brilliant: "is brilliant",
  great: "is a great move",
  best: "is the best move",
  excellent: "is excellent",
  good: "is good",
  book: "is a book move",
  forced: "is forced",
  inaccuracy: "is an inaccuracy",
  mistake: "is a mistake",
  miss: "misses the chance",
  blunder: "is a blunder",
};
