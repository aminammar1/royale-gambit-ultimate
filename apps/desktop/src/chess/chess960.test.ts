import { describe, expect, it } from "vitest";
import {
  drawReason,
  fenAt,
  inCheck,
  isPromotion,
  kingSquare,
  legalTargets,
  load,
  outcome,
  placement,
  play,
  pvToSan,
  searchFrom,
  toPgn,
  ucisUpTo,
  type Game,
} from "./game";

const START_960 = "bnrkqbrn/pppppppp/8/8/8/8/PPPPPPPP/BNRKQBRN w KQkq - 0 1";

// A Lichess Chess960 game: both sides castle short (king d1 to g1, rook g1 to f1).
const LICHESS_960 = `[Event "Rated blitz game"]
[Site "https://lichess.org/AbCd1234"]
[White "Alice"]
[Black "Bob"]
[Result "*"]
[Variant "Chess960"]
[FEN "${START_960}"]
[SetUp "1"]

1. e4 e5 2. Bc4 Bc5 3. Qe2 Qe7 4. O-O O-O *
`;

function loaded(text: string): Game {
  const r = load(text);
  if (!r.ok) throw new Error(r.error);
  return r.game;
}

describe("Chess960 games", () => {
  it("load as Chess960, castling king onto rook", () => {
    const g = loaded(LICHESS_960);
    expect(g.variant).toBe("chess960");
    expect(g.plies.map((p) => p.san)).toEqual(["e4", "e5", "Bc4", "Bc5", "Qe2", "Qe7", "O-O", "O-O"]);
    expect(g.plies[6]?.uci).toBe("d1g1");
    // King on g1, rook on f1.
    expect(fenAt(g, 7).split(" ")[0].split("/")[7]).toBe("BNR2RKN");
    expect(ucisUpTo(g, 8).slice(6)).toEqual(["d1g1", "d8g8"]);
  });

  it("castle on the board by moving the king onto its rook, next to it too", () => {
    const g: Game = { ...loaded('[Variant "Chess960"]\n[FEN "1k5r/8/8/8/8/8/8/RK5R w AH - 0 1"]\n\n*'), plies: [] };
    expect(legalTargets(fenAt(g, 0), "b1", "chess960").map((t) => t.square)).toEqual(
      expect.arrayContaining(["a1", "h1", "c1"]),
    );
    const next = play(g, 0, "b1", "a1");
    expect(next?.plies[0]?.san).toBe("O-O-O");
    expect(next?.plies[0]?.uci).toBe("b1a1");
    expect(next && fenAt(next, 1).split(" ")[0]).toBe("1k5r/8/8/8/8/8/8/2KR3R");
  });

  it("reads engine lines with castling as king onto rook", () => {
    const g = loaded(LICHESS_960);
    expect(pvToSan(fenAt(g, 6), ["d1g1", "d8g8"], "chess960")).toEqual(["O-O", "O-O"]);
  });

  it("are not over while castling is the only move", () => {
    expect(outcome("4kr2/8/8/8/8/7p/7P/6KR w H - 0 1", "chess960")).toBeUndefined();
    expect(outcome("4k3/4Q3/4K3/8/8/8/8/8 b - - 0 1", "chess960")).toBe("checkmate");
  });

  it("know promotions", () => {
    expect(isPromotion("1k6/6P1/8/8/8/8/8/1K6 w - - 0 1", "g7", "g8", "chess960")).toBe(true);
  });

  it("write and read back as PGN", () => {
    const g = loaded(LICHESS_960);
    const pgn = toPgn(g);
    expect(pgn).toContain('[Variant "Chess960"]');
    expect(pgn).toContain(`[FEN "${START_960}"]`);
    const again = loaded(pgn);
    expect(again.plies.map((p) => p.uci)).toEqual(g.plies.map((p) => p.uci));
  });

  it("refuse moves that do not fit", () => {
    expect(load(LICHESS_960.replace("2. Bc4", "2. Bh3")).ok).toBe(false);
  });
});

describe("standard games are as before", () => {
  it("load as standard and castle e1g1", () => {
    const g = loaded("1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. O-O *");
    expect(g.variant ?? "standard").toBe("standard");
    expect(g.plies[6]?.uci).toBe("e1g1");
    expect(legalTargets(fenAt(g, 6), "e1").map((t) => t.square)).toContain("g1");
  });
});

