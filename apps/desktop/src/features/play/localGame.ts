// A game between two people at one board (Play): the moves, the clock, and how it ended. Held
// outside the page, so a game in progress is still there after a visit to another section. Rules
// come from src/chess (chess.js); this file only keeps the score. A finished game is saved on
// this computer at once (local first).
import { create } from "zustand";
import {
  START_FEN,
  canMate,
  drawReason,
  fenAt,
  newGame,
  outcome,
  play,
  sideToMove,
  toPgn,
  type DrawReason,
  type Game,
} from "../../chess/game";
import { localGamesDb } from "../../db/games";
import { useProfile } from "../../db/profile";
import { other, press, resume, startClock, stop, timeLeft, type Clock, type Side, type TimeControl } from "./clock";

export type Result = "1-0" | "0-1" | "1/2-1/2";
export type Reason = "checkmate" | "stalemate" | DrawReason | "timeout" | "resignation" | "agreement";
export type Ending = { result: Result; reason: Reason };

export type PlayState = {
  game: Game;
  /** This game's time control (null untimed), and its clock. */
  playing: TimeControl | null;
  clock?: Clock;
  /** The time control picked for games to come; it applies at once while no move is played. */
  timeControl: TimeControl | null;
  ending?: Ending;
  /** The side that offered a draw, until the other answers or moves on. */
  drawOffer?: Side;
  gameNo: number;
  autoFlip: boolean;
  save?: "saving" | "saved" | { error: string };
};

export const DEFAULT_TIME_CONTROL: TimeControl = { minutes: 10, increment: 0 };

export const fresh = (
  timeControl: TimeControl | null,
  gameNo: number,
  autoFlip: boolean,
  startFen = START_FEN,
): PlayState => ({
  game: newGame(startFen),
  playing: timeControl,
  clock: timeControl ? startClock(timeControl) : undefined,
  timeControl,
  gameNo,
  autoFlip,
});

export const usePlay = create<PlayState>(() => fresh(DEFAULT_TIME_CONTROL, 1, false));

const win = (side: Side): Result => (side === "w" ? "1-0" : "0-1");
const now = () => performance.now();
const get = usePlay.getState;
const set = usePlay.setState;
const toMove = (s: PlayState): Side => sideToMove(fenAt(s.game, s.game.plies.length));
const stopped = (s: PlayState, at: number) => s.clock && stop(s.clock, at);

/** How the position itself ends the game: mate, stalemate, or a draw the rules make. */
export function positionEnding(game: Game): Ending | undefined {
  const fen = fenAt(game, game.plies.length);
  const end = outcome(fen);
  if (end === "checkmate") return { result: win(other(sideToMove(fen))), reason: "checkmate" };
  if (end === "stalemate") return { result: "1/2-1/2", reason: "stalemate" };
  const draw = drawReason(game, game.plies.length);
  return draw && { result: "1/2-1/2", reason: draw };
}

/** Who sits at each side: the player's card plays White, a guest Black. */
export function playerNames(): Record<Side, string> {
  const name = useProfile.getState().card?.username;
  return name ? { w: name, b: "Guest" } : { w: "White", b: "Black" };
}

/** The PGN TimeControl tag: seconds plus increment, or "-" untimed. */
export const timeControlTag = (tc: TimeControl | null) => (tc ? `${tc.minutes * 60}+${tc.increment}` : "-");

