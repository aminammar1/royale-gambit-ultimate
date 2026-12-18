// A game between two people at one board (Play): who sits where, how it starts, the moves, the
// clock, and how it ended. Held outside the page, so a game in progress is still there after a
// visit to another section. Rules come from src/chess; this file only keeps the score. A finished
// game is saved on this computer at once (local first), with both new ratings when it was rated.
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
  type Variant,
} from "../../chess/game";
import { chess960Start, editorStart, oddsStart, type Odds } from "../../chess/starts";
import { localGamesDb } from "../../db/games";
import { playersDb, type LocalPlayer, type PlayerInput } from "../../db/players";
import type { BotId } from "../bots/roster";
import { other, press, resume, startClock, stop, timeLeft, type Clock, type Side, type TimeControl } from "./clock";
import { eloChange } from "./elo";

export type Result = "1-0" | "0-1" | "1/2-1/2";
export type Reason = "checkmate" | "stalemate" | DrawReason | "timeout" | "resignation" | "agreement";
export type Ending = { result: Result; reason: Reason };

/** Who sits at a side: a player from the list (id, and the rating they sat down with), a guest,
 *  or a champion bot (M10). */
export type Seat = { id?: number; name: string; rating?: number; games?: number; avatar?: string | null; bot?: BotId };
export const GUEST: Seat = { name: "Guest" };

/** How the game starts: the standard position, a Chess960 one by number, odds, or a set-up board. */
export type StartChoice =
  | { kind: "standard" }
  | { kind: "chess960"; n: number }
  | { kind: "odds"; odds: Odds; giver: Side }
  | { kind: "custom"; board: string; turn: Side };

/** The setup page's choices, kept for the games to come. Seats hold player ids; none is a guest. */
export type Setup = {
  white?: number;
  black?: number;
  timeControl: TimeControl | null;
  start: StartChoice;
  rated: boolean;
};

export type PlayState = {
  /** The setup page, or the board. */
  stage: "setup" | "game";
  setup: Setup;
  /** The people who play here, as last read from this computer. */
  players: LocalPlayer[];
  playersError?: string;
  /** This game's players, and whether it counts for their ratings. */
  seats: Record<Side, Seat>;
  rated: boolean;
  /** How the ratings moved when a rated game ended. */
  ratingChange?: Record<Side, number>;
  game: Game;
  /** This game's time control (null untimed), and its clock. */
  playing: TimeControl | null;
  clock?: Clock;
  ending?: Ending;
  /** The side that offered a draw, until the other answers or moves on. */
  drawOffer?: Side;
  gameNo: number;
  autoFlip: boolean;
  save?: "saving" | "saved" | { error: string };
  /** A game against a champion bot: which bot, and the side it plays. Never rated. */
  bot?: { id: BotId; side: Side };
};

export const DEFAULT_TIME_CONTROL: TimeControl = { minutes: 10, increment: 0 };
const DEFAULT_SETUP: Setup = { timeControl: DEFAULT_TIME_CONTROL, start: { kind: "standard" }, rated: true };

/** A game about to start, on the board, with nothing kept from before but `keep`. */
export const fresh = (
  timeControl: TimeControl | null,
  gameNo: number,
  autoFlip: boolean,
  startFen = START_FEN,
  keep: Partial<PlayState> = {},
): PlayState => ({
  stage: "game",
  setup: { ...DEFAULT_SETUP, timeControl },
  players: [],
  seats: { w: GUEST, b: GUEST },
  rated: false,
  game: newGame(startFen),
  playing: timeControl,
  clock: timeControl ? startClock(timeControl) : undefined,
  gameNo,
  autoFlip,
  ...keep,
});

export const usePlay = create<PlayState>(() => ({
  ...fresh(DEFAULT_TIME_CONTROL, 0, false),
  stage: "setup",
}));

/** Why the setup cannot start a game (a set-up board no game could have), or nothing. */
export function startProblem(setup: Setup): string | undefined {
  if (setup.start.kind !== "custom") return undefined;
  const r = editorStart(setup.start.board, setup.start.turn);
  return r.ok ? undefined : r.error;
}

/** The start position a choice makes; a set-up board that cannot start shows as it stands. */
export function startFenOf(start: StartChoice): string {
  switch (start.kind) {
    case "standard":
      return START_FEN;
    case "chess960":
      return chess960Start(start.n);
    case "odds":
      return oddsStart(start.odds, start.giver);
    case "custom": {
      const r = editorStart(start.board, start.turn);
      return r.ok ? r.fen : `${start.board} ${start.turn} - - 0 1`;
    }
  }
}

