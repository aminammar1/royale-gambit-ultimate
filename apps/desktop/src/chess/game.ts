// The game model for boards that analyse: a start position and the moves played from it. All
// rules come from chess.js (ADR-03), and from chessops for Chess960 games (./chess960) and for
// whether a side can still mate (chess.js only says it of both sides at once); this file never
// decides what is legal. No React, no Tauri.
import { Chess, validateFen } from "chess.js";
import { Chess as Position } from "chessops/chess";
import { parseFen } from "chessops/fen";
import {
  CHESS960_TAG,
  isChess960Fen,
  isPromotion960,
  load960,
  outcome960,
  play960,
  pvToSan960,
  start960,
  targets960,
  toPgn960,
  drawReason960,
} from "./chess960";

export const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

/** One half-move, as played. */
export type Ply = {
  san: string;
  /** UCI, as the engine speaks: e2e4, e7e8q, e1g1. */
  uci: string;
  from: string;
  to: string;
  /** The position after the move. */
  fen: string;
};

/** A line of play: where it starts and what was played. Immutable; every change returns a new one. */
export type Game = {
  startFen: string;
  plies: readonly Ply[];
  /** PGN headers kept from an imported game (Event, White, Black...). Result is worked out again. */
  headers: Readonly<Record<string, string>>;
  /** PGN comments, by the position they follow. Side lines are not kept. */
  comments: Readonly<Record<string, string>>;
  /** Chess960 (Freestyle) or standard chess, which it is when left out. */
  variant?: Variant;
};

export type Variant = "standard" | "chess960";

export const newGame = (startFen = START_FEN): Game => ({ startFen, plies: [], headers: {}, comments: {} });

type Normal = { ok: true; fen: string } | { ok: false; error: string };

/**
 * A start position as the engine will see it, through chess.js: one space between fields,
 * castling rights only where king and rook still stand (chess.js would otherwise let a king
 * castle with no rook, and the server would refuse the move), and refused when the side not to
 * move is in check, which no game can reach.
 */
export function normalizeStart(raw: string): Normal {
  const fen = raw.trim().split(/\s+/).join(" ");
  const check = validateFen(fen);
  if (!check.ok) return { ok: false, error: check.error ?? "That FEN is not a legal position." };
  const chess = new Chess(fen);
  for (const color of ["w", "b"] as const) chess.setCastlingRights(color, chess.getCastlingRights(color));
  const f = chess.fen().split(" ");
  try {
    if (new Chess([f[0], f[1] === "w" ? "b" : "w", f[2], "-", f[4], f[5]].join(" ")).inCheck()) {
      return { ok: false, error: "The side not to move is in check: no game reaches that position." };
    }
  } catch {
    // The position with the other side to move does not load: nothing to check.
  }
  return { ok: true, fen: chess.fen() };
}

const toPly = (m: { san: string; lan: string; from: string; to: string; after: string }): Ply => ({
  san: m.san,
  uci: m.lan,
  from: m.from,
  to: m.to,
  fen: m.after,
});

/** The position after `cursor` plies (0 is the start). */
export function fenAt(game: Game, cursor: number): string {
  if (cursor <= 0) return game.startFen;
  return game.plies[Math.min(cursor, game.plies.length) - 1].fen;
}

/** The UCI moves from the start up to `cursor`: what the engine needs to know the history. */
export const ucisUpTo = (game: Game, cursor: number): string[] =>
  game.plies.slice(0, Math.max(0, cursor)).map((p) => p.uci);

/**
 * What the server needs to search the position at `cursor`: a standard game's start and every
 * move; a Chess960 game's position after its last castling or change of castling rights, and
 * the moves since (the server cannot replay 960 castling, and nothing before can repeat).
 */
export function searchFrom(game: Game, cursor: number): { fen: string; moves: string[] } {
  if (game.variant !== "chess960") return { fen: game.startFen, moves: ucisUpTo(game, cursor) };
  const end = Math.max(0, Math.min(cursor, game.plies.length));
  const rights = (fen: string) => fen.split(" ")[2];
  let from = end;
  while (from > 0 && rights(fenAt(game, from)) === rights(fenAt(game, from - 1))) from -= 1;
  return { fen: fenAt(game, from), moves: game.plies.slice(from, end).map((p) => p.uci) };
}

/**
 * Plays a move in the position at `cursor`. Anything after the cursor is replaced, as on a
 * score sheet where you cross out and continue. Returns undefined when the move is illegal.
 */
export function play(game: Game, cursor: number, from: string, to: string, promotion?: string): Game | undefined {
  if (game.variant === "chess960") {
    const ply = play960(fenAt(game, cursor), from, to, promotion);
    return ply && { ...game, plies: [...game.plies.slice(0, cursor), ply] };
  }
  const chess = new Chess(fenAt(game, cursor));
  try {
    const m = chess.move({ from, to, promotion });
    return { ...game, plies: [...game.plies.slice(0, cursor), toPly(m)] };
  } catch {
    return undefined;
  }
}