const pgnDate = (d: Date) =>
  `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;

/** The game as PGN with its headers, and its result once it has ended. */
export function gamePgn(s: PlayState): string {
  const names = playerNames();
  const headers: Record<string, string> = {
    Event: "Local game",
    Site: "Royale Gambit Ultimate",
    Date: pgnDate(new Date()),
    White: names.w,
    Black: names.b,
    TimeControl: timeControlTag(s.playing),
  };
  if (s.ending) headers.Termination = s.ending.reason === "timeout" ? "Time forfeit" : "Normal";
  return toPgn({ ...s.game, headers }, s.ending?.result);
}

const describe = (error: unknown) =>
  typeof error === "object" && error !== null && "message" in error ? String(error.message) : String(error);

/** Ends the game (with `patch`, the last move or the stopped clock) and saves it here. */
function finish(ending: Ending, patch: Partial<PlayState>) {
  set({ ...patch, ending, drawOffer: undefined, save: "saving" });
  const s = get();
  const saved = (save: PlayState["save"]) => {
    if (get().gameNo === s.gameNo) set({ save });
  };
  localGamesDb
    .save({
      pgn: gamePgn(s),
      result: ending.result,
      reason: ending.reason,
      timeControl: timeControlTag(s.playing),
      playedAt: Date.now(),
    })
    .then(
      () => saved("saved"),
      (error: unknown) => saved({ error: describe(error) }),
    );
}

/** The running side's time is already out, its timer not yet fired: the flag decides first. */
function flagDown(s: PlayState, at: number): boolean {
  if (!s.clock?.running || timeLeft(s.clock, s.clock.running, at) > 0) return false;
  localGame.flag(at);
  return true;
}

/** What the players do. Times are performance.now() milliseconds; tests pass their own. */
export const localGame = {
  /** Plays a move for the side to move; false when it is illegal or the game is over. */
  move(from: string, to: string, promotion?: string, at = now()): boolean {
    const s = get();
    if (s.ending) return false;
    // A move made after the flag fell (the timer came late) does not count.
    if (flagDown(s, at)) return false;
    const mover = toMove(s);
    const game = play(s.game, s.game.plies.length, from, to, promotion);
    if (!game) return false;
    const clock = s.clock && press(s.clock, mover, at);
    const ending = positionEnding(game);
    if (ending) finish(ending, { game, clock: clock && stop(clock, at) });
    // An offer stands while its own side moves; the other side moving on declines it.
    else set({ game, clock, drawOffer: s.drawOffer === mover ? s.drawOffer : undefined });
    return true;
  },

  /** The running side's time is out: it loses, or draws when the other side could never mate. */
  flag(at = now()) {
    const s = get();
    const c = s.clock;
    if (s.ending || !c?.running || timeLeft(c, c.running, at) > 0) return;
    const winner = other(c.running);
    const ending: Ending = canMate(fenAt(s.game, s.game.plies.length), winner)
      ? { result: win(winner), reason: "timeout" }
      : { result: "1/2-1/2", reason: "timeout" };
    finish(ending, { clock: stop(c, at) });
  },

  /** The side to move resigns. */
  resign(at = now()) {
    const s = get();
    if (s.ending || s.game.plies.length === 0 || flagDown(s, at)) return;
    finish({ result: win(other(toMove(s))), reason: "resignation" }, { clock: stopped(s, at) });
  },

  /** The side to move offers a draw; the other side answers. */
  offerDraw() {
    const s = get();
    if (s.ending || s.drawOffer || s.game.plies.length === 0) return;
    set({ drawOffer: toMove(s) });
  },

  answerDraw(accept: boolean, at = now()) {
    const s = get();
    if (s.ending || !s.drawOffer || flagDown(s, at)) return;
    if (accept) finish({ result: "1/2-1/2", reason: "agreement" }, { clock: stopped(s, at) });
    else set({ drawOffer: undefined });
  },

  /** Takes back the last move, while the game is on. */
  takeBack(at = now()): boolean {
    const s = get();
    const n = s.game.plies.length;
    if (s.ending || n === 0 || flagDown(s, at)) return false;
    const game = { ...s.game, plies: s.game.plies.slice(0, -1) };
    const back = sideToMove(fenAt(game, n - 1));
    // Every move after White's first was timed and earned the increment, which goes back with it.
    const clock = s.clock && (n === 1 ? stop(s.clock, at) : resume(s.clock, back, at, s.clock.increment));
    set({ game, clock, drawOffer: undefined });
    return true;
  },

  newGame() {
    const s = get();
    set(fresh(s.timeControl, s.gameNo + 1, s.autoFlip), true);
  },

  setTimeControl(timeControl: TimeControl | null) {
    const s = get();
    if (s.game.plies.length === 0 && !s.ending)
      set({ timeControl, playing: timeControl, clock: timeControl ? startClock(timeControl) : undefined });
    else set({ timeControl });
  },

  setAutoFlip(autoFlip: boolean) {
    set({ autoFlip });
  },
};
