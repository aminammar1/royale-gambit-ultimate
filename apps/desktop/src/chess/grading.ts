// The review math in the app (ADR-08, amended 2026-12-09): a copy of services/review's
// grading.py for live accuracy on the Analysis page, held to the same golden cases
// (contracts/fixtures/review/cases.json) and calibration. A change to the math changes both
// copies and the cases together. Positions come with the engine's lines, White's view, the first
// line first; no lines when the side to move is mated or stalemated. Grading a prefix of the
// positions grades the moves it covers. Chess rules come from chess.js (ADR-03). No React.
import { Chess, type Color, type Move, type PieceSymbol } from "chess.js";
import { positionKey, type OpeningTable } from "./openings";
import type { Score } from "./score";

const CEILING = 1000;
export const CLASSES = [
  "brilliant",
  "great",
  "best",
  "excellent",
  "good",
  "book",
  "forced",
  "inaccuracy",
  "mistake",
  "miss",
  "blunder",
] as const;
export type GradeClass = (typeof CLASSES)[number];
const KEY = new Set<GradeClass>(["brilliant", "great", "miss", "mistake", "blunder"]);
/** How bad a class is, for "the worse of" two. */
const SEVERITY: Partial<Record<GradeClass, number>> = {
  best: 0,
  excellent: 1,
  good: 2,
  inaccuracy: 3,
  mistake: 4,
  blunder: 5,
};
const VALUES: Partial<Record<PieceSymbol, number>> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
export const PHASES = ["opening", "middlegame", "endgame"] as const;
export type Phase = (typeof PHASES)[number];

export type Line = { score: Score; pv: readonly string[] };
/** `b_slope`, `c_slope`: how b and c move with the mover's rating, per 1000 points from 1500
 * (method fit-v3); absent, one curve for every player. */
export type Params = { a: number; b: number; c: number; w: number; b_slope?: number; c_slope?: number };
type Elo = number | null;
export type RatingParams = { r0: number; r1: number; r2: number };

/** A graded move, shaped as the review contract's `Ply`. */
export type GradedPly = {
  ply: number;
  color: Color;
  san: string;
  uci: string;
  class: GradeClass;
  phase: Phase;
  eval_before: Score;
  eval_after: Score;
  wp_before: number;
  wp_after: number;
  accuracy: number;
  best: { uci: string; san: string; score: Score };
};

export type Side = {
  accuracy: number | null;
  game_rating: number | null;
  counts: Record<GradeClass, number>;
  phases: Record<Phase, number | null>;
};

export type Summary = { white: Side; black: Side; key_moments: number[] };

/** Python's round(x, digits): the exact value rounded, a tie to the even digit. Only a value whose
 * double is an odd multiple of 2^-(digits+1) is an exact tie (88.25, 0.125), as toFixed rounds
 * ties up. */
export function pyRound(x: number, digits: number): number {
  if (Number.isInteger(x * 2 ** (digits + 1)) && (x * 2 ** (digits + 1)) % 2 !== 0) {
    const down = Math.floor(x * 10 ** digits);
    return (down % 2 === 0 ? down : down + 1) / 10 ** digits;
  }
  return Number(x.toFixed(digits));
}
const round2 = (x: number) => pyRound(x, 2);
const halfmoves = (fen: string) => Number(fen.split(" ")[4] ?? 0);

/** The game's phase before a move: the endgame once 6 or fewer queens, rooks, bishops and
 * knights are left; the opening for the first 10 moves while more than 10 are; else middlegame. */
export function phase(board: Chess): Phase {
  let pieces = 0;
  for (const row of board.board()) for (const sq of row) if (sq && sq.type !== "p" && sq.type !== "k") pieces++;
  if (pieces <= 6) return "endgame";
  return board.moveNumber() <= 10 && pieces > 10 ? "opening" : "middlegame";
}

/** The win% for a White-view centipawn score, kept to ±1000. */
export function winPct(cp: number): number {
  const c = Math.max(-CEILING, Math.min(CEILING, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * c)) - 1);
}

