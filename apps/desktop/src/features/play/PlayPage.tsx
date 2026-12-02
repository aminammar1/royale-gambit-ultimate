import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useEdition } from "../../app/edition";
import { editionDate } from "../../app/editionDate";
import { playBoardSound, soundFor } from "../../audio/boardSounds";
import { fenAt, inCheck, isPromotion, kingSquare, legalTargets, sideToMove } from "../../chess/game";
import { GLIDE_MS, useSettings } from "../../db/settings";
import { Button } from "../../ui/Button";
import { Kicker } from "../../ui/Kicker";
import { Masthead } from "../../ui/Masthead";
import { ScoreSheet } from "../analysis/ScoreSheet";
import { ThemedBoard, landingMs, type MoveGesture, type PromotionPiece } from "../board/ThemedBoard";
import { ConfirmButton } from "../library/ConfirmButton";
import { formatClock, other, timeLeft, type Clock, type Side, type TimeControl } from "./clock";
import { gamePgn, localGame, playerNames, usePlay, type Ending } from "./localGame";

const SIDE: Record<Side, string> = { w: "White", b: "Black" };

const PRESETS: { label: string; tc: TimeControl | null }[] = [
  { label: "Untimed", tc: null },
  { label: "5 + 0", tc: { minutes: 5, increment: 0 } },
  { label: "10 + 0", tc: { minutes: 10, increment: 0 } },
  { label: "10 + 5", tc: { minutes: 10, increment: 5 } },
  { label: "15 + 10", tc: { minutes: 15, increment: 10 } },
];
const sameControl = (a: TimeControl | null, b: TimeControl | null) =>
  a === b || (!!a && !!b && a.minutes === b.minutes && a.increment === b.increment);
const controlLabel = (tc: TimeControl | null) => (tc ? `${tc.minutes} + ${tc.increment}` : "Untimed");
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(n) ? n : lo));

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
      return `${SIDE[toMove]} resigned. ${SIDE[winner]} wins.`;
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
      className={`numeric min-w-[8rem] border px-4 py-1.5 text-center text-[length:var(--text-2xl)] leading-none ${
        running ? "border-ink bg-ink text-paper" : "border-ink text-ink"
      }`}
    >
      {formatClock(timeLeft(clock, side, now))}
    </span>
  );
}

function PlayerStrip({ side, name, clock, turn }: { side: Side; name: string; clock?: Clock; turn: boolean }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <p className="flex min-w-0 items-baseline gap-2">
        <span aria-hidden className="w-3 text-ink">
          {turn ? "▸" : ""}
        </span>
        <span className="truncate font-masthead text-[length:var(--text-2xl)] font-bold text-ink">{name}</span>
        <span className="label text-ink-2">{SIDE[side]}</span>
      </p>
      {clock ? <ClockFace clock={clock} side={side} /> : null}
    </div>
  );
}

/** New game; while a game is on, it asks first, so a game is never lost to a stray click. */
function NewGameButton({
  inProgress,
  variant,
  className = "",
}: {
  inProgress: boolean;
  variant: "primary" | "ghost";
  className?: string;
}) {
  if (!inProgress)
    return (
      <Button variant={variant} className={className} onClick={localGame.newGame}>
        New game
      </Button>
    );
  return (
    <ConfirmButton
      onConfirm={localGame.newGame}
      label="New game"
      armedLabel="Leave this game? Click again"
      className={`label px-4 py-2.5 text-[length:var(--text-sm)] ${
        variant === "primary" ? "border border-ink bg-ink text-paper" : "text-ink underline-offset-4 hover:underline"
      } ${className}`}
    >
      New game
    </ConfirmButton>
  );
}

function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="border-b border-rule py-3">
      {label}
      {children}
    </div>
  );
}

/**
 * Play (board `local-game.png`): two people at one board. The game itself lives in `usePlay`;
 * this page is the board, the clocks above and below it, the score sheet and the buttons.
 */