/** Where the piece on `from` can go in `fen` (none when it is not that side's turn). */
export function legalTargets(
  fen: string,
  from: string,
  variant: Variant = "standard",
): { square: string; capture: boolean }[] {
  if (variant === "chess960") return targets960(fen, from);
  const chess = new Chess(fen);
  const seen = new Map<string, boolean>();
  for (const m of chess.moves({ square: from as never, verbose: true })) {
    // chess.js counts en passant apart from captures; on the board it is one.
    seen.set(m.to, (seen.get(m.to) ?? false) || m.isCapture() || m.isEnPassant());
  }
  return [...seen].map(([square, capture]) => ({ square, capture }));
}

/** True when moving from `from` to `to` in `fen` is a pawn reaching the last rank. */
export function isPromotion(fen: string, from: string, to: string, variant: Variant = "standard"): boolean {
  if (variant === "chess960") return isPromotion960(fen, from, to);
  const chess = new Chess(fen);
  return chess.moves({ square: from as never, verbose: true }).some((m) => m.to === to && m.promotion !== undefined);
}

export type LoadResult = { ok: true; game: Game } | { ok: false; error: string };

/** Reads what a player pasted: a FEN, or a PGN (with or without headers). */
export function load(text: string): LoadResult {
  const input = text.trim();
  if (input === "") return { ok: false, error: "Paste a FEN or a PGN first." };
  if (/^[1-8pnbrqkPNBRQK/]+\s+[wb]\s/.test(input)) {
    if (isChess960Fen(input)) {
      const start = start960(input);
      return start.ok ? { ok: true, game: { ...newGame(start.fen), variant: "chess960" } } : start;
    }
    const start = normalizeStart(input);
    return start.ok ? { ok: true, game: newGame(start.fen) } : start;
  }
  if (CHESS960_TAG.test(input)) return load960(input);
  const chess = new Chess();
  try {
    chess.loadPgn(input);
  } catch {
    return { ok: false, error: "That is neither a FEN nor a PGN this board can read." };
  }
  const headers = chess.getHeaders();
  const history = chess.history({ verbose: true });
  // Where chess.js really started (a FEN tag counts with or without SetUp), not what the
  // headers seem to say; then the moves again from the cleaned start.
  const start = normalizeStart(history[0]?.before ?? chess.fen());
  if (!start.ok) return start;
  const replay = new Chess(start.fen);
  const plies: Ply[] = [];
  try {
    for (const m of history) plies.push(toPly(replay.move(m.san)));
  } catch {
    return { ok: false, error: "The moves do not fit the starting position." };
  }
  const comments = Object.fromEntries(chess.getComments().map((c) => [c.fen, c.comment]));
  return { ok: true, game: { startFen: start.fen, plies, headers, comments } };
}

/**
 * The game as PGN, its headers kept. `result` is for a game that ended off the board (a flag,
 * a resignation, a draw agreed); otherwise the board decides it.
 */
export function toPgn(game: Game, result?: "1-0" | "0-1" | "1/2-1/2"): string {
  if (game.variant === "chess960") return toPgn960(game, result);
  const chess = new Chess(game.startFen);
  for (const [key, value] of Object.entries(game.headers)) chess.setHeader(key, value);
  if (game.startFen !== START_FEN) {
    chess.setHeader("SetUp", "1");
    chess.setHeader("FEN", game.startFen);
  }
  if (game.comments[game.startFen]) chess.setComment(game.comments[game.startFen]);
  for (const p of game.plies) {
    chess.move(p.san);
    if (game.comments[p.fen]) chess.setComment(game.comments[p.fen]);
  }
  // The result is the board's, not the header's: a crossed-out game is no longer won.
  const board = chess.isCheckmate() ? (chess.turn() === "w" ? "0-1" : "1-0") : chess.isDraw() ? "1/2-1/2" : "*";
  chess.setHeader("Result", result ?? board);
  return chess.pgn();
}

/**
 * Turns an engine line (UCI moves from `fen`) into SAN, stopping at the first move that is not
 * legal: a line is only as good as its first bad move.
 */
export function pvToSan(fen: string, pv: readonly string[], variant: Variant = "standard"): string[] {
  if (variant === "chess960") return pvToSan960(fen, pv);
  const chess = new Chess(fen);
  const out: string[] = [];
  for (const uci of pv) {
    try {
      const m = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      out.push(m.san);
    } catch {
      break;
    }
  }
  return out;
}

/** Every legal move in `fen`, in UCI. */
export const legalUcis = (fen: string): string[] => new Chess(fen).moves({ verbose: true }).map((m) => m.lan);

/** A move written in SAN (a book's "Nf3", "O-O") as UCI in `fen`, or undefined when it is not legal there. */
export function sanToUci(fen: string, san: string): string | undefined {
  try {
    const m = new Chess(fen).move(san);
    return m.from + m.to + (m.promotion ?? "");
  } catch {
    return undefined;
  }
}

