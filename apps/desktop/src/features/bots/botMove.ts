// How a champion bot chooses its move: from his own openings while his book lasts, then on the
// app's Stockfish (`bot` slot) at his strength, after a wait a person would take. No React.
import type { EngineLine } from "../../api";
import { START_FEN, legalUcis, sanToUci, searchFrom, type Game } from "../../chess/game";
import type { Score } from "../../chess/score";
import { analyseLocal, type LocalRequest } from "../../engine/local";
import type { Side } from "../play/clock";
import type { Bot } from "./roster";

/** How many moves `side` has made in a game of `plies` half-moves from the start. */
const movesBy = (side: Side, plies: number) => (side === "w" ? Math.ceil(plies / 2) : Math.floor(plies / 2));

/**
 * His next move from his book (SAN), or undefined once his book is spent or the game left it.
 * Only from the standard start: his openings begin there.
 */
export function bookMove(bot: Bot, game: Game, side: Side, random = Math.random): string | undefined {
  if (game.variant === "chess960" || game.startFen !== START_FEN) return undefined;
  const sans = game.plies.map((p) => p.san);
  // White moves first from the standard start: an odd count of moves is Black's turn.
  if ((sans.length % 2 === 0 ? "w" : "b") !== side) return undefined;
  if (movesBy(side, sans.length) >= bot.at.bookMoves) return undefined;
  const next = new Set<string>();
  for (const line of bot.book[side === "w" ? "white" : "black"]) {
    const moves = line.split(" ");
    if (moves.length > sans.length && sans.every((san, i) => moves[i] === san)) next.add(moves[sans.length]);
  }
  const choices = [...next];
  return choices.length ? choices[Math.floor(random() * choices.length)] : undefined;
}

/**
 * How long he thinks, in milliseconds: a book move comes quickly; an engine move takes a share of
 * the time left, as a player spreads his clock over about forty moves, between 0.4 s and 3 s.
 */
export function thinkMs(book: boolean, timeLeft: number | undefined, random = Math.random): number {
  if (book) return 500 + random() * 700;
  const share = timeLeft === undefined ? 1200 + random() * 1300 : timeLeft / 40;
  return Math.round(Math.min(3000, Math.max(400, share)));
}

/** A weak bot's oversight: now and then a legal move at random (UCI), as a beginner plays one. */
export function oversight(bot: Bot, fen: string, random = Math.random): string | undefined {
  const s = bot.at.strength;
  if (!("random" in s) || random() >= s.random) return undefined;
  const moves = legalUcis(fen);
  return moves[Math.floor(random() * moves.length)];
}

/** The engine's request for his move: his Elo limit for a set time, or the lowest skill and a node limit. */
export function botRequest(bot: Bot, game: Game, movetime: number): LocalRequest {
  const { fen, moves } = searchFrom(game, game.plies.length);
  const base = { fen, moves, chess960: false, load: "light" as const, multipv: 1 };
  const s = bot.at.strength;
  return "elo" in s ? { ...base, elo: s.elo, movetime } : { ...base, skill: s.skill, nodes: s.nodes };
}

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = window.setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      window.clearTimeout(t);
      reject(new DOMException("stopped", "AbortError"));
    });
  });

/**
 * His move in UCI: from his book, else from the engine. Rejects when `signal` aborts (a take
 * back, a new game) or when the engine cannot play (LocalEngineError).
 */
export async function botMove(
  bot: Bot,
  game: Game,
  side: Side,
  timeLeft: number | undefined,
  signal: AbortSignal,
): Promise<string> {
  const fen = game.plies.at(-1)?.fen ?? game.startFen;
  const san = bookMove(bot, game, side);
  const book = san ? sanToUci(fen, san) : undefined;
  const ms = thinkMs(!!book, timeLeft);
  const quick = book ?? oversight(bot, fen);
  if (quick) {
    await wait(ms, signal);
    return quick;
  }
  const started = performance.now();
  let best: string | null = null;
  await analyseLocal(botRequest(bot, game, ms), { onInfo: () => undefined, onBest: (m) => (best = m), signal }, "bot");
  // A node-limited search ends at once: he still takes a moment, as a child would.
  await wait(Math.max(0, ms - (performance.now() - started)), signal);
  if (!best) throw new Error("the engine found no move");
  return best;
}

/** A score from `side`'s point of view, in centipawns; a mate counts as a whole queen and more. */
export function scoreFor(side: Side, score: Score): number {
  const white = "mate" in score ? Math.sign(score.mate) * 100_000 : score.cp;
  return side === "w" ? white : -white;
}

/** He takes a draw only when the engine sees him level or worse (within a fifth of a pawn). */
export const takesDraw = (side: Side, score: Score) => scoreFor(side, score) <= 20;

/** Asks the engine, at full strength, whether he takes the draw offered in this position. */
export async function answersDraw(game: Game, side: Side, signal: AbortSignal): Promise<boolean> {
  const { fen, moves } = searchFrom(game, game.plies.length);
  let last: EngineLine | undefined;
  await analyseLocal(
    { fen, moves, chess960: false, depth: 14, load: "light", multipv: 1 },
    { onInfo: (l) => (last = l.multipv === 1 ? l : last), signal },
    "bot",
  );
  return last ? takesDraw(side, last.score) : false;
}