export function scoreCp(score: Score): number {
  if ("cp" in score) return Math.max(-CEILING, Math.min(CEILING, score.cp));
  return score.mate > 0 ? CEILING : -CEILING;
}

/** Positions seen so far, by key: repetitions need the game's history, not only its board. */
type Seen = Map<string, number>;
const count = (seen: Seen, fen: string) => seen.get(positionKey(fen)) ?? 0;

/** A draw the player to move could claim: threefold or fifty moves, now or by the move they
 * announce (as python-chess's can_claim_draw). */
function canClaimDraw(board: Chess, seen: Seen): boolean {
  const fen = board.fen();
  const moves = board.moves({ verbose: true });
  if (moves.length === 0) return false;
  if (halfmoves(fen) >= 100 || count(seen, fen) >= 3) return true;
  // A fifty-move claim by a move needs a move left after it, as python-chess's.
  return moves.some(
    (m) =>
      count(seen, m.after) >= 2 ||
      (halfmoves(fen) >= 99 && m.piece !== "p" && !m.captured && new Chess(m.after).moves().length > 0),
  );
}

/** The position's White-view score: the end of the game when it is over, else the first line. A
 * draw by rule is 0 whatever the engine says (it does not see repetitions at the root); a
 * threefold or fifty-move draw counts only where it was claimed: `claimed`. */
export function positionScore(lines: readonly Line[], board: Chess, seen: Seen, claimed = false): Score {
  if (board.isCheckmate()) return { cp: board.turn() === "w" ? -CEILING : CEILING };
  if (
    board.isStalemate() ||
    board.isInsufficientMaterial() ||
    count(seen, board.fen()) >= 5 ||
    halfmoves(board.fen()) >= 150 ||
    (claimed && canClaimDraw(board, seen))
  )
    return { cp: 0 };
  return lines[0]?.score ?? { cp: 0 };
}

/** A move's accuracy from the mover's win% before and after it. With the mover's rating, the
 * curve is the rating's (docs/review/game-review-method.md §4.1); without it, the 1500 one. */
export function moveAccuracy(before: number, after: number, p: Params, rating: Elo = null): number {
  if (after >= before) return 100;
  let { b, c } = p;
  if (rating !== null) {
    const step = (rating - 1500) / 1000;
    b *= Math.max(0.2, 1 + (p.b_slope ?? 0) * step);
    c *= Math.max(0, 1 + (p.c_slope ?? 0) * step);
  }
  return Math.max(0, Math.min(100, p.a * Math.exp(-b * (before - after)) + c));
}

const pstdev = (xs: readonly number[]) => {
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, x) => a + (x - mean) ** 2, 0) / xs.length);
};

/** Each side's game accuracy from the White-view win% of every position, the start included.
 * `ratings`: White's and Black's, for the move-accuracy curve. */
export function sideAccuracies(
  wps: readonly number[],
  whiteFirst: boolean,
  params: Params,
  ratings: [Elo, Elo] = [null, null],
): [number | null, number | null] {
  if (wps.length < 2) return [null, null];
  const size = Math.max(2, Math.min(8, Math.floor((wps.length - 1) / 10)));
  const windows: number[][] = Array.from({ length: Math.min(size, wps.length) - 2 }, () => wps.slice(0, size));
  for (let i = 0; i < wps.length - size + 1; i++) windows.push(wps.slice(i, i + size));
  if (windows.length === 0) windows.push([...wps]);
  const weights = windows.map((w) => Math.max(0.5, Math.min(12, pstdev(w))));
  const out: (number | null)[] = [];
  for (const white of [true, false]) {
    const accs: [number, number][] = [];
    for (let i = 0; i < wps.length - 1; i++) {
      if (((i % 2 === 0) === whiteFirst) !== white) continue;
      const [before, after] = white ? [wps[i], wps[i + 1]] : [100 - wps[i], 100 - wps[i + 1]];
      accs.push([moveAccuracy(before, after, params, ratings[white ? 0 : 1]), weights[i]]);
    }
    if (accs.length === 0) {
      out.push(null);
      continue;
    }
    const weighted = accs.reduce((s, [a, w]) => s + a * w, 0) / accs.reduce((s, [, w]) => s + w, 0);
    const harmonic = accs.length / accs.reduce((s, [a]) => s + 1 / Math.max(1, a), 0);
    out.push(params.w * weighted + (1 - params.w) * harmonic);
  }
  return [out[0], out[1]];
}