/** Ratings move only in a fair game between two players from the list: no odds, no set-up board. */
export const canRate = (setup: Setup): boolean =>
  (setup.start.kind === "standard" || setup.start.kind === "chess960") &&
  setup.white !== undefined &&
  setup.black !== undefined &&
  setup.white !== setup.black;

const win = (side: Side): Result => (side === "w" ? "1-0" : "0-1");
const now = () => performance.now();
const get = usePlay.getState;
const set = usePlay.setState;
const toMove = (s: PlayState): Side => sideToMove(fenAt(s.game, s.game.plies.length));
const stopped = (s: PlayState, at: number) => s.clock && stop(s.clock, at);

/** How the position itself ends the game: mate, stalemate, or a draw the rules make. */
export function positionEnding(game: Game): Ending | undefined {
  const fen = fenAt(game, game.plies.length);
  const end = outcome(fen, game.variant);
  if (end === "checkmate") return { result: win(other(sideToMove(fen))), reason: "checkmate" };
  if (end === "stalemate") return { result: "1/2-1/2", reason: "stalemate" };
  const draw = drawReason(game, game.plies.length);
  return draw && { result: "1/2-1/2", reason: draw };
}

/** The PGN TimeControl tag: seconds plus increment, or "-" untimed. */
export const timeControlTag = (tc: TimeControl | null) => (tc ? `${tc.minutes * 60}+${tc.increment}` : "-");

