import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import { games, review as reviews } from "../../api";
import { describeError, toApiError, type ApiError } from "../../api/problem";
import type { Review, ReviewPly, ReviewSide } from "../../api/review";
import { useEdition } from "../../app/edition";
import { editionDate } from "../../app/editionDate";
import {
  fenAt,
  inCheck,
  kingSquare,
  load,
  moveNumberLabel,
  newGame,
  sideToMove,
  toPgn,
  type Game,
} from "../../chess/game";
import { formatScore } from "../../chess/score";
import { playBoardSound, soundFor } from "../../audio/boardSounds";
import { useSettings } from "../../db/settings";
import { Button } from "../../ui/Button";
import { EvalBar } from "../../ui/EvalBar";
import { Kicker } from "../../ui/Kicker";
import { Masthead } from "../../ui/Masthead";
import { ScoreSheet } from "../analysis/ScoreSheet";
import { ThemedBoard, landingMs } from "../board/ThemedBoard";
import { useMyGames } from "../profile/myGames";
import { ClassStamp } from "./ClassStamp";
import { EvalGraph } from "./EvalGraph";
import { CLASS_NAMES, CLASS_ORDER, LIVE, applyEvent, isError } from "./reviewState";

const navButton =
  "flex h-11 w-14 items-center justify-center rounded-[var(--radius)] border border-ink-2 text-ink hover:border-ink disabled:opacity-40";

const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.tagName === "TEXTAREA" || target.tagName === "INPUT" || target.isContentEditable);

/** "19… Nxe4" for the move at `ply` (1 is the first). */
const moveName = (game: Game, ply: number, san: string) => `${moveNumberLabel(fenAt(game, ply - 1))} ${san}`;

/** A move's eval change as the board prints it: "+0.40 → +2.85"; a mate given ends on "#". */
const change = (p: ReviewPly) =>
  `${formatScore(p.eval_before)} → ${p.san.endsWith("#") ? "#" : formatScore(p.eval_after)}`;

type Loaded = { game: Game; pgn: string };

const START = newGame();

/** Full moves the game spans, by their numbers: a game from Black's move starts mid-move. */
const movesIn = (game: Game) => {
  const number = (fen: string) => Number(fen.split(" ")[5]);
  const end = fenAt(game, game.plies.length);
  return number(end) - number(game.startFen) + (sideToMove(end) === "b" ? 1 : 0);
};

/**
 * The Review page (board game-review.png): accuracy and key moments on the left, the board with
 * its eval bar and graph in the middle, the move on show on the right. The review is the
 * server's (contracts/openapi/review.yaml); it fills in move by move while the engine works, and
 * the page shows each move as soon as it is graded.
 */