/** How strongly a side played, as a rating: the opponent's rating moved by the gap between the
 * two accuracies; none without the opponent's rating. */
export function gameRating(
  accuracy: number | null,
  opponentAccuracy: number | null,
  opponentRating: number | null,
  rating: RatingParams | null,
): number | null {
  if (accuracy === null || opponentAccuracy === null || opponentRating === null || rating === null) return null;
  const value = rating.r0 + rating.r1 * opponentRating + rating.r2 * (accuracy - opponentAccuracy);
  return Math.max(100, Math.min(3200, Math.round(value / 50) * 50));
}

function balance(board: Chess, color: Color): number {
  let total = 0;
  for (const row of board.board())
    for (const sq of row) if (sq) total += (sq.color === color ? 1 : -1) * (VALUES[sq.type] ?? 0);
  return total;
}

/** Plays a UCI move on `board`; chess.js throws when it is not legal there. */
const play = (board: Chess, uci: string) =>
  board.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

/** Plays a UCI move on `board`; false when it is not legal there. */
function tryUci(board: Chess, uci: string): boolean {
  try {
    play(board, uci);
    return true;
  } catch {
    return false;
  }
}

/** The moved piece is taken at once in the engine's line, and the mover is 2 or more down for
 * the next 4 moves of it: a sacrifice accepted. */
function sacrifice(board: Chess, move: Move, reply: readonly string[]): boolean {
  if (move.piece === "p" || move.piece === "k" || move.promotion) return false;
  if (reply.length === 0 || reply[0].slice(2, 4) !== move.to) return false;
  const color = board.turn();
  const start = balance(board, color);
  const line = new Chess(board.fen());
  play(line, move.lan);
  let lowest = balance(line, color);
  for (const uci of reply.slice(0, 4)) {
    if (!tryUci(line, uci)) break;
    lowest = Math.min(lowest, balance(line, color));
  }
  return lowest <= start - 2 && balance(line, color) <= start - 2;
}

/** `color`'s pieces (no pawns, no king) that the other side, to move, can take with a cheaper
 * piece or for nothing: the square and the piece's value. */
function hanging(board: Chess, color: Color): Map<string, number> {
  const out = new Map<string, number>();
  for (const m of board.moves({ verbose: true })) {
    if (!m.captured) continue;
    const piece = board.get(m.to);
    const value = piece && piece.color === color ? VALUES[piece.type] : undefined;
    if (value === undefined) continue;
    const taker = VALUES[m.piece] ?? 100;
    if (value > 1 && (taker < value || !board.isAttacked(m.to, color))) out.set(m.to, value);
  }
  return out;
}

/** What the move leaves to be taken, less what it took: the most valuable piece that hangs after
 * it and did not before (the moved piece counts as new). */
function leftToTake(board: Chess, move: Move): number {
  const color = board.turn();
  let was = new Map<string, number>();
  if (!board.inCheck()) {
    // The same position with the opponent to move (a null move).
    const f = board.fen().split(" ");
    f[1] = color === "w" ? "b" : "w";
    f[3] = "-";
    was = hanging(new Chess(f.join(" ")), color);
  }
  const after = new Chess(board.fen());
  play(after, move.lan);
  let worst = 0;
  for (const [sq, v] of hanging(after, color)) if (sq === move.to || !was.has(sq)) worst = Math.max(worst, v);
  const taken = move.isEnPassant() ? 1 : (VALUES[board.get(move.to)?.type ?? "k"] ?? 0);
  return worst - taken;
}

