import { describe, expect, it } from "vitest";
import { START_FEN, placement } from "./game";
import { boardFen, chess960Start, editorStart, oddsStart } from "./starts";

const backRank = (fen: string) => fen.split("/")[7].split(" ")[0];

describe("Chess960 starts, by their number", () => {
  it("No. 518 is the standard start, No. 0 is BBQNNRKR", () => {
    expect(backRank(chess960Start(518))).toBe("RNBQKBNR");
    expect(backRank(chess960Start(0))).toBe("BBQNNRKR");
    expect(backRank(chess960Start(959))).toBe("RKRNNQBB");
  });

  it("all 960 differ; bishops on opposite colours, the king between the rooks, Black mirrors White", () => {
    const seen = new Set<string>();
    for (let n = 0; n < 960; n++) {
      const fen = chess960Start(n);
      const rank = backRank(fen);
      seen.add(rank);
      const bishops = [...rank].flatMap((p, i) => (p === "B" ? [i % 2] : []));
      expect(bishops.sort()).toEqual([0, 1]);
      expect(rank.indexOf("R")).toBeLessThan(rank.indexOf("K"));
      expect(rank.lastIndexOf("R")).toBeGreaterThan(rank.indexOf("K"));
      expect(fen.split("/")[0]).toBe(rank.toLowerCase());
      expect(fen.split(" ")[1]).toBe("w");
    }
    expect(seen.size).toBe(960);
  });
});

describe("odds (handicap) starts", () => {
  it("knight odds: the queen's knight is gone", () => {
    expect(oddsStart("knight", "w")).toBe("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/R1BQKBNR w KQkq - 0 1");
    expect(oddsStart("knight", "b")).toBe("r1bqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
  });

  it("rook odds: the queen's rook is gone, and with it that castling", () => {
    expect(oddsStart("rook", "w")).toBe("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1");
  });

  it("queen odds", () => {
    expect(oddsStart("queen", "b")).toBe("rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
  });

  it("pawn and move: Black gives the f-pawn, White moves first", () => {
    expect(oddsStart("pawn-and-move", "b")).toBe("rnbqkbnr/ppppp1pp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
  });
});

describe("the board editor", () => {
  it("writes a board as FEN's first field", () => {
    expect(boardFen(placement(START_FEN))).toBe(START_FEN.split(" ")[0]);
    expect(
      boardFen([
        { square: "e1", piece: "wK" },
        { square: "e8", piece: "bK" },
      ]),
    ).toBe("4k3/8/8/8/8/8/8/4K3");
  });

  it("a legal position starts, with castling only where king and rook stand", () => {
    const r = editorStart(
      placement(START_FEN).filter((p) => p.square !== "h1"),
      "b",
    );
    expect(r).toEqual({ ok: true, fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBN1 b Qkq - 0 1" });
  });

  it("says why a position cannot start", () => {
    expect(editorStart([{ square: "e1", piece: "wK" }], "w").ok).toBe(false);
    // White to move, Black in check: no game gets there.
    expect(
      editorStart(
        [
          { square: "e1", piece: "wK" },
          { square: "e8", piece: "bK" },
          { square: "e4", piece: "wR" },
        ],
        "w",
      ).ok,
    ).toBe(false);
    // Already over: stalemate.
    const stalemate = editorStart(
      [
        { square: "h8", piece: "bK" },
        { square: "f7", piece: "wQ" },
        { square: "g6", piece: "wK" },
      ],
      "b",
    );
    expect(stalemate).toEqual({ ok: false, error: "The game would be over before it starts." });
    // Bare kings: drawn before a move.
    expect(editorStart("k7/8/8/8/8/8/8/K7", "w")).toEqual({
      ok: false,
      error: "The game would be over before it starts.",
    });
  });
});

describe("a board being set up", () => {
  it("can be drawn while no game could start from it (no king yet)", () => {
    expect(placement("8/8/8/8/8/8/8/3Q4 w - - 0 1")).toEqual([{ square: "d1", piece: "wQ" }]);
    expect(editorStart("8/8/8/8/8/8/8/3Q4", "w").ok).toBe(false);
    expect(editorStart("4k3/8/8/8/8/8/8/3QK3", "w")).toEqual({ ok: true, fen: "4k3/8/8/8/8/8/8/3QK3 w - - 0 1" });
  });
});
