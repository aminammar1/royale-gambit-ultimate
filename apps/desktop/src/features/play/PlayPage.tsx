import { ArrowCounterClockwise, BookOpen, ChartLine, Flag, Handshake } from "@phosphor-icons/react";
import { AnimatePresence } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { useEdition } from "../../app/edition";
import { editionDate } from "../../app/editionDate";
import { playBoardSound, soundFor } from "../../audio/boardSounds";
import { START_FEN, fenAt, inCheck, isPromotion, kingSquare, legalTargets, sideToMove } from "../../chess/game";
import { materialEdge, type Edge } from "../../chess/material";
import { GLIDE_MS, useSettings } from "../../db/settings";
import { Button } from "../../ui/Button";
import { Kicker } from "../../ui/Kicker";
import { Masthead } from "../../ui/Masthead";
import { ScoreSheet } from "../analysis/ScoreSheet";
import { ThemedBoard, landingMs, type MoveGesture, type PromotionPiece } from "../board/ThemedBoard";
import { piecesFor } from "../board/pieces";
import { answersDraw, botMove } from "../bots/botMove";
import { ChampionFlag, Portrait } from "../bots/Portrait";
import { botName, botOf, botRating, type Bot } from "../bots/roster";
import { ConfirmButton } from "../library/ConfirmButton";
import { categoryOf, controlLabel, formatClock, other, timeLeft, type Clock, type Side } from "./clock";
import { gamePgn, localGame, usePlay, type Ending, type PlayState, type Seat } from "./localGame";
import { KingBadges, MatchCard, ResultCard } from "./Moments";
import { SetupPage } from "./SetupPage";
import { Avatar } from "./avatars";

const SIDE: Record<Side, string> = { w: "White", b: "Black" };

// After auto-flip's move lands, a breath before the board turns, so the move is seen first.
const FLIP_PAUSE_MS = 250;

/** How the game ended, in a sentence. `toMove` is the side to move when it ended. */
function endingLine(e: Ending, toMove: Side): string {
  const winner: Side = e.result === "1-0" ? "w" : "b";
  switch (e.reason) {
    case "checkmate":
      return `Checkmate. ${SIDE[winner]} wins.`;
    case "stalemate":
      return "Stalemate. The game is drawn.";
    case "threefold":
      return "Drawn by threefold repetition.";
    case "fifty-moves":
      return "Drawn: fifty moves without a capture or a pawn move.";
    case "insufficient":
      return "Drawn: neither side can mate.";
    case "timeout":
      return e.result === "1/2-1/2"
        ? `${SIDE[toMove]}'s time ran out, but ${SIDE[other(toMove)]} cannot mate. Drawn.`
        : `${SIDE[toMove]}'s time ran out. ${SIDE[winner]} wins.`;
    case "resignation":
      // The loser resigned: the side to move between people, the person against a bot.
      return `${SIDE[other(winner)]} resigned. ${SIDE[winner]} wins.`;
    case "agreement":
      return "Drawn by agreement.";
  }
}

/** Typing in a field keeps the arrow keys and F for the field. */
const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.tagName === "INPUT" || target.isContentEditable);

/**
 * A clock face. It re-renders on its own, only when the time it shows changes (each second, each
 * tenth under ten seconds), so the board never re-renders for the clock.
 */
function ClockFace({ clock, side }: { clock: Clock; side: Side }) {
  const running = clock.running === side;
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (!running) return;
    let timer = 0;
    const tick = () => {
      const at = performance.now();
      setNow(at);
      const left = timeLeft(clock, side, at);
      const step = left < 10_000 ? 100 : 1_000;
      timer = window.setTimeout(tick, (left % step || step) + 1);
    };
    tick();
    return () => window.clearTimeout(timer);
  }, [clock, side, running]);
  return (
    <span
      role="timer"
      aria-label={`${SIDE[side]}'s clock`}
      className={`numeric min-w-[6.5rem] shrink-0 rounded-[var(--radius)] border px-3 py-1.5 text-center text-[length:var(--text-xl)] leading-none @3xl:min-w-[8rem] @3xl:text-[length:var(--text-2xl)] ${
        running ? "border-ink bg-ink text-paper" : "border-ink text-ink"
      }`}
    >
      {formatClock(timeLeft(clock, side, now))}
    </span>
  );
}