export function PlayPage() {
  const edition = useEdition();
  const s = usePlay();
  const sounds = useSettings((x) => x.sounds);
  const speed = useSettings((x) => x.pieceSpeed);
  const names = playerNames();

  const live = s.game.plies.length;
  const [viewing, setViewing] = useState<number>();
  const cursor = viewing !== undefined && viewing < live ? viewing : live;
  const fen = fenAt(s.game, cursor);
  const liveFen = fenAt(s.game, live);
  const toMove = sideToMove(liveFen);
  const atLive = cursor === live;

  const [selected, setSelected] = useState<string>();
  const [promotion, setPromotion] = useState<{ from: string; to: string }>();
  const [flipped, setFlipped] = useState(false);
  const [facing, setFacing] = useState<Side>(toMove);
  const [copied, setCopied] = useState<boolean>();

  const canPlay = !s.ending && atLive;
  const inProgress = live > 0 && !s.ending;

  // Auto-flip turns the board to the side to move once the move has landed.
  useEffect(() => {
    if (!s.autoFlip) return;
    const t = window.setTimeout(() => setFacing(toMove), GLIDE_MS[speed] + FLIP_PAUSE_MS);
    return () => window.clearTimeout(t);
  }, [toMove, s.autoFlip, speed]);
  const bottom: Side = ((s.autoFlip ? facing : "w") === "w") !== flipped ? "w" : "b";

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
    if (!piece && isPromotion(liveFen, from, to)) {
      setPromotion({ from, to });
      return false;
    }
    const played = localGame.move(from, to, piece);
    const ply = usePlay.getState().game.plies.at(-1);
    // A dropped piece is already down; a clicked one knocks when its glide lands.
    if (played && ply && sounds) void playBoardSound(soundFor(ply.san), gesture === "drop" ? 0 : landingMs());
    return played;
  };

  const takeBack = () => {
    const ply = s.game.plies.at(-1);
    if (localGame.takeBack() && ply && sounds) void playBoardSound("move", landingMs());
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

  const targets = useMemo(() => (selected && canPlay ? legalTargets(fen, selected) : []), [fen, selected, canPlay]);
  const last = cursor > 0 ? s.game.plies[cursor - 1] : undefined;
  const check = inCheck(fen) ? kingSquare(fen, sideToMove(fen)) : undefined;
  const headline = s.ending
    ? endingLine(s.ending, toMove)
    : `${SIDE[toMove]} to move.${inCheck(liveFen) ? " Check." : ""}`;
  const pending = !sameControl(s.timeControl, s.playing);
  const custom = s.timeControl && !PRESETS.some((p) => sameControl(p.tc, s.timeControl)) ? s.timeControl : undefined;
  const strip = (side: Side) => (
    <PlayerStrip side={side} name={names[side]} clock={s.clock} turn={!s.ending && toMove === side} />
  );

  return (
    <>
      <Masthead
        kicker="Play"
        title="Local game"
        dateline={[
          `${edition} edition`,
          editionDate(new Date()),
          `Game no. ${s.gameNo} · ${controlLabel(s.playing)}`,
          s.ending ? s.ending.result.replace("1/2", "½") : `${SIDE[toMove]} to move`,
        ]}
        actions={
          <>
            <Button variant="ghost" onClick={() => setFlipped((v) => !v)} aria-keyshortcuts="F">
              Flip
            </Button>
            <Button variant="ghost" onClick={() => void copy()} disabled={live === 0}>
              {copied === undefined ? "Copy PGN" : copied ? "Copied" : "Copy failed"}
            </Button>
            <NewGameButton inProgress={inProgress} variant="ghost" />
          </>
        }
      />

      <div className="grid gap-y-8 py-6 [grid-template-areas:'game_board_sheet'] grid-cols-[17rem_minmax(0,1fr)_19rem] max-[1279px]:grid-cols-[minmax(0,1fr)_18rem] max-[1279px]:[grid-template-areas:'board_sheet''board_game']">
        <section
          aria-label="This game"
          className="border-rule pr-5 [grid-area:game] max-[1279px]:border-l max-[1279px]:pr-0 max-[1279px]:pl-6"
        >
          <Kicker>This game</Kicker>
          <p
            aria-live="polite"
            className="mt-1 font-masthead text-[length:var(--text-xl)] leading-snug font-bold text-ink"
          >
            {headline}
          </p>
          {s.save ? (
            <p className="mt-1 font-body text-[length:var(--text-sm)] text-ink-2">
              {s.save === "saving"
                ? "Saving on this computer…"
                : s.save === "saved"
                  ? "Saved on this computer."
                  : `Not saved: ${s.save.error}. Copy the PGN to keep it.`}
            </p>
          ) : null}
          {!atLive ? (
            <p className="mt-1 font-body text-[length:var(--text-sm)] text-ink-2">
              Looking back.{" "}
              <button type="button" className="underline underline-offset-4" onClick={() => go(live)}>
                Back to the game
              </button>
            </p>
          ) : null}

          <div className="mt-4 border-t border-rule">
            <Row
              label={
                <div className="flex items-center justify-between">
                  <span className="label text-ink">Auto-flip</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={s.autoFlip}
                    aria-label="Auto-flip"
                    onClick={() => localGame.setAutoFlip(!s.autoFlip)}
                    className="label min-w-14 border border-ink-2 px-3 py-1 text-ink hover:border-ink"
                  >
                    {s.autoFlip ? "On" : "Off"}
                  </button>
                </div>
              }
            >
              <p className="mt-1 font-body text-[length:var(--text-sm)] text-ink-2">
                The board turns to the side to move.
              </p>
            </Row>
            <Row
              label={
                <span id="time-control" className="label block text-ink">
                  Time control
                </span>
              }
            >
              <div role="radiogroup" aria-labelledby="time-control" className="mt-2 flex flex-wrap gap-y-1">
                {[...PRESETS, { label: "Custom", tc: custom ?? { minutes: 3, increment: 2 } }].map((p, i) => {
                  const on = p.label === "Custom" ? !!custom : sameControl(p.tc, s.timeControl);
                  return (
                    <button
                      key={p.label}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => localGame.setTimeControl(p.tc)}
                      className={`label border border-ink-2 px-2.5 py-1 ${i > 0 ? "-ml-px" : ""} ${
                        on ? "relative border-ink bg-ink text-paper" : "text-ink hover:border-ink"
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
              {custom ? (
                <div className="mt-3 flex items-center gap-2 font-body text-[length:var(--text-sm)] text-ink">
                  <input
                    type="number"
                    aria-label="Minutes"
                    min={1}
                    max={180}
                    value={custom.minutes}
                    onChange={(e) =>
                      localGame.setTimeControl({ ...custom, minutes: clamp(e.target.valueAsNumber, 1, 180) })
                    }
                    className="numeric w-16 rounded-[var(--radius)] border border-ink-2 bg-paper px-2 py-1"
                  />
                  <span>min +</span>
                  <input
                    type="number"
                    aria-label="Seconds added per move"
                    min={0}
                    max={60}
                    value={custom.increment}
                    onChange={(e) =>
                      localGame.setTimeControl({ ...custom, increment: clamp(e.target.valueAsNumber, 0, 60) })
                    }
                    className="numeric w-16 rounded-[var(--radius)] border border-ink-2 bg-paper px-2 py-1"
                  />
                  <span>s a move</span>
                </div>
              ) : null}
              {pending ? (
                <p className="mt-2 font-body text-[length:var(--text-sm)] text-ink-2">
                  {controlLabel(s.timeControl)} from the next game.
                </p>
              ) : null}
            </Row>
          </div>
        </section>

        <section
          aria-label="Board"
          className="border-rule px-6 [grid-area:board] min-[1280px]:border-x max-[1279px]:pr-6 max-[1279px]:pl-0"
        >
          <div className="mx-auto w-full max-w-[min(100%,calc(100vh-17rem))]">
            {strip(other(bottom))}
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
            {strip(bottom)}
          </div>
        </section>

        <section aria-label="Score sheet" className="flex flex-col pl-6 [grid-area:sheet] max-[1279px]:pl-0">
          <Kicker aside={live > 0 ? `${Math.ceil(live / 2)} moves` : undefined}>Score sheet</Kicker>
          <ScoreSheet game={s.game} cursor={cursor} onGo={go} empty={`No moves yet. ${SIDE[toMove]} to move.`} />
          <div className="mt-auto grid gap-2 pt-6">
            <Button onClick={takeBack} disabled={!inProgress}>
              ↶ Take back move
            </Button>
            {s.drawOffer && !s.ending ? (
              <div role="group" aria-label="Draw offer" className="border border-ink p-3">
                <p className="font-body text-[length:var(--text-md)] text-ink">
                  {SIDE[s.drawOffer]} offers a draw. {SIDE[other(s.drawOffer)]}, do you accept?
                </p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <Button onClick={() => localGame.answerDraw(true)}>Accept</Button>
                  <Button onClick={() => localGame.answerDraw(false)}>Decline</Button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <Button onClick={localGame.offerDraw} disabled={!inProgress}>
                  Offer draw
                </Button>
                {inProgress ? (
                  <ConfirmButton
                    onConfirm={() => localGame.resign()}
                    label={`Resign for ${SIDE[toMove]}`}
                    armedLabel={`${SIDE[toMove]} resigns? Click again`}
                    className="label h-11 border border-ink-2 px-4 text-[length:var(--text-sm)] text-ink hover:border-ink"
                  >
                    Resign
                  </ConfirmButton>
                ) : (
                  <Button disabled>Resign</Button>
                )}
              </div>
            )}
            <NewGameButton inProgress={inProgress} variant="primary" className="h-12" />
          </div>
        </section>
      </div>
    </>
  );
}