export function ReviewPage() {
  const edition = useEdition();
  const navigate = useNavigate();
  const [loaded, setLoaded] = useState<Loaded>();
  const [current, setCurrent] = useState<Review>();
  const [error, setError] = useState<ApiError>();
  const [cursor, setCursor] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [paste, setPaste] = useState("");
  const [pasteError, setPasteError] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const [copied, setCopied] = useState(false);

  /** A game to review: read by chess.js for the board, then sent to the server. */
  const open = useCallback((pgn: string): string | undefined => {
    const result = load(pgn);
    if (!result.ok) return result.error;
    if (result.game.variant === "chess960") return "Chess960 games are not reviewed yet.";
    if (result.game.plies.length === 0) return "This game has no moves to review.";
    setLoaded({ game: result.game, pgn: toPgn(result.game) });
    setCurrent(undefined);
    setError(undefined);
    setCursor(0);
    setAttempt((n) => n + 1);
    return undefined;
  }, []);

  // A game handed over (Play, Analysis, Profile) or a Library id (?game=<id>).
  const location = useLocation();
  const handed = (location.state as { pgn?: unknown } | null)?.pgn;
  const [openedKey, setOpenedKey] = useState<string>();
  if (typeof handed === "string" && openedKey !== location.key) {
    setOpenedKey(location.key);
    const problem = open(handed);
    if (problem) setPasteError(`This game could not be opened: ${problem}`);
  }
  const [params] = useSearchParams();
  const gameId = params.get("game");
  useEffect(() => {
    if (!gameId) return;
    let live = true;
    games
      .get(gameId)
      .then((g) => {
        const problem = live ? open(g.pgn) : undefined;
        if (problem) setPasteError(`This game could not be opened: ${problem}`);
      })
      .catch((e: unknown) => live && setPasteError(`This game could not be opened: ${describeError(toApiError(e))}`));
    return () => {
      live = false;
    };
  }, [gameId, open]);

  // Start (or find) the review, then follow it to its end.
  useEffect(() => {
    if (!loaded) return;
    const stop = new AbortController();
    void (async () => {
      try {
        let r = await reviews.create(loaded.pgn);
        setCurrent(r);
        for await (const e of reviews.follow(r.id, stop.signal)) {
          r = applyEvent(r, e);
          setCurrent(r);
        }
      } catch (e) {
        if (!stop.signal.aborted) setError(toApiError(e));
      }
    })();
    return () => stop.abort();
  }, [loaded, attempt]);

  // Until a game is opened, the board stands at the start, as on Analysis.
  const game = loaded?.game ?? START;
  const total = game?.plies.length ?? 0;
  const plies = current?.plies ?? [];
  const live = current !== undefined && LIVE.has(current.status);

  const go = useCallback(
    (ply: number) => {
      const to = Math.max(0, Math.min(ply, total));
      const stepped = to === cursor + 1 ? game.plies[cursor] : to === cursor - 1 ? game.plies[to] : undefined;
      if (stepped && useSettings.getState().sounds) void playBoardSound(soundFor(stepped.san), landingMs());
      setCursor(to);
    },
    [game, total, cursor],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (typing(event.target) || event.metaKey || event.ctrlKey || event.altKey) return;
      const keys: Record<string, () => void> = {
        ArrowLeft: () => go(cursor - 1),
        ArrowRight: () => go(cursor + 1),
        Home: () => go(0),
        End: () => go(total),
        f: () => setFlipped((v) => !v),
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

  const cancel = () => {
    if (current) void reviews.cancel(current.id).catch((e: unknown) => setError(toApiError(e)));
  };
  const copy = async () => {
    if (!loaded) return;
    try {
      await navigator.clipboard.writeText(loaded.pgn);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const status = !current
    ? error
      ? "off"
      : "thinking"
    : live
      ? "thinking"
      : current.status === "done"
        ? "done"
        : "off";
  const moment = cursor > 0 ? plies[cursor - 1] : undefined;
  const fen = fenAt(game, cursor);
  const last = cursor > 0 ? game.plies[cursor - 1] : undefined;
  const check = inCheck(fen) ? kingSquare(fen, sideToMove(fen)) : undefined;
  const barScore = cursor === 0 ? plies[0]?.eval_before : moment?.eval_after;
  const showBest = moment && !["best", "book", "forced", "brilliant", "great"].includes(moment.class);
  const names = current ?? {
    white: loaded?.game.headers.White ?? "White",
    black: loaded?.game.headers.Black ?? "Black",
  };

  return (
    <>
      <Masthead
        kicker="Review"
        title="Game review"
        dateline={[
          `${edition} edition`,
          editionDate(new Date()),
          loaded ? `${names.white} – ${names.black}` : "No game yet",
          last ? moveName(game, cursor, last.san) : total ? `${movesIn(game)} moves` : "",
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
                <Button variant="ghost" onClick={cancel}>
                  Stop
                </Button>
              ) : null}
              <Button variant="ghost" onClick={() => setFlipped((v) => !v)} aria-keyshortcuts="F">
                Flip
              </Button>
              <Button variant="ghost" onClick={() => void copy()}>
                {copied ? "Copied" : "Copy PGN"}
              </Button>
            </>
          ) : undefined
        }
      />

      {
        <div className="grid gap-y-8 py-6 [grid-template-areas:'side_board_moment'] grid-cols-[19rem_minmax(0,1fr)_19rem] max-[1279px]:grid-cols-[minmax(0,1fr)_18rem] max-[1279px]:[grid-template-areas:'board_moment''board_side']">
          <section
            aria-label="Accuracy"
            className="pr-5 [grid-area:side] max-[1279px]:border-l max-[1279px]:border-rule max-[1279px]:pr-0 max-[1279px]:pl-6"
          >
            {!loaded ? (
              <Choose paste={paste} setPaste={setPaste} error={pasteError} onOpen={(pgn) => setPasteError(open(pgn))} />
            ) : (
              <>
                <h2 className="border-b border-ink pb-2 font-masthead text-[length:var(--text-2xl)] font-bold text-ink">
                  Accuracy
                </h2>
                {current ? (
                  <Summary review={current} />
                ) : (
                  <p className="mt-4 font-body text-[length:var(--text-md)] text-ink-2 italic">Sending the game…</p>
                )}
                <h2 className="mt-8 border-b border-ink pb-2 font-masthead text-[length:var(--text-2xl)] font-bold text-ink">
                  Key moments
                </h2>
                <KeyMoments review={current} game={game} cursor={cursor} onGo={go} />
              </>
            )}
          </section>

          <section
            aria-label="Board"
            className="border-rule px-6 [grid-area:board] min-[1280px]:border-x max-[1279px]:pl-0"
          >
            <div className="mx-auto flex w-full max-w-[min(100%,calc(100vh-20rem))] items-stretch gap-3">
              <EvalBar score={barScore} depth={current?.depth} flipped={flipped} />
              <div className="relative min-w-0 flex-1">
                <ThemedBoard
                  fen={fen}
                  orientation={flipped ? "black" : "white"}
                  onMove={() => false}
                  interactive={false}
                  lastMove={last ? { from: last.from, to: last.to } : undefined}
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

            <div className="mx-auto mt-4 max-w-[min(100%,calc(100vh-20rem))]">
              <div className="mb-1 flex justify-between">
                <span className="label text-ink-2">Eval graph · White above the line</span>
                <span className="numeric text-[length:var(--text-sm)] text-ink-2">
                  {!loaded ? "No game yet" : live ? `${plies.length} of ${total} moves` : `${total} moves`}
                </span>
              </div>
              <EvalGraph plies={plies} total={total} cursor={cursor} onGo={go} />
            </div>

            <div className="mx-auto mt-4 flex max-w-[min(100%,calc(100vh-20rem))] items-center justify-between border-t border-rule pt-4">
              <div className="flex gap-2">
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
              <span className="numeric text-[length:var(--text-md)] text-ink-2">
                {last ? moveName(game, cursor, last.san) : "Start position"}
              </span>
            </div>
          </section>

          <aside
            aria-label="This moment"
            className="pl-5 [grid-area:moment] max-[1279px]:border-l max-[1279px]:border-rule"
          >
            <h2 className="border-b border-ink pb-2 font-masthead text-[length:var(--text-2xl)] font-bold text-ink">
              This moment
            </h2>
            {!loaded ? (
              <p className="mt-4 font-body text-[length:var(--text-md)] text-ink-2">
                Paste a game, or pick one of yours. Each move fills in here as the engine grades it: its class, the best
                move and the eval before and after.
              </p>
            ) : (
              <>
                <Moment
                  game={game}
                  cursor={cursor}
                  moment={moment}
                  depth={current?.depth}
                  waiting={cursor > plies.length}
                />
                {error ? (
                  <div className="mt-6 border-t border-rule pt-4" role="alert">
                    <p className="font-body text-[length:var(--text-md)] text-ink">
                      {error.kind === "offline"
                        ? "Needs connection. The review runs on the server; the moves graded so far stay."
                        : `The review stopped: ${describeError(error)}`}
                    </p>
                    <Button className="mt-3" onClick={() => setAttempt((n) => n + 1)}>
                      Try again
                    </Button>
                  </div>
                ) : current && (current.status === "cancelled" || current.status === "failed") ? (
                  <div className="mt-6 border-t border-rule pt-4">
                    <p className="font-body text-[length:var(--text-md)] text-ink">
                      {current.status === "cancelled"
                        ? `Stopped after ${plies.length} of ${total} moves.`
                        : `The review failed${current.error ? `: ${current.error}` : "."}`}
                    </p>
                    <Button className="mt-3" onClick={() => setAttempt((n) => n + 1)}>
                      {current.status === "cancelled" ? "Resume" : "Try again"}
                    </Button>
                  </div>
                ) : null}
                <div className="mt-6 border-t border-rule pt-4">
                  <h3 className="label text-ink-2">Moves</h3>
                  <ScoreSheet game={game} cursor={cursor} onGo={go} marks={plies.map((p) => p.class)} />
                </div>
                <div className="mt-4 flex gap-2">
                  <Button variant="ghost" onClick={() => navigate("/analyze", { state: { pgn: loaded.pgn } })}>
                    Open in Analysis
                  </Button>
                  <Button variant="ghost" onClick={() => setLoaded(undefined)}>
                    Another game
                  </Button>
                </div>
              </>
            )}
          </aside>
        </div>
      }
    </>
  );
}

/** Both sides' accuracy, the moves of each class and the game rating (an estimate). */
function Summary({ review }: { review: Review }) {
  const sides: [string, string, ReviewSide][] = [
    ["White", review.white, review.summary.white],
    ["Black", review.black, review.summary.black],
  ];
  const shown = CLASS_ORDER.filter(
    (c) => (review.summary.white.counts[c] ?? 0) + (review.summary.black.counts[c] ?? 0) > 0,
  );
  const rating = review.summary.white.game_rating !== null || review.summary.black.game_rating !== null;
  return (
    <div aria-live="polite">
      {sides.map(([color, name, side]) => (
        <div key={color} className="flex items-baseline justify-between border-b border-rule py-3">
          <span className="label min-w-0 truncate text-ink">
            {color} · {name}
          </span>
          <span className="numeric text-[length:var(--text-3xl)] font-bold text-ink">
            {side.accuracy === null ? "—" : side.accuracy.toFixed(1)}
          </span>
        </div>
      ))}
      {shown.length > 0 ? (
        <table className="mt-3 w-full text-[length:var(--text-md)]">
          <caption className="sr-only">Moves of each class, White and Black</caption>
          <thead className="sr-only">
            <tr>
              <th>Class</th>
              <th>White</th>
              <th>Sign</th>
              <th>Black</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((c) => (
              <tr key={c} className={isError(c) ? "text-accent" : "text-ink"}>
                <th scope="row" className="py-1 text-left font-body font-normal">
                  {CLASS_NAMES[c]}
                </th>
                <td className="numeric w-8 text-right">{review.summary.white.counts[c] ?? 0}</td>
                <td className="w-10 text-center">
                  <span className="inline-flex align-middle">
                    <ClassStamp cls={c} />
                  </span>
                </td>
                <td className="numeric w-8">{review.summary.black.counts[c] ?? 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {rating ? (
        <div className="mt-3 flex items-baseline justify-between border-t border-rule pt-3">
          <span className="label text-ink-2" title="Fitted on Chess.com games; one game says little">
            Game rating · estimate
          </span>
          <span className="numeric text-ink">
            {review.summary.white.game_rating ?? "—"} · {review.summary.black.game_rating ?? "—"}
          </span>
        </div>
      ) : null}
      <p className="mt-2 font-body text-[length:var(--text-xs)] text-ink-2">
        {review.method === "lichess-v1" ? "Accuracy as Lichess computes it." : "Accuracy fitted to Chess.com's."} Depth{" "}
        {review.depth}.
      </p>
    </div>
  );
}

function KeyMoments({
  review,
  game,
  cursor,
  onGo,
}: {
  review?: Review;
  game: Game;
  cursor: number;
  onGo: (ply: number) => void;
}) {
  const moments = (review?.summary.key_moments ?? [])
    .map((n) => review?.plies[n - 1])
    .filter((p): p is ReviewPly => p !== undefined);
  if (moments.length === 0)
    return (
      <p className="mt-4 font-body text-[length:var(--text-md)] text-ink-2 italic">
        {review && !LIVE.has(review.status) ? "No moment stood out." : "Moments appear as the engine reaches them."}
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
            className={`flex w-full items-center justify-between gap-3 border-b border-rule px-2 py-2.5 text-left ${
              cursor === p.ply ? "bg-paper-2" : "hover:bg-paper-2/60"
            }`}
          >
            <span className={`numeric flex items-center gap-2 ${isError(p.class) ? "text-accent" : "text-ink"}`}>
              {moveName(game, p.ply, p.san)} <ClassStamp cls={p.class} size={16} />
            </span>
            <span className="numeric text-[length:var(--text-sm)] text-ink-2">{change(p)}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

function Moment({
  game,
  cursor,
  moment,
  depth,
  waiting,
}: {
  game: Game;
  cursor: number;
  moment?: ReviewPly;
  depth?: number;
  waiting: boolean;
}) {
  if (cursor === 0)
    return (
      <p className="mt-4 font-body text-[length:var(--text-md)] text-ink-2">
        The start position. Step through the moves, or pick a key moment.
      </p>
    );
  if (!moment || waiting)
    return (
      <p className="mt-4 font-body text-[length:var(--text-md)] text-ink-2 italic" aria-live="polite">
        The engine has not reached this move yet.
      </p>
    );
  const name = CLASS_NAMES[moment.class];
  return (
    <div aria-live="polite">
      <div className="mt-4 border border-ink-2">
        <div className="flex justify-between border-b border-ink-2 px-4 py-2">
          <span className="label text-ink">Best move</span>
          {depth ? <span className="numeric text-[length:var(--text-sm)] text-ink-2">depth {depth}</span> : null}
        </div>
        <div className="flex items-baseline justify-between px-4 py-3">
          <span className="numeric text-[length:var(--text-3xl)] font-bold text-ink">
            {moveName(game, cursor, moment.best.san)}
          </span>
          <span className="numeric text-[length:var(--text-lg)] text-ink">{formatScore(moment.best.score)}</span>
        </div>
      </div>
      <div className="mt-4 border border-ink-2 px-4 py-3">
        <p className={`label flex items-center gap-2 ${isError(moment.class) ? "text-accent" : "text-ink"}`}>
          <ClassStamp cls={moment.class} /> {name} · {moveName(game, cursor, moment.san)}
        </p>
        <p className="numeric mt-2 text-[length:var(--text-sm)] text-ink-2">{change(moment)}</p>
        <p className="numeric mt-1 text-[length:var(--text-sm)] text-ink-2">
          Move accuracy {moment.accuracy.toFixed(1)}
        </p>
      </div>
    </div>
  );
}

/** The class stamp on the corner of the square the move landed on, as chess sites mark it. */
function SquareStamp({ square, flipped, cls }: { square: string; flipped: boolean; cls: ReviewPly["class"] }) {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]) - 1;
  const col = flipped ? 7 - file : file;
  const row = flipped ? rank : 7 - rank;
  return (
    <span
      className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
      style={{ left: `${(col + 1) * 12.5}%`, top: `${row * 12.5}%` }}
    >
      <ClassStamp cls={cls} size={22} />
    </span>
  );
}

/** No game yet: paste one, or pick one of the player's own recent games. */
function Choose({
  paste,
  setPaste,
  error,
  onOpen,
}: {
  paste: string;
  setPaste: (v: string) => void;
  error?: string;
  onOpen: (pgn: string) => void;
}) {
  const mine = useMyGames();
  const navigate = useNavigate();
  const recent = mine.list.slice(0, 8);
  return (
    <div className="space-y-8">
      <section aria-label="Paste a game">
        <Kicker>Paste a game</Kicker>
        <label htmlFor="review-pgn" className="mt-4 block font-body text-[length:var(--text-md)] text-ink-2">
          A PGN from anywhere. Each move is graded as the engine reaches it.
        </label>
        <textarea
          id="review-pgn"
          value={paste}
          onChange={(e) => setPaste(e.target.value)}
          rows={8}
          spellCheck={false}
          placeholder="1. e4 e5 2. Nf3 …"
          className="numeric mt-2 w-full resize-y rounded-[var(--radius)] border border-ink-2 bg-paper px-3 py-2 text-[length:var(--text-sm)] text-ink placeholder:text-ink-2"
        />
        {error ? (
          <p role="alert" className="mt-1 font-body text-[length:var(--text-sm)] text-ink">
            {error}
          </p>
        ) : null}
        <Button className="mt-2" variant="primary" onClick={() => onOpen(paste)} disabled={paste.trim() === ""}>
          Review this game
        </Button>
      </section>
      <section aria-label="Your recent games">
        <Kicker>Your recent games</Kicker>
        {recent.length === 0 ? (
          <p className="mt-4 font-body text-[length:var(--text-md)] text-ink-2 italic">
            {mine.loading
              ? "Looking for your games…"
              : "No games of yours yet. Play one, or import yours in the Library."}
          </p>
        ) : (
          <ul className="mt-2">
            {recent.map((g) => (
              <li key={g.key} className="flex items-center justify-between border-b border-rule py-2">
                <span className="font-body text-[length:var(--text-md)] text-ink">
                  {g.side === "w" ? "White" : "Black"} vs {g.opponent}
                  <span className="numeric ml-2 text-[length:var(--text-sm)] text-ink-2">{g.result}</span>
                </span>
                <Button
                  variant="ghost"
                  onClick={() =>
                    "pgn" in g.open
                      ? navigate("/review", { state: { pgn: g.open.pgn } })
                      : navigate(`/review?game=${g.open.id}`)
                  }
                >
                  Review
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