/** What a side is up in material: the pieces, small, in the other side's colour, and +N. */
function MaterialEdge({ side, edge }: { side: Side; edge: Edge }) {
  const pieces = piecesFor(useSettings((x) => x.pieces));
  const theirs = other(side);
  if (!edge.taken.length) return null;
  return (
    <span aria-label={`${SIDE[side]} is up ${edge.taken.join(" ")}`} className="flex items-center">
      {edge.taken.map((role, i) => {
        const render = pieces[`${theirs}${role.toUpperCase()}`];
        return (
          <span key={i} aria-hidden className={`block size-5 ${i > 0 && edge.taken[i - 1] === role ? "-ml-2.5" : ""}`}>
            {render ? render() : null}
          </span>
        );
      })}
      {edge.score > 0 ? (
        <span className="numeric ml-1.5 text-[length:var(--text-sm)] text-ink-2">+{edge.score}</span>
      ) : null}
    </span>
  );
}

/** The side's own king, so White and Black read the same in both editions. */
function SideKing({ side }: { side: Side }) {
  const king = piecesFor(useSettings((x) => x.pieces))[`${side}K`];
  return (
    <span aria-hidden className="block size-4 shrink-0">
      {king ? king() : null}
    </span>
  );
}

function PlayerStrip({
  side,
  seat,
  clock,
  turn,
  edge,
}: {
  side: Side;
  seat: Seat;
  clock?: Clock;
  turn: boolean;
  edge: Edge;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <div className="flex min-w-0 items-center gap-3">
        <span className={`rounded-[var(--radius)] p-px ${turn ? "outline-2 outline-offset-1 outline-ink" : ""}`}>
          {seat.bot ? (
            <Portrait id={botOf(seat.bot).id} face className="size-11 border border-rule" />
          ) : (
            <Avatar name={seat.name} avatar={seat.avatar} size={44} />
          )}
        </span>
        <div className="min-w-0">
          <p className="flex min-w-0 items-baseline gap-2">
            <span className="truncate font-masthead text-[length:var(--text-xl)] leading-tight font-bold text-ink">
              {seat.name}
            </span>
            {seat.bot ? <ChampionFlag code={botOf(seat.bot).at.flag} className="self-center text-[0.8rem]" /> : null}
            {seat.rating !== undefined ? (
              <span className="numeric text-[length:var(--text-sm)] text-ink-2">({seat.rating})</span>
            ) : null}
          </p>
          <div className="flex h-5 items-center gap-2">
            <SideKing side={side} />
            {edge.taken.length ? (
              <MaterialEdge side={side} edge={edge} />
            ) : (
              <span className="label text-ink-2">
                {SIDE[side]}
                {turn ? <span className="text-ink"> · {seat.bot ? "thinking …" : "to move"}</span> : null}
              </span>
            )}
          </div>
        </div>
      </div>
      {clock ? <ClockFace clock={clock} side={side} /> : null}
    </div>
  );
}

/** New game (the setup page); while a game is on, it asks first, so a game is never lost to a stray click. */
function NewGameButton({
  inProgress,
  variant,
  className = "",
  label = "New game",
}: {
  inProgress: boolean;
  variant: "primary" | "secondary" | "ghost";
  className?: string;
  /** "Another champion" against a bot: back to the champions. */
  label?: string;
}) {
  if (!inProgress)
    return (
      <Button variant={variant} className={className} onClick={localGame.newGame}>
        {label}
      </Button>
    );
  return (
    <ConfirmButton
      onConfirm={localGame.newGame}
      label={label}
      armedLabel="Leave this game? Click again"
      className={`label px-4 py-2.5 text-[length:var(--text-sm)] ${
        variant === "primary" ? "border border-ink bg-ink text-paper" : "text-ink underline-offset-4 hover:underline"
      } ${className}`}
    >
      {label}
    </ConfirmButton>
  );
}

/** Play: the setup page until a game starts, then the game. */
export function PlayPage() {
  const stage = usePlay((s) => s.stage);
  // A game against a champion lives on the Champions page.
  const bot = usePlay((s) => !!s.bot);
  return stage === "setup" || bot ? <SetupPage /> : <GameView />;
}

/** What the score sheet says of a bot's book: how long he plays his own openings. */
function bookNote(bot: Bot): string {
  const n = bot.at.bookMoves;
  return `${bot.first}’s first ${n === 1 ? "move comes" : `${n} moves come`} from his own openings; then the engine plays at ${botRating(bot.at)}.`;
}