describe("searchFrom", () => {
  it("sends a standard game's start and every move, as before", () => {
    const g = loaded("1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. O-O *");
    expect(searchFrom(g, 7)).toEqual({ fen: g.startFen, moves: ucisUpTo(g, 7) });
  });

  it("sends a Chess960 game's moves since its last castling, for repetitions", () => {
    const g = loaded(LICHESS_960);
    // No castling yet: the start and the moves so far.
    expect(searchFrom(g, 6)).toEqual({ fen: g.startFen, moves: ucisUpTo(g, 6) });
    // Just castled: the position after it, no moves.
    expect(searchFrom(g, 7)).toEqual({ fen: fenAt(g, 7), moves: [] });
    expect(searchFrom(g, 8)).toEqual({ fen: fenAt(g, 8), moves: [] });
    // Moves after the last castling.
    const next = play(g, 8, "h2", "h3");
    expect(next && searchFrom(next, 9)).toEqual({ fen: fenAt(g, 8), moves: ["h2h3"] });
  });
});

describe("a Chess960 FEN pasted on its own", () => {
  it("is read as Chess960: a shuffled start, or file letters for castling", () => {
    const shuffled = load(START_960);
    expect(shuffled.ok && shuffled.game.variant).toBe("chess960");
    const letters = load("bnrkqbrn/pppppppp/8/8/8/8/PPPPPPPP/BNRKQBRN w GCgc - 0 1");
    expect(letters.ok && letters.game.variant).toBe("chess960");
    expect(letters.ok && letters.game.startFen).toBe(START_960);
  });

  it("leaves standard FENs to standard chess", () => {
    const start = load("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
    expect(start.ok && (start.game.variant ?? "standard")).toBe("standard");
    const middle = load("r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3");
    expect(middle.ok && (middle.game.variant ?? "standard")).toBe("standard");
  });
});

describe("reading a Chess960 board whose castling is named by file", () => {
  // White may castle with the c1 rook only; a rook on a1 stands outside it, so the right is "C".
  const fen = "1k6/8/8/8/8/8/8/R1R1K3 w C - 0 1";
  it("finds the king, check and the pieces without chess.js refusing the FEN", () => {
    expect(inCheck(fen)).toBe(false);
    expect(kingSquare(fen, "w")).toBe("e1");
    expect(placement(fen)).toHaveLength(4);
  });
});

describe("Chess960 endings", () => {
  const g960 = (startFen: string): Game => ({ startFen, plies: [], headers: {}, comments: {}, variant: "chess960" });
  const moves = (g: Game, ...ucis: string[]): Game =>
    ucis.reduce((acc, u) => {
      const next = play(acc, acc.plies.length, u.slice(0, 2), u.slice(2, 4), u[4]);
      if (!next) throw new Error(`illegal ${u}`);
      return next;
    }, g);

  it("a position seen three times is drawn, as in standard chess", () => {
    const g = moves(g960(START_960), "b1c3", "b8c6", "c3b1", "c6b8", "b1c3", "b8c6", "c3b1", "c6b8");
    expect(drawReason(g, 8)).toBe("threefold");
    expect(drawReason(g, 7)).toBeUndefined();
  });

  it("bare kings are drawn; fifty moves are drawn; mate is never a draw", () => {
    expect(drawReason(g960("k7/8/8/8/8/8/8/K7 w - - 0 1"), 0)).toBe("insufficient");
    expect(drawReason(g960("k7/8/8/8/8/8/8/KR6 w - - 100 80"), 0)).toBe("fifty-moves");
    expect(drawReason(g960("k7/1Q6/1K6/8/8/8/8/8 b - - 100 80"), 0)).toBeUndefined();
  });

  it("a game where both sides castled the 960 way is read without chess.js", () => {
    const g = loaded(LICHESS_960);
    expect(() => drawReason(g, 8)).not.toThrow();
    expect(drawReason(g, 8)).toBeUndefined();
  });

  it("a result decided off the board goes into the PGN", () => {
    const g = moves(g960(START_960), "e2e4");
    expect(toPgn(g, "0-1")).toContain('[Result "0-1"]');
    expect(toPgn(g, "0-1").trim().endsWith("0-1")).toBe(true);
  });
});
