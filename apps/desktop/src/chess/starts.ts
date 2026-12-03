// Start positions for a new game: Chess960 by number, odds (handicap) and the board editor.
// The rules stay with the libraries: chess.js checks the position (normalizeStart), chessops
// writes Chess960 FENs (start960). No React, no Tauri.
import { START_FEN, drawReason, newGame, normalizeStart, outcome, placement } from "./game";
import { start960 } from "./chess960";

// The ten ways two knights stand on five squares, in Scharnagl's order.
const KNIGHTS: [number, number][] = [
  [0, 1],
  [0, 2],
  [0, 3],
  [0, 4],
  [1, 2],
  [1, 3],
  [1, 4],
  [2, 3],
  [2, 4],
  [3, 4],
];

/** Chess960 start No. `n` (0–959, Scharnagl's numbering; 518 is the standard start), White to move. */
export function chess960Start(n: number): string {
  const rank: string[] = Array(8).fill("");
  let k = n;
  rank[(k % 4) * 2 + 1] = "B";
  k = Math.floor(k / 4);
  rank[(k % 4) * 2] = "B";
  k = Math.floor(k / 4);
  const empty = () => rank.flatMap((p, i) => (p ? [] : [i]));
  rank[empty()[k % 6]] = "Q";
  k = Math.floor(k / 6);
  const free = empty();
  for (const i of KNIGHTS[k]) rank[free[i]] = "N";
  const [a, b, c] = empty();
  rank[a] = "R";
  rank[b] = "K";
  rank[c] = "R";
  const white = rank.join("");
  const fen = `${white.toLowerCase()}/pppppppp/8/8/8/8/PPPPPPPP/${white} w KQkq - 0 1`;
  const set = start960(fen);
  return set.ok ? set.fen : fen;
}

/** A random Chess960 start and its number. */
export function randomChess960(random = Math.random): { n: number; fen: string } {
  const n = Math.floor(random() * 960);
  return { n, fen: chess960Start(n) };
}

export type Odds = "pawn-and-move" | "knight" | "rook" | "queen";
export const ODDS: { id: Odds; label: string }[] = [
  { id: "pawn-and-move", label: "Pawn and move" },
  { id: "knight", label: "Knight" },
  { id: "rook", label: "Rook" },
  { id: "queen", label: "Queen" },
];

// The square each odds takes away from White; Black's is the same file on the 8th or 7th rank.
const ODDS_SQUARE: Record<Odds, string> = { "pawn-and-move": "f2", knight: "b1", rook: "a1", queen: "d1" };

/**
 * The standard start less the piece `giver` gives. With pawn and move, the side that gives the
 * pawn also gives the first move.
 */
export function oddsStart(odds: Odds, giver: "w" | "b"): string {
  let square = ODDS_SQUARE[odds];
  if (giver === "b") square = square[0] + (square[1] === "1" ? "8" : "7");
  const pieces = placement(START_FEN).filter((p) => p.square !== square);
  const turn = odds === "pawn-and-move" && giver === "w" ? "b" : "w";
  const r = normalizeStart(`${boardFen(pieces)} ${turn} KQkq - 0 1`);
  if (!r.ok) throw new Error(r.error); // every odds start is legal: a broken one is a bug here
  return r.fen;
}

export type Placed = { square: string; piece: string };

/** FEN's first field for a board of pieces such as { square: "e1", piece: "wK" }. */
export function boardFen(pieces: readonly Placed[]): string {
  const at = new Map(pieces.map((p) => [p.square, p.piece]));
  const ranks: string[] = [];
  for (let r = 8; r >= 1; r--) {
    let row = "";
    let gap = 0;
    for (const f of "abcdefgh") {
      const p = at.get(`${f}${r}`);
      if (!p) {
        gap++;
        continue;
      }
      if (gap) row += String(gap);
      gap = 0;
      row += p[0] === "w" ? p[1].toUpperCase() : p[1].toLowerCase();
    }
    ranks.push(row + (gap ? String(gap) : ""));
  }
  return ranks.join("/");
}

// chess.js's reasons for refusing a board, as the editor says them.
function plainly(error: string): string {
  if (/missing (white|black) king/.test(error)) return "Each side needs its king.";
  if (/too many (white|black) kings/.test(error)) return "Each side has one king.";
  if (/pawns are on the edge rows/.test(error)) return "Pawns cannot stand on the first or last rank.";
  return error.replace(/^Invalid FEN: /, "").replace(/^./, (c) => c.toUpperCase());
}

/** The editor's board (FEN's first field, or its pieces) as a start, or why it cannot start.
 *  Castling where king and rook stand. */
export function editorStart(
  board: string | readonly Placed[],
  turn: "w" | "b",
): { ok: true; fen: string } | { ok: false; error: string } {
  const field = typeof board === "string" ? board : boardFen(board);
  const r = normalizeStart(`${field} ${turn} KQkq - 0 1`);
  if (!r.ok) return { ok: false, error: plainly(r.error) };
  if (outcome(r.fen) || drawReason(newGame(r.fen), 0) === "insufficient")
    return { ok: false, error: "The game would be over before it starts." };
  return r;
}