function band(loss: number): GradeClass {
  if (loss <= 2) return "excellent";
  if (loss <= 5) return "good";
  if (loss < 10) return "inaccuracy";
  return loss < 20 ? "mistake" : "blunder";
}

const worse = (a: GradeClass, b: GradeClass) => ((SEVERITY[a] ?? 0) >= (SEVERITY[b] ?? 0) ? a : b);

/** The mate advice on the mover's side: a mate lost, or a mate against created from a score.
 * `mated`: the move gave mate (the mate kept). */
function mateClass(before: Score, after: Score, mated: boolean, moverWhite: boolean): GradeClass | undefined {
  const sign = moverWhite ? 1 : -1;
  if ("mate" in before && before.mate * sign > 0) {
    if (mated || ("mate" in after && after.mate * sign > 0)) return undefined;
    const cp = "cp" in after ? after.cp * sign : 0;
    return cp > 999 ? "inaccuracy" : cp > 700 ? "mistake" : "blunder";
  }
  if ("cp" in before && "mate" in after && after.mate * sign < 0) {
    const cp = before.cp * sign;
    return cp < -999 ? "inaccuracy" : cp < -700 ? "mistake" : "blunder";
  }
  return undefined;
}

/** Every move whose positions before and after are both known, in order. `drawn`: the game ended
 * in a draw, so a draw by claim at its last position counts. `book`: the openings table. `known`:
 * moves of the same start and positions graded before, kept as they are (a live game grades only
 * its new moves; the last move graded is to be left out, as a draw claim can change it). `elos`:
 * White's and Black's ratings, for each move's accuracy. */
export function grade(
  startFen: string,
  moves: readonly string[],
  positions: readonly (readonly Line[])[],
  params: Params,
  {
    drawn = false,
    book,
    known = [],
    elos = [null, null],
  }: { drawn?: boolean; book?: OpeningTable; known?: readonly GradedPly[]; elos?: [Elo, Elo] } = {},
): GradedPly[] {
  let board = new Chess(startFen);
  const seen: Seen = new Map([[positionKey(board.fen()), 1]]);
  const plies: GradedPly[] = [];
  let inBook = true;
  let prev: Move | undefined;
  let prevCapture = false;
  for (let i = 0; i < Math.min(moves.length, positions.length - 1); i++) {
    const kept = known[i];
    if (kept?.uci === moves[i] && kept.ply === i + 1) {
      const move = play(board, moves[i]);
      seen.set(positionKey(board.fen()), count(seen, board.fen()) + 1);
      plies.push(kept);
      inBook = inBook && kept.class === "book";
      prev = move;
      prevCapture = Boolean(move.captured);
      continue;
    }
    const moverWhite = board.turn() === "w";
    const legal = board.moves({ verbose: true });
    const move = legal.find((m) => m.lan === moves[i]);
    if (!move) throw new Error(`move ${i + 1} (${moves[i]}) is not legal`);
    const beforeLines = positions[i];
    const capture = Boolean(move.captured);
    const recapture = prev !== undefined && prevCapture && move.to === prev.to;
    const after = new Chess(board.fen());
    play(after, move.lan);
    const beforeScore = positionScore(beforeLines, board, seen);
    seen.set(positionKey(after.fen()), count(seen, after.fen()) + 1);
    const afterScore = positionScore(positions[i + 1], after, seen, drawn && i + 1 === moves.length);

    const mover = (score: Score) => (moverWhite ? winPct(scoreCp(score)) : 100 - winPct(scoreCp(score)));
    const wpBefore = mover(beforeScore);
    const wpAfter = mover(afterScore);
    const wpSecond = beforeLines.length > 1 ? mover(beforeLines[1].score) : null;
    const loss = Math.max(0, wpBefore - wpAfter);
    const top = beforeLines[0]?.pv[0] ?? moves[i];

    let cls: GradeClass;
    if (legal.length === 1) cls = "forced";
    else if (inBook && book && Object.hasOwn(book, positionKey(after.fen())) && loss < 10) cls = "book";
    else if (top === move.lan || loss <= 0) cls = "best";
    else {
      cls = band(loss);
      const mate = mateClass(beforeScore, afterScore, after.isCheckmate(), moverWhite);
      if (mate) cls = worse(cls, mate);
      const last = plies[plies.length - 1];
      if (
        loss >= 10 &&
        last &&
        (last.class === "mistake" || last.class === "blunder" || last.class === "miss") &&
        !(cls === "blunder" && wpAfter < 50)
      )
        cls = "miss";
    }
    if ((cls === "best" || cls === "excellent") && wpSecond !== null) {
      const reply = positions[i + 1][0]?.pv ?? [];
      // A piece left to be taken counts only for the engine's own move, a plain one (no king,
      // castling or promotion), in a game still to be decided.
      const left =
        cls === "best" &&
        wpBefore < 80 &&
        wpAfter >= 55 &&
        !move.promotion &&
        move.piece !== "k" &&
        leftToTake(board, move) >= 2;
      if (wpAfter >= 50 && wpSecond < 90 && (left || sacrifice(board, move, reply))) cls = "brilliant";
      else if (wpBefore - wpSecond >= 10 && wpSecond <= 50 && wpAfter >= 30 && !recapture) cls = "great";
    }
    inBook = inBook && cls === "book";

    const best = legal.find((m) => m.lan === top);
    plies.push({
      ply: i + 1,
      color: moverWhite ? "w" : "b",
      san: move.san,
      uci: move.lan,
      class: cls,
      phase: phase(board),
      eval_before: beforeScore,
      eval_after: afterScore,
      wp_before: round2(wpBefore),
      wp_after: round2(wpAfter),
      accuracy: round2(moveAccuracy(wpBefore, wpAfter, params, elos[moverWhite ? 0 : 1])),
      best: { uci: top, san: best ? best.san : move.san, score: beforeScore },
    });
    prev = move;
    prevCapture = capture;
    board = after;
  }
  return plies;
}

