// Chess960 (Freestyle) games, with chessops (ADR-03 amended): the rules for 960 positions only;
// chess.js keeps standard chess. Castling is the king's move onto its rook (d1g1, b1a1), as in
// chessops and in Stockfish's UCI_Chess960. No React, no Tauri.
import { Chess, normalizeMove } from "chessops/chess";
import { makeFen, parseFen } from "chessops/fen";
import { parsePgn, startingPosition } from "chessops/pgn";
import { makeSanAndPlay, parseSan } from "chessops/san";
import type { Move } from "chessops/types";
import { makeSquare, makeUci, parseSquare, parseUci } from "chessops/util";
import type { DrawReason, Game, LoadResult, Ply } from "./game";

const STANDARD_BOARD = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR";
// Every piece on its back rank, every pawn on its own rank: a Chess960 start.
const SHUFFLED_START = /^[rnbqk]{8}\/p{8}\/8\/8\/8\/8\/P{8}\/[RNBQK]{8}$/;

/** A FEN that can only be Chess960: castling named by file (GCgc), or a shuffled start. */
export function isChess960Fen(fen: string): boolean {
  const [board = "", , castling = ""] = fen.trim().split(/\s+/);
  return /[A-Ha-h]/.test(castling) || (board !== STANDARD_BOARD && SHUFFLED_START.test(board));
}

/** A Chess960 FEN as this board writes it, or why it cannot be set up. */
export function start960(fen: string): { ok: true; fen: string } | { ok: false; error: string } {
  const pos = position(fen.trim().split(/\s+/).join(" "));
  return pos ? { ok: true, fen: makeFen(pos.toSetup()) } : { ok: false, error: "That Chess960 FEN cannot be set up." };
}

/** A Variant tag that names Chess960, as the sites write it. */
export const CHESS960_TAG = /\[Variant\s+"(?:chess\s*960|fischerandom|fischerrandom|freestyle)"\]/i;

function position(fen: string): Chess | undefined {
  const setup = parseFen(fen);
  if (setup.isErr) return undefined;
  const pos = Chess.fromSetup(setup.value);
  return pos.isOk ? pos.value : undefined;
}

function playMove(pos: Chess, move: Move): Ply {
  const uci = makeUci(move);
  const san = makeSanAndPlay(pos, move);
  return { san, uci, from: uci.slice(0, 2), to: uci.slice(2, 4), fen: makeFen(pos.toSetup()) };
}

/** Reads a Chess960 PGN: its start (the FEN tag, else the standard start) and its main line. */
export function load960(text: string): LoadResult {
  const [game] = parsePgn(text);
  if (!game) return { ok: false, error: "That is not a PGN this board can read." };
  const start = startingPosition(game.headers);
  if (start.isErr) return { ok: false, error: "The Chess960 start position cannot be read." };
  const pos = start.value as Chess;
  const startFen = makeFen(pos.toSetup());
  const plies: Ply[] = [];
  const comments: Record<string, string> = {};
  for (const node of game.moves.mainline()) {
    const move = parseSan(pos, node.san);
    if (!move) return { ok: false, error: "The moves do not fit the starting position." };
    const ply = playMove(pos, move);
    plies.push(ply);
    if (node.comments?.length) comments[ply.fen] = node.comments.join(" ");
  }
  const headers = Object.fromEntries([...game.headers].filter(([k]) => k !== "FEN" && k !== "SetUp"));
  return { ok: true, game: { startFen, plies, headers, comments, variant: "chess960" } };
}

/** Plays a move from `fen`; castling is the king onto its rook. Undefined when it is illegal. */
export function play960(fen: string, from: string, to: string, promotion?: string): Ply | undefined {
  const pos = position(fen);
  const f = parseSquare(from);
  const t = parseSquare(to);
  if (!pos || f === undefined || t === undefined) return undefined;
  const role = ({ q: "queen", r: "rook", b: "bishop", n: "knight" } as const)[promotion ?? ""];
  const move = normalizeMove(pos, role ? { from: f, to: t, promotion: role } : { from: f, to: t });
  return pos.isLegal(move) ? playMove(pos, move) : undefined;
}

