import { describe, expect, it } from "vitest";
import { fenAt, isPromotion, legalTargets, load, outcome, play, pvToSan, toPgn, ucisUpTo, type Game } from "./game";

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