const saveLine = (save: PlayState["save"]) =>
  save === "saving"
    ? "Saving on this computer…"
    : save === "saved"
      ? "Saved on this computer."
      : save
        ? `Not saved: ${save.error}. Copy the PGN to keep it.`
        : undefined;

// How long the card that opens a game stays over the board.
const MATCH_CARD_MS = 1600;

/**
 * A game between two people at one board (board `local-game.png`, made plainer): the board large
 * with each player at their side, the score sheet and the buttons beside it. Against a champion
 * bot (M10, `bots-champions-v1.3`), the bot plays its side from its book, then on the engine.
 */
export function GameView() {
  const edition = useEdition();
  const navigate = useNavigate();
  const s = usePlay();
  const sounds = useSettings((x) => x.sounds);
  const speed = useSettings((x) => x.pieceSpeed);
  const variant = s.game.variant;

  const live = s.game.plies.length;
  const [viewing, setViewing] = useState<number>();
  const cursor = viewing !== undefined && viewing < live ? viewing : live;
  const fen = fenAt(s.game, cursor);
  const liveFen = fenAt(s.game, live);
  const toMove = sideToMove(liveFen);
  const atLive = cursor === live;

  // Against a champion bot: who he is, his side, and whether he is to move.
  const bot = s.bot ? botOf(s.bot.id) : undefined;
  const botSide = s.bot?.side;
  const mine = botSide && other(botSide);
  const botsTurn = !!botSide && !s.ending && toMove === botSide;
  // Why he could not play, at the move where it happened, so it clears when the game moves on.
  const [botError, setBotError] = useState<{ at: string; message: string }>();
  // The move number at which he last declined a draw, so the page says so until the next move.
  const [declinedAt, setDeclinedAt] = useState<string>();

  const [selected, setSelected] = useState<string>();
  const [promotion, setPromotion] = useState<{ from: string; to: string }>();
  const [flipped, setFlipped] = useState(false);
  const [facing, setFacing] = useState<Side>(toMove);
  const [copied, setCopied] = useState<boolean>();
  const [introSeen, setIntroSeen] = useState<number>();
  const [resultClosed, setResultClosed] = useState<number>();

  // Against a bot the offer waits for his answer: a move made meanwhile would be drawn by his look at the old position.
  const canPlay = !s.ending && atLive && !botsTurn && !(bot && s.drawOffer);
  const inProgress = live > 0 && !s.ending;

  // Auto-flip turns the board to the side to move once the move has landed.
  useEffect(() => {
    if (!s.autoFlip) return;
    const t = window.setTimeout(() => setFacing(toMove), GLIDE_MS[speed] + FLIP_PAUSE_MS);
    return () => window.clearTimeout(t);
  }, [toMove, s.autoFlip, speed]);
  // Against a bot the person sits at the bottom.
  const seated: Side = mine ?? (s.autoFlip ? facing : "w");
  const bottom: Side = (seated === "w") !== flipped ? "w" : "b";

  // The flag falls on time, from the clock's own timestamps.
  useEffect(() => {
    const c = s.clock;
    if (!c?.running || s.ending) return;
    let timer = 0;
    const wait = () => {
      const left = timeLeft(c, c.running ?? "w", performance.now());
      if (left <= 0) localGame.flag();
      else timer = window.setTimeout(wait, left + 5);
    };
    wait();
    return () => window.clearTimeout(timer);
  }, [s.clock, s.ending]);

  // The card that opens the game leaves on its own, or with the first move.
  const showIntro = introSeen !== s.gameNo && live === 0 && !s.ending;
  useEffect(() => {
    if (!showIntro) return;
    const t = window.setTimeout(() => setIntroSeen(s.gameNo), MATCH_CARD_MS);
    return () => window.clearTimeout(t);
  }, [showIntro, s.gameNo]);

  // The bot plays when it is his turn, once the card that opens the game has gone.
  useEffect(() => {
    if (!s.bot || !botsTurn || showIntro) return;
    const { id, side } = s.bot;
    const ctrl = new AbortController();
    const { game, clock } = usePlay.getState();
    const left = clock ? timeLeft(clock, side, performance.now()) : undefined;
    const at = `${s.gameNo}:${live}`;
    botMove(botOf(id), game, side, left, ctrl.signal).then(
      (uci) => {
        if (ctrl.signal.aborted || !localGame.move(uci.slice(0, 2), uci.slice(2, 4), uci[4])) return;
        const ply = usePlay.getState().game.plies.at(-1);
        if (ply && sounds) void playBoardSound(soundFor(ply.san), landingMs());
      },
      (error: unknown) => {
        if (!ctrl.signal.aborted) setBotError({ at, message: error instanceof Error ? error.message : String(error) });
      },
    );
    return () => ctrl.abort();
    // One search a turn: the game number and the move count say which turn it is.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.gameNo, live, botsTurn, showIntro]);

  // A draw offered to the bot: the engine, at full strength, answers for him.
  useEffect(() => {
    if (!botSide || s.drawOffer === undefined || s.drawOffer === botSide || s.ending) return;
    const ctrl = new AbortController();
    const at = `${s.gameNo}:${live}`;
    answersDraw(usePlay.getState().game, botSide, ctrl.signal).then(
      (accept) => {
        if (ctrl.signal.aborted) return;
        if (!accept) setDeclinedAt(at);
        localGame.answerDraw(accept);
      },
      () => !ctrl.signal.aborted && localGame.answerDraw(false),
    );
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.drawOffer, s.gameNo]);

  // A new game or the end puts the board back at the live position, with nothing picked.
  const stage = `${s.gameNo}:${s.ending?.reason ?? ""}`;
  const [seenStage, setSeenStage] = useState(stage);
  if (seenStage !== stage) {
    setSeenStage(stage);
    setViewing(undefined);
    setSelected(undefined);
    setPromotion(undefined);
  }

  const go = (ply: number) => {
    const to = Math.max(0, Math.min(ply, live));
    const stepped = to === cursor + 1 ? s.game.plies[cursor] : to === cursor - 1 ? s.game.plies[to] : undefined;
    if (stepped && sounds) void playBoardSound(soundFor(stepped.san), landingMs());
    setViewing(to >= live ? undefined : to);
    setSelected(undefined);
    setPromotion(undefined);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (typing(event.target) || event.metaKey || event.ctrlKey || event.altKey) return;
      const keys: Record<string, () => void> = {
        ArrowLeft: () => go(cursor - 1),
        ArrowRight: () => go(cursor + 1),
        Home: () => go(0),
        End: () => go(live),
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
  });

  const tryMove = (from: string, to: string, gesture: MoveGesture, piece?: PromotionPiece): boolean => {
    setSelected(undefined);
    if (!piece && isPromotion(liveFen, from, to, variant)) {
      setPromotion({ from, to });
      return false;
    }
    const played = localGame.move(from, to, piece);
    const ply = usePlay.getState().game.plies.at(-1);
    // A dropped piece is already down; a clicked one knocks when its glide lands.
    if (played && ply && sounds) void playBoardSound(soundFor(ply.san), gesture === "drop" ? 0 : landingMs());
    return played;
  };

  // The finished game on the Analysis page, at its last move, as chess sites offer after a game.
  const analyze = () => navigate("/analyze", { state: { pgn: gamePgn(usePlay.getState()) } });
  // Or its review: each move graded, each side's accuracy (M5).
  const reviewGame = () => navigate("/review", { state: { pgn: gamePgn(usePlay.getState()) } });

  const takeBack = () => {
    const ply = s.game.plies.at(-1);
    if (localGame.takeBackMine() && ply && sounds) void playBoardSound("move", landingMs());
    setViewing(undefined);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(gamePgn(usePlay.getState()));
      setCopied(true);
    } catch {
      setCopied(false);
    }
    setTimeout(() => setCopied(undefined), 2000);
  };

  const targets = useMemo(
    () => (selected && canPlay ? legalTargets(fen, selected, variant) : []),
    [fen, selected, canPlay, variant],
  );
  const edge = useMemo(() => materialEdge(fen), [fen]);
  const last = cursor > 0 ? s.game.plies[cursor - 1] : undefined;
  const check = inCheck(fen) ? kingSquare(fen, sideToMove(fen)) : undefined;
  const check_ = inCheck(liveFen) ? " Check." : "";
  const headline = s.ending
    ? endingLine(s.ending, toMove)
    : bot
      ? botsTurn
        ? `${bot.first} is thinking.`
        : `Your move.${check_}`
      : `${SIDE[toMove]} to move.${check_}`;
  const botLine = !bot
    ? undefined
    : botError?.at === `${s.gameNo}:${live}`
      ? `${bot.first} cannot play: ${botError.message}.`
      : s.drawOffer && s.drawOffer !== botSide
        ? `You offer a draw. ${bot.first} is thinking it over.`
        : declinedAt === `${s.gameNo}:${live}`
          ? `${bot.first} declines the draw.`
          : undefined;
  const category = categoryOf(s.playing);
  const line = [
    category === "Untimed" ? "Untimed" : `${category} · ${controlLabel(s.playing)}`,
    variant === "chess960" ? "Chess960" : s.game.startFen !== START_FEN ? "Own start" : "",
    s.rated ? "Rated" : "Friendly",
  ]
    .filter(Boolean)
    .join(" · ");
  const strip = (side: Side) => (
    <PlayerStrip
      side={side}
      seat={s.seats[side]}
      clock={s.clock}
      turn={!s.ending && toMove === side}
      edge={edge[side]}
    />
  );
  const bothGuests = s.seats.w.id === undefined && s.seats.b.id === undefined;
  const showResult = !!s.ending && resultClosed !== s.gameNo && atLive;

  return (
    <div className="@container">
      <Masthead
        kicker={bot ? "Play · Champions" : "Section B · Play · Local game"}
        title={bot ? `vs. ${botName(bot)}` : bothGuests ? "Local game" : `${s.seats.w.name} vs. ${s.seats.b.name}`}
        dateline={[
          `${edition} edition`,
          editionDate(new Date()),
          `Game no. ${s.gameNo} · ${line}`,
          s.ending ? s.ending.result.replace("1/2", "½") : botsTurn && bot ? `${bot.first} to move` : `${SIDE[toMove]} to move`,
        ]}
        actions={
          <>
            <Button variant="ghost" onClick={() => setFlipped((v) => !v)} aria-keyshortcuts="F">
              Flip
            </Button>
            <Button variant="ghost" onClick={() => void copy()} disabled={live === 0}>
              {copied === undefined ? "Copy PGN" : copied ? "Copied" : "Copy failed"}
            </Button>
            <NewGameButton inProgress={inProgress} variant="ghost" label={bot ? "Another champion" : undefined} />
          </>
        }
      />

      <div className="mx-auto grid max-w-[max(18rem,min(40rem,calc(100vh-20rem)))] gap-8 py-6 @4xl:max-w-none @4xl:grid-cols-[minmax(0,1fr)_20rem] @6xl:grid-cols-[minmax(0,1fr)_23rem]">
        <section aria-label="Board" className="min-w-0">
          <div className="mx-auto w-full max-w-[min(100%,calc(100vh-20rem))] min-w-[18rem]">
            {strip(other(bottom))}
            <div className="relative">
              <ThemedBoard
                fen={fen}
                orientation={bottom === "w" ? "white" : "black"}
                onMove={tryMove}
                lastMove={last ? { from: last.from, to: last.to } : undefined}
                check={check}
                selected={selected}
                targets={targets}
                onPick={setSelected}
                interactive={canPlay}
                promotion={promotion ? { square: promotion.to, color: toMove } : undefined}
                onPromote={(piece) => {
                  const p = promotion;
                  setPromotion(undefined);
                  if (p && piece) tryMove(p.from, p.to, "click", piece);
                }}
                label={`Board, ${SIDE[toMove]} to move${inCheck(liveFen) ? ", in check" : ""}`}
              />
              <KingBadges
                ending={atLive ? s.ending : undefined}
                kings={{ w: kingSquare(fen, "w"), b: kingSquare(fen, "b") }}
                bottom={bottom}
              />
              <MatchCard show={showIntro} seats={s.seats} line={line} />
              <AnimatePresence>
                {showResult && s.ending ? (
                  <ResultCard
                    ending={s.ending}
                    seats={s.seats}
                    ratingChange={s.ratingChange}
                    save={saveLine(s.save)}
                    onRematch={localGame.rematch}
                    onNewGame={localGame.newGame}
                    newGameLabel={bot ? "Another champion" : undefined}
                    onReview={bot ? reviewGame : undefined}
                    portrait={bot ? <Portrait id={bot.id} face className="size-22 border border-ink" /> : undefined}
                    onAnalyze={analyze}
                    onClose={() => setResultClosed(s.gameNo)}
                  />
                ) : null}
              </AnimatePresence>
            </div>
            {strip(bottom)}
          </div>
        </section>

        <section
          aria-label="This game"
          className="flex min-h-0 min-w-0 flex-col @4xl:border-l @4xl:border-rule @4xl:pl-8"
        >
          <p aria-live="polite" className="font-masthead text-[length:var(--text-2xl)] leading-snug font-bold text-ink">
            {headline}
          </p>
          <p className="mt-1 min-h-5 font-body text-[length:var(--text-sm)] text-ink-2">
            {!atLive ? (
              <>
                Looking back.{" "}
                <button type="button" className="underline underline-offset-4" onClick={() => go(live)}>
                  Back to the game
                </button>
              </>
            ) : (
              (botLine ?? saveLine(s.save) ?? line)
            )}
          </p>
          {bot ? (
            <div className="mt-4 flex gap-3 border-t border-b border-t-ink border-b-rule py-3">
              <Portrait id={bot.id} face className="h-26 w-21 shrink-0 border border-rule" />
              <div className="min-w-0">
                <p className="label text-ink-2">Your opponent · {bot.version === "kid" ? "as a kid" : "at his peak"}</p>
                <p className="numeric mt-1 text-[length:var(--text-xs)] text-ink-2">
                  {bot.at.when} · {bot.at.source} {botRating(bot.at)}
                </p>
                <p className="mt-1.5 font-body text-[length:var(--text-sm)] leading-snug text-ink italic">{bot.at.bio}</p>
              </div>
            </div>
          ) : null}
          <div className="mt-4">
            <Kicker aside={live > 0 ? `${Math.ceil(live / 2)} moves` : undefined}>Score sheet</Kicker>
          </div>
          <ScoreSheet game={s.game} cursor={cursor} onGo={go} empty={`No moves yet. ${SIDE[toMove]} to move.`} />
          {bot ? (
            <p className="mt-3 flex gap-2 font-body text-[length:var(--text-sm)] leading-snug text-ink-2 italic">
              <BookOpen aria-hidden size={16} weight="fill" className="mt-0.5 shrink-0" />
              {bookNote(bot)}
            </p>
          ) : null}
          <div className="mt-auto grid gap-2 pt-6">
            {s.drawOffer && !s.ending && !bot ? (
              <div role="group" aria-label="Draw offer" className="border border-ink p-3">
                <p className="font-body text-[length:var(--text-md)] text-ink">
                  {SIDE[s.drawOffer]} offers a draw. {SIDE[other(s.drawOffer)]}, do you accept?
                </p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <Button onClick={() => localGame.answerDraw(true)}>Accept</Button>
                  <Button onClick={() => localGame.answerDraw(false)}>Decline</Button>
                </div>
              </div>
            ) : null}
            {s.ending ? (
              <>
                <Button variant="primary" className="flex h-12 items-center justify-center gap-2" onClick={reviewGame}>
                  <ChartLine aria-hidden size={16} weight="fill" /> Review the game
                </Button>
                <Button className="h-12" onClick={analyze}>
                  Analyze the game
                </Button>
                <div className="grid grid-cols-2 gap-2">
                  <Button className="h-12" onClick={localGame.rematch}>
                    Rematch
                  </Button>
                  <NewGameButton
                    inProgress={false}
                    variant="secondary"
                    className="h-12"
                    label={bot ? "Another champion" : undefined}
                  />
                </div>
              </>
            ) : (
              <>
                <Button
                  onClick={takeBack}
                  disabled={!inProgress}
                  className="flex items-center justify-center gap-2"
                  aria-label="Take back move"
                >
                  <ArrowCounterClockwise aria-hidden size={16} weight="fill" /> Take back move
                </Button>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    onClick={localGame.offerDraw}
                    disabled={!inProgress || !!s.drawOffer || botsTurn}
                    className="flex items-center justify-center gap-2"
                    aria-label="Offer draw"
                  >
                    <Handshake aria-hidden size={16} weight="fill" /> Draw
                  </Button>
                  {inProgress ? (
                    <ConfirmButton
                      onConfirm={() => localGame.resign()}
                      label={bot ? "Resign" : `Resign for ${SIDE[toMove]}`}
                      armedLabel={bot ? "Resign? Click again" : `${SIDE[toMove]} resigns? Click again`}
                      className="label flex h-11 items-center justify-center gap-2 border border-ink-2 px-4 text-[length:var(--text-sm)] text-ink hover:border-ink"
                    >
                      <Flag aria-hidden size={16} weight="fill" /> Resign
                    </ConfirmButton>
                  ) : (
                    <Button disabled>Resign</Button>
                  )}
                </div>
                {/* Against a bot the masthead's Another champion does this, and the panel keeps its height. */}
                {bot ? null : <NewGameButton inProgress={inProgress} variant="primary" className="h-12" />}
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