const pgnDate = (d: Date) =>
  `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;

/** The game as PGN with its headers, and its result once it has ended. */
export function gamePgn(s: PlayState): string {
  const headers: Record<string, string> = {
    Event: s.bot ? "Game against a champion bot" : s.rated ? "Rated local game" : "Local game",
    Site: "Royale Gambit Ultimate",
    Date: pgnDate(new Date()),
    White: s.seats.w.name,
    Black: s.seats.b.name,
    TimeControl: timeControlTag(s.playing),
  };
  if (s.seats.w.rating !== undefined) headers.WhiteElo = String(s.seats.w.rating);
  if (s.seats.b.rating !== undefined) headers.BlackElo = String(s.seats.b.rating);
  if (s.ending) headers.Termination = s.ending.reason === "timeout" ? "Time forfeit" : "Normal";
  return toPgn({ ...s.game, headers }, s.ending?.result);
}

const describe = (error: unknown) =>
  typeof error === "object" && error !== null && "message" in error ? String(error.message) : String(error);

const SCORE: Record<Result, 0 | 0.5 | 1> = { "1-0": 1, "0-1": 0, "1/2-1/2": 0.5 };

/** Ends the game (with `patch`, the last move or the stopped clock) and saves it here. */
function finish(ending: Ending, patch: Partial<PlayState>) {
  const before = get();
  const { w, b } = before.seats;
  // A game over before both sides have moved is not rated, as on chess sites.
  const plies = (patch.game ?? before.game).plies.length;
  const rated =
    before.rated && plies >= 2 && w.rating !== undefined && b.rating !== undefined
      ? eloChange(
          { rating: w.rating, games: w.games ?? 0 },
          { rating: b.rating, games: b.games ?? 0 },
          SCORE[ending.result],
        )
      : undefined;
  set({ ...patch, ending, drawOffer: undefined, save: "saving", ratingChange: rated });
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
      whiteId: w.id,
      blackId: b.id,
      ratingChange: rated && { white: rated.w, black: rated.b },
      bot: s.bot?.id,
    })
    .then(
      () => {
        saved("saved");
        if (rated) void localGame.loadPlayers();
      },
      (error: unknown) => saved({ error: describe(error) }),
    );
}

export const seatOf = (players: readonly LocalPlayer[], id: number | undefined): Seat => {
  const p = players.find((x) => x.id === id);
  return p ? { id: p.id, name: p.name, rating: p.rating, games: p.games, avatar: p.avatar } : GUEST;
};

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

  /** The side to move resigns; against a bot, the person does, whoever is to move. */
  resign(at = now()) {
    const s = get();
    if (s.ending || s.game.plies.length === 0 || flagDown(s, at)) return;
    const loser = s.bot ? other(s.bot.side) : toMove(s);
    finish({ result: win(other(loser)), reason: "resignation" }, { clock: stopped(s, at) });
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

  /**
   * Against a bot, takes back the person's last move and the bot's answer, so it is the person's
   * turn again; between people, the last move. False when there is no move of theirs to take back.
   */
  takeBackMine(at = now()): boolean {
    const s = get();
    if (!s.bot) return localGame.takeBack(at);
    const mine = other(s.bot.side);
    const start = sideToMove(s.game.startFen);
    // The person's moves so far: every other ply, from the first that was theirs.
    const theirs = Math.floor((s.game.plies.length + (start === mine ? 1 : 0)) / 2);
    if (theirs === 0) return false;
    do {
      if (!localGame.takeBack(at)) return false;
    } while (toMove(get()) !== mine);
    return true;
  },

  /** A game against a champion bot from the standard start: `you` play `side`, never rated. */
  startBot(bot: { id: BotId; name: string; rating: number }, side: Side, you: Seat, timeControl: TimeControl | null) {
    const { gameNo, players, setup } = get();
    const botSeat: Seat = { name: bot.name, rating: bot.rating, bot: bot.id };
    const next = fresh(timeControl, gameNo + 1, false, START_FEN, {
      setup: { ...setup, timeControl },
      players,
      seats: side === "w" ? { w: you, b: botSeat } : { w: botSeat, b: you },
      rated: false,
      bot: { id: bot.id, side: other(side) },
    });
    set(next, true);
  },

  /** Starts a game from the setup page's choices. */
  start() {
    const { setup, players, gameNo, autoFlip } = get();
    if (startProblem(setup)) return;
    const variant: Variant | undefined = setup.start.kind === "chess960" ? "chess960" : undefined;
    const next = fresh(setup.timeControl, gameNo + 1, autoFlip, startFenOf(setup.start), {
      setup,
      players,
      seats: { w: seatOf(players, setup.white), b: seatOf(players, setup.black) },
      rated: setup.rated && canRate(setup),
    });
    set({ ...next, game: { ...next.game, variant } }, true);
  },

  /** The same game again with the sides swapped (the odds go with the player who gave them). */
  rematch() {
    const { setup, bot, seats, playing } = get();
    if (bot) {
      const b = seats[bot.side];
      localGame.startBot({ id: bot.id, name: b.name, rating: b.rating ?? 0 }, bot.side, seats[other(bot.side)], playing);
      return;
    }
    const start = setup.start.kind === "odds" ? { ...setup.start, giver: other(setup.start.giver) } : setup.start;
    set({ setup: { ...setup, white: setup.black, black: setup.white, start } });
    localGame.start();
  },

  /** Back to the setup page; the board keeps the last game until the next one starts. */
  newGame() {
    set({ stage: "setup" });
  },

  setSetup(patch: Partial<Setup>) {
    set({ setup: { ...get().setup, ...patch } });
  },

  /** Seats a player (or a guest, with no id); one already at the other side swaps over. */
  seat(side: Side, id: number | undefined) {
    const { setup } = get();
    const here = side === "w" ? "white" : "black";
    const there = side === "w" ? "black" : "white";
    const swap = id !== undefined && setup[there] === id;
    set({ setup: { ...setup, [here]: id, ...(swap ? { [there]: setup[here] } : {}) } });
  },

  swapSides() {
    const { setup } = get();
    set({ setup: { ...setup, white: setup.black, black: setup.white } });
  },

  /** Draws who plays White. */
  randomSides(random = Math.random) {
    if (random() < 0.5) localGame.swapSides();
  },

  /** Reads the players from this computer; the first two sit down when both seats are empty. */
  async loadPlayers() {
    try {
      const players = await playersDb.list();
      const { setup } = get();
      const known = (id?: number) => (players.some((p) => p.id === id) ? id : undefined);
      let white = known(setup.white);
      let black = known(setup.black);
      if (white === undefined && black === undefined) {
        white = players[0]?.id;
        black = players[1]?.id;
      }
      set({ players, playersError: undefined, setup: { ...setup, white, black } });
    } catch (error) {
      set({ playersError: describe(error) });
    }
  },

  async addPlayer(input: PlayerInput): Promise<LocalPlayer> {
    const p = await playersDb.add(input);
    await localGame.loadPlayers();
    return p;
  },

  async updatePlayer(id: number, input: PlayerInput) {
    await playersDb.update(id, input);
    await localGame.loadPlayers();
  },

  async removePlayer(id: number) {
    await playersDb.remove(id);
    const { setup } = get();
    set({
      setup: {
        ...setup,
        white: setup.white === id ? undefined : setup.white,
        black: setup.black === id ? undefined : setup.black,
      },
    });
    await localGame.loadPlayers();
  },

  setAutoFlip(autoFlip: boolean) {
    set({ autoFlip });
  },
};