/** "20." for White to move, "19…" for Black: the number printed before a move in `fen`. */
export function moveNumberLabel(fen: string): string {
  const [, side, , , , full] = fen.split(" ");
  return side === "w" ? `${full}.` : `${full}…`;
}

/** A SAN line split into moves, each with the number printed before it, when one is: the parts
 *  of "19… Nxe4 20. Qd2 Nf6" are ("19…", Nxe4), ("20.", Qd2), (none, Nf6). */
export function numberedMoves(fen: string, sans: readonly string[]): { number?: string; san: string }[] {
  const [, side, , , , fullText] = fen.split(" ");
  let full = Number(fullText);
  let white = side === "w";
  return sans.map((san, i) => {
    const number = white ? `${full}.` : i === 0 ? `${full}…` : undefined;
    if (!white) full += 1;
    white = !white;
    return { number, san };
  });
}

/** The side to move in `fen`. */
export const sideToMove = (fen: string): "w" | "b" => (fen.split(" ")[1] === "b" ? "b" : "w");

/** How the game stands in `fen` when nobody can move: decided by chess.js, never by the engine. */
export function outcome(fen: string, variant: Variant = "standard"): "checkmate" | "stalemate" | undefined {
  if (variant === "chess960") return outcome960(fen);
  const chess = new Chess(fen);
  if (chess.isCheckmate()) return "checkmate";
  if (chess.isStalemate()) return "stalemate";
  return undefined;
}

/** `fen` with no castling rights: chess.js cannot read a Chess960 right named by file (Cgc), and
 *  check, the king's square and where pieces stand do not depend on castling. */
const boardOnly = (fen: string): string =>
  fen
    .split(" ")
    .map((f, i) => (i === 2 ? "-" : f))
    .join(" ");

/** Whether the side to move in `fen` is in check. */
export const inCheck = (fen: string): boolean => new Chess(boardOnly(fen)).inCheck();

/** The square of the king of `side` in `fen`, for the check mark. */
export function kingSquare(fen: string, side: "w" | "b"): string | undefined {
  const chess = new Chess(boardOnly(fen));
  for (const row of chess.board()) {
    for (const sq of row) {
      if (sq && sq.type === "k" && sq.color === side) return sq.square;
    }
  }
  return undefined;
}

/** Every piece on the board and its square, as `wK`, `bP`…, read by chess.js. Any board, even
 *  one no game can have (the board editor's, with no king yet): it lists pieces, it plays nothing. */
export function placement(fen: string): { square: string; piece: string }[] {
  // Read from the FEN's first field, not through chess.js: it keeps one king a side, and the
  // board editor may hold more.
  const out: { square: string; piece: string }[] = [];
  fen
    .split(" ")[0]
    .split("/")
    .forEach((row, i) => {
      let file = 0;
      for (const ch of row) {
        if (/\d/.test(ch)) file += Number(ch);
        else {
          if (file < 8 && i < 8 && /[pnbrqk]/i.test(ch)) {
            const color = ch === ch.toUpperCase() ? "w" : "b";
            out.push({ square: `${"abcdefgh"[file]}${8 - i}`, piece: `${color}${ch.toUpperCase()}` });
          }
          file += 1;
        }
      }
    });
  return out;
}

export type DrawReason = "threefold" | "fifty-moves" | "insufficient";

/**
 * A draw the rules make on their own after `cursor` plies, as chess sites score it: a position
 * seen three times, fifty moves with no capture and no pawn move, or no mate left for either side.
 * Repetition needs the moves, so the game is replayed. Checkmate always wins first.
 */
export function drawReason(game: Game, cursor: number): DrawReason | undefined {
  if (game.variant === "chess960") return drawReason960(game, cursor);
  const chess = new Chess(game.startFen);
  for (const p of game.plies.slice(0, cursor)) chess.move(p.san);
  if (chess.isCheckmate()) return undefined;
  if (chess.isInsufficientMaterial()) return "insufficient";
  // Counted here, not by chess.js: its count tells positions apart by an en passant square that
  // no legal capture uses. The FEN it writes names that square only when the capture is legal.
  const key = (fen: string) => fen.split(" ").slice(0, 4).join(" ");
  const here = key(fenAt(game, cursor));
  const seen = [game.startFen, ...game.plies.slice(0, cursor).map((p) => p.fen)].filter((f) => key(f) === here);
  if (seen.length >= 3) return "threefold";
  if (chess.isDrawByFiftyMoves()) return "fifty-moves";
  return undefined;
}

/** Whether `side` could still mate in `fen` by any series of moves: when the
 *  other side's flag falls, that side wins only if it could. */
export function canMate(fen: string, side: "w" | "b"): boolean {
  const setup = parseFen(fen);
  const pos = setup.isOk ? Position.fromSetup(setup.value) : undefined;
  // A position chessops cannot read is not taken from the player who still has time.
  return !pos?.isOk || !pos.value.hasInsufficientMaterial(side === "w" ? "white" : "black");
}