/** Where the piece on `from` can go; the king's castling targets are its rooks' squares. */
export function targets960(fen: string, from: string): { square: string; capture: boolean }[] {
  const pos = position(fen);
  const f = parseSquare(from);
  if (!pos || f === undefined) return [];
  const piece = pos.board.get(f);
  return [...pos.dests(f)].map((sq) => {
    const there = pos.board.get(sq);
    const enPassant = piece?.role === "pawn" && sq === pos.epSquare;
    return { square: makeSquare(sq), capture: enPassant || (!!there && there.color !== pos.turn) };
  });
}

export function isPromotion960(fen: string, from: string, to: string): boolean {
  const pos = position(fen);
  const f = parseSquare(from);
  const t = parseSquare(to);
  if (!pos || f === undefined || t === undefined) return false;
  return pos.board.get(f)?.role === "pawn" && (t >> 3 === 0 || t >> 3 === 7) && pos.dests(f).has(t);
}

/** An engine line in SAN, to its first move that is not legal. */
export function pvToSan960(fen: string, pv: readonly string[]): string[] {
  const pos = position(fen);
  const out: string[] = [];
  if (!pos) return out;
  for (const uci of pv) {
    const move = parseUci(uci);
    if (!move || !pos.isLegal(move)) break;
    out.push(makeSanAndPlay(pos, move));
  }
  return out;
}

export function outcome960(fen: string): "checkmate" | "stalemate" | undefined {
  const pos = position(fen);
  if (!pos) return undefined;
  if (pos.isCheckmate()) return "checkmate";
  if (pos.isStalemate()) return "stalemate";
  return undefined;
}

/** A draw the rules make after `cursor` plies, as `drawReason` in game.ts, with chessops' rules. */
export function drawReason960(game: Game, cursor: number): DrawReason | undefined {
  const plies = game.plies.slice(0, Math.max(0, cursor));
  const fen = plies.at(-1)?.fen ?? game.startFen;
  const pos = position(fen);
  if (!pos || pos.isCheckmate()) return undefined;
  if (pos.isInsufficientMaterial()) return "insufficient";
  // chessops writes an en passant square only when the capture is legal, so FENs compare as positions.
  const key = (f: string) => f.split(" ").slice(0, 4).join(" ");
  if ([game.startFen, ...plies.map((p) => p.fen)].filter((f) => key(f) === key(fen)).length >= 3) return "threefold";
  if (pos.halfmoves >= 100) return "fifty-moves";
  return undefined;
}

/** The game as PGN, with its Variant and FEN tags; the result is `result`, else the board's. */
export function toPgn960(game: Game, result?: "1-0" | "0-1" | "1/2-1/2"): string {
  const last = game.plies.at(-1)?.fen ?? game.startFen;
  const end = outcome960(last);
  const board = end === "checkmate" ? (last.split(" ")[1] === "w" ? "0-1" : "1-0") : end ? "1/2-1/2" : "*";
  const outcome = result ?? board;
  const skip = new Set(["Variant", "SetUp", "FEN", "Result"]);
  const tags = [
    ...Object.entries(game.headers).filter(([k]) => !skip.has(k)),
    ["Variant", "Chess960"],
    ["SetUp", "1"],
    ["FEN", game.startFen],
    ["Result", outcome],
  ].map(([k, v]) => `[${k} "${String(v).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"]`);
  const [, side, , , , full] = game.startFen.split(" ");
  let n = Number(full) || 1;
  let white = side !== "b";
  const words: string[] = [];
  game.plies.forEach((p, i) => {
    if (white) words.push(`${n}.`);
    else if (i === 0) words.push(`${n}...`);
    words.push(p.san);
    if (game.comments[p.fen]) words.push(`{ ${game.comments[p.fen].replace(/}/g, ")")} }`);
    if (!white) n += 1;
    white = !white;
  });
  words.push(outcome);
  return `${tags.join("\n")}\n\n${words.join(" ")}\n`;
}