/** Both sides' accuracy, game rating, moves of each class and phases, and the key moments.
 * `drawnAt`: the game's last position, when the game ended in a draw (see `grade`). `elos`:
 * White's and Black's ratings. */
export function summarize(
  startFen: string,
  plies: readonly GradedPly[],
  positions: readonly (readonly Line[])[],
  params: Params,
  rating: RatingParams | null,
  { drawnAt, elos = [null, null] }: { drawnAt?: number; elos?: [Elo, Elo] } = {},
): Summary {
  const board = new Chess(startFen);
  const seen: Seen = new Map([[positionKey(board.fen()), 1]]);
  const wps: number[] = [];
  for (let i = 0; i <= plies.length; i++) {
    wps.push(winPct(scoreCp(positionScore(positions[i] ?? [], board, seen, i === drawnAt))));
    if (i < plies.length) {
      play(board, plies[i].uci);
      seen.set(positionKey(board.fen()), count(seen, board.fen()) + 1);
    }
  }
  const [whiteAcc, blackAcc] = sideAccuracies(wps, new Chess(startFen).turn() === "w", params, elos);
  const side = (color: Color, acc: number | null, other: number | null, otherElo: number | null): Side => {
    const own = plies.filter((p) => p.color === color);
    const counts = Object.fromEntries(CLASSES.map((c) => [c, own.filter((p) => p.class === c).length])) as Record<
      GradeClass,
      number
    >;
    const phases = Object.fromEntries(
      PHASES.map((name) => {
        const accs = own.filter((p) => p.phase === name).map((p) => p.accuracy);
        return [name, accs.length ? pyRound(accs.reduce((a, b) => a + b, 0) / accs.length, 1) : null];
      }),
    ) as Record<Phase, number | null>;
    return { accuracy: acc, game_rating: gameRating(acc, other, otherElo, rating), counts, phases };
  };
  return {
    white: side("w", whiteAcc, blackAcc, elos[1]),
    black: side("b", blackAcc, whiteAcc, elos[0]),
    key_moments: plies.filter((p) => KEY.has(p.class)).map((p) => p.ply),
  };
}
