import { describe, expect, it } from "vitest";
import {
  sanToUci,
  START_FEN,
  canMate,
  drawReason,
  fenAt,
  inCheck,
  isPromotion,
  kingSquare,
  load,
  moveNumberLabel,
  newGame,
  legalTargets,
  normalizeStart,
  numberedMoves,
  outcome,
  placement,
  play,
  pvToSan,
  toPgn,
  ucisUpTo,
  type Game,
} from "./game";
import { barScore, formatScore, whiteWinPercent } from "./score";
import { sideStanding } from "../ui/EvalBar";
import operaGame from "../../../../contracts/fixtures/pgn/opera-game.pgn?raw";
import rulesTour from "../../../../contracts/fixtures/pgn/rules-tour.pgn?raw";

const fixtures: Record<string, string> = { "opera-game.pgn": operaGame, "rules-tour.pgn": rulesTour };
const fixture = (name: string) => fixtures[name];

function playAll(game: Game, ucis: string[]): Game {
  return ucis.reduce<Game>((g, u) => {
    const next = play(g, g.plies.length, u.slice(0, 2), u.slice(2, 4), u[4]);
    if (!next) throw new Error(`illegal ${u}`);
    return next;
  }, game);
}

describe("the shared PGN fixtures", () => {
  it.each([
    ["opera-game.pgn", "1n1Rkb1r/p4ppp/4q3/4p1B1/4P3/8/PPP2PPP/2K5 b k - 1 17"],
    ["rules-tour.pgn", "r1br2k1/5pp1/p1nb1n1p/4p3/2p5/2NPBN2/PPPQ1PPP/2KR3R b - - 1 12"],
  ])("%s ends where its README says, and survives a PGN round trip", (file, finalFen) => {
    const loaded = load(fixture(file));
    if (!loaded.ok) throw new Error(loaded.error);
    const g = loaded.game;
    expect(fenAt(g, g.plies.length)).toBe(finalFen);
    const again = load(toPgn(g));
    if (!again.ok) throw new Error(again.error);
    expect(again.game.plies.map((p) => p.san)).toEqual(g.plies.map((p) => p.san));
    expect(again.game.headers.White).toBe(g.headers.White);
  });
});

describe("play", () => {
  it("speaks UCI and SAN for every special move", () => {
    const castle = playAll(newGame("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1"), ["e1g1", "e8c8"]);
    expect(castle.plies.map((p) => [p.san, p.uci])).toEqual([
      ["O-O", "e1g1"],
      ["O-O-O", "e8c8"],
    ]);
    const ep = playAll(newGame("4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1"), ["e5d6"]);
    expect(ep.plies[0].san).toBe("exd6");
    const promo = playAll(newGame("4k3/1P6/8/8/8/8/8/4K3 w - - 0 1"), ["b7b8n"]);
    expect(promo.plies[0]).toMatchObject({ san: "b8=N", uci: "b7b8n" });
  });

  it("refuses an illegal move and leaves the game as it was", () => {
    const g = newGame();
    expect(play(g, 0, "e2", "e5")).toBeUndefined();
    expect(g.plies).toHaveLength(0);
  });

  it("replaces what came after the cursor, like crossing out on a score sheet", () => {
    const g = playAll(newGame(), ["e2e4", "e7e5", "g1f3"]);
    const changed = play(g, 1, "c7", "c5");
    expect(changed?.plies.map((p) => p.san)).toEqual(["e4", "c5"]);
    expect(ucisUpTo(g, 2)).toEqual(["e2e4", "e7e5"]);
  });

  it("knows a promotion when it sees one", () => {
    expect(isPromotion("4k3/1P6/8/8/8/8/8/4K3 w - - 0 1", "b7", "b8")).toBe(true);
    expect(isPromotion(START_FEN, "e2", "e4")).toBe(false);
  });
});

describe("load", () => {
  it("reads a FEN, refuses nonsense, and reads a PGN that starts from a FEN", () => {
    const fen = load("4k3/8/8/8/8/8/8/R3K3 w - - 0 1");
    expect(fen.ok && fen.game.startFen).toBe("4k3/8/8/8/8/8/8/R3K3 w - - 0 1");
    expect(load("").ok).toBe(false);
    expect(load("hello there").ok).toBe(false);
    expect(load("4k3/8/8/8/8/8/8/R3K3 w - - 0").ok).toBe(false);
    const setUp = load('[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/8/R3K3 w - - 0 1"]\n\n1. Ra8+ *');
    if (!setUp.ok) throw new Error(setUp.error);
    expect(setUp.game.startFen).toBe("4k3/8/8/8/8/8/8/R3K3 w - - 0 1");
    expect(setUp.game.plies[0].san).toBe("Ra8+");
    expect(toPgn(setUp.game)).toContain('[FEN "4k3/8/8/8/8/8/8/R3K3 w - - 0 1"]');
  });
});

describe("engine lines", () => {
  it("turns UCI into SAN, castling included, and stops at the first illegal move", () => {
    const fen = "r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4";
    expect(pvToSan(fen, ["e1g1", "g8f6", "d2d3"])).toEqual(["O-O", "Nf6", "d3"]);
    expect(pvToSan(fen, ["e1g1", "e1g1"])).toEqual(["O-O"]);
  });

  it("numbers a line from White or from Black", () => {
    expect(numberedMoves("8 w - - 0 20", ["Nxe4", "Rxe4", "Bxe4"]).map((m) => m.number)).toEqual([
      "20.",
      undefined,
      "21.",
    ]);
    expect(moveNumberLabel(START_FEN)).toBe("1.");
    expect(moveNumberLabel("8 b - - 0 19")).toBe("19…");
  });

  it("finds check and the king in check", () => {
    const mated = "rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3";
    expect(inCheck(mated)).toBe(true);
    expect(kingSquare(mated, "w")).toBe("e1");
    expect(inCheck(START_FEN)).toBe(false);
  });
});

describe("scores", () => {
  it("print as the design says, with a true minus sign", () => {
    expect(formatScore({ cp: 124 })).toBe("+1.24");
    expect(formatScore({ cp: -80 })).toBe("−0.80");
    expect(formatScore({ cp: 0 })).toBe("0.00");
    expect(formatScore({ mate: 5 })).toBe("#5");
    expect(formatScore({ mate: -3 })).toBe("#−3");
  });

  it("print short on the eval bar, three characters at most", () => {
    expect(barScore({ cp: 69 })).toBe("0.7");
    expect(barScore({ cp: -125 })).toBe("1.3");
    expect(barScore({ cp: 994 })).toBe("9.9");
    expect(barScore({ cp: 996 })).toBe("10");
    expect(barScore({ cp: -2450 })).toBe("25");
    expect(barScore({ mate: -3 })).toBe("M3");
  });

  it("fill the bar from White's chances", () => {
    expect(whiteWinPercent({ cp: 0 })).toBe(50);
    expect(whiteWinPercent({ cp: 300 })).toBeGreaterThan(75);
    expect(whiteWinPercent({ cp: -300 })).toBeLessThan(25);
    expect(whiteWinPercent({ cp: 5000 })).toBe(whiteWinPercent({ cp: 1000 }));
    expect(whiteWinPercent({ mate: 2 })).toBe(100);
    expect(whiteWinPercent({ mate: -2 })).toBe(0);
  });
});

// From the reviews of 2026-11-26: what a pasted position must become before the board uses it.
describe("pasted positions", () => {
  it("drop castling rights with no rook, so the board never offers a castle the server refuses", () => {
    const loaded = load("4k3/8/8/8/8/8/8/4K3 w K - 0 1");
    if (!loaded.ok) throw new Error(loaded.error);
    expect(loaded.game.startFen).toBe("4k3/8/8/8/8/8/8/4K3 w - - 0 1");
    expect(play(loaded.game, 0, "e1", "g1")).toBeUndefined();
  });

  it("refuse a position whose side not to move is in check", () => {
    expect(load("4k3/8/8/8/8/8/4R3/4K3 w - - 0 1")).toMatchObject({ ok: false });
    expect(normalizeStart("4k3/8/8/8/8/8/4R3/4K3 b - - 0 1").ok).toBe(true);
  });

  it("fold any spacing into single spaces", () => {
    const loaded = load("4k3/8/8/8/8/8/4P3/4K3  b   - - 0 30");
    if (!loaded.ok) throw new Error(loaded.error);
    expect(loaded.game.startFen).toBe("4k3/8/8/8/8/8/4P3/4K3 b - - 0 30");
    expect(moveNumberLabel(loaded.game.startFen)).toBe("30…");
  });

  it("start a PGN from its FEN tag even without SetUp", () => {
    const loaded = load('[FEN "4k3/8/8/8/8/8/8/R3K3 w - - 0 1"]\n\n1. Ra8+ *');
    if (!loaded.ok) throw new Error(loaded.error);
    expect(loaded.game.startFen).toBe("4k3/8/8/8/8/8/8/R3K3 w - - 0 1");
    expect(loaded.game.plies[0].san).toBe("Ra8+");
  });
});

describe("PGN out", () => {
  it("prints the board's result, not a stale header, and keeps comments", () => {
    const loaded = load('[Result "1-0"]\n\n1. e4 {best by test} e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0');
    if (!loaded.ok) throw new Error(loaded.error);
    expect(toPgn(loaded.game)).toMatch(/1-0$/);
    expect(toPgn(loaded.game)).toContain("{best by test}");
    const crossed = play(loaded.game, 2, "g1", "f3");
    if (!crossed) throw new Error("illegal");
    expect(toPgn(crossed)).toMatch(/\*$/);
    const mated = playAll(newGame(), ["f2f3", "e7e5", "g2g4", "d8h4"]);
    expect(toPgn(mated)).toMatch(/0-1$/);
  });
});

describe("outcome", () => {
  it("comes from chess.js, not from the engine", () => {
    expect(outcome("7k/6Q1/6K1/8/8/8/8/8 b - - 0 1")).toBe("checkmate");
    expect(outcome("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1")).toBe("stalemate");
    expect(outcome(START_FEN)).toBeUndefined();
  });
});

describe("board help", () => {
  it("lists where a piece can go, captures marked, nothing for the side not to move", () => {
    const fen = "4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1";
    expect(legalTargets(fen, "e4")).toEqual(
      expect.arrayContaining([
        { square: "e5", capture: false },
        { square: "d5", capture: true },
      ]),
    );
    expect(legalTargets(fen, "d5")).toEqual([]);
    expect(legalTargets("4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2", "e5")).toEqual(
      expect.arrayContaining([{ square: "d6", capture: true }]),
    );
  });

  it("splits a line into numbered moves", () => {
    expect(numberedMoves("8 b - - 0 19", ["Nxe4", "Qd2", "Nf6"])).toEqual([
      { number: "19…", san: "Nxe4" },
      { number: "20.", san: "Qd2" },
      { number: undefined, san: "Nf6" },
    ]);
  });
});

describe("each side's standing", () => {
  it("is said in words, never as a second signed number", () => {
    expect(sideStanding({ cp: 376 }, "white")).toBe("better by 3.76");
    expect(sideStanding({ cp: 376 }, "black")).toBe("worse by 3.76");
    expect(sideStanding({ mate: 3 }, "white")).toBe("mates in 3");
    expect(sideStanding({ mate: 3 }, "black")).toBe("is mated in 3");
    expect(sideStanding({ mate: -2 }, "black")).toBe("mates in 2");
    expect(sideStanding({ cp: 0 }, "black")).toBe("level");
  });
});

describe("the pieces on the board", () => {
  it("reads every piece and its square from the position", () => {
    const pieces = placement("4k3/8/8/8/8/8/4P3/4K3 w - - 0 1");
    expect(pieces).toHaveLength(3);
    expect(pieces).toEqual(
      expect.arrayContaining([
        { square: "e8", piece: "bK" },
        { square: "e2", piece: "wP" },
        { square: "e1", piece: "wK" },
      ]),
    );
  });

  it("thirty-two at the start", () => {
    expect(placement(START_FEN)).toHaveLength(32);
  });

  it("keeps every king a board being set up holds, as chess.js would not", () => {
    expect(placement("4k3/8/8/8/8/8/8/4K2K w - - 0 1")).toEqual([
      { square: "e8", piece: "bK" },
      { square: "e1", piece: "wK" },
      { square: "h1", piece: "wK" },
    ]);
  });
});

describe("draws the rules make on their own", () => {
  const after = (sans: string[], start = START_FEN) => {
    const r = load(`[SetUp "1"]\n[FEN "${start}"]\n\n${sans.join(" ")}`);
    if (!r.ok) throw new Error(r.error);
    return r.game;
  };

  it("threefold repetition, counted from the moves", () => {
    const shuffle = ["Nf3", "Nf6", "Ng1", "Ng8"];
    const twice = after([...shuffle, ...shuffle]);
    expect(drawReason(twice, twice.plies.length)).toBe("threefold");
    expect(drawReason(twice, 4)).toBeUndefined();
  });

  it("threefold, even when an en passant capture looks possible but is not legal", () => {
    // After e4 the d4 pawn could take en passant, but it is pinned along the fourth rank, so the
    // position repeats as the same position.
    const g = after(
      ["e4", "Ka5", "Kd1", "Ka4", "Ke1", "Ka5", "Kd1", "Ka4", "Ke1"],
      "8/8/8/8/k2p3R/8/4P3/4K3 w - - 0 1",
    );
    expect(drawReason(g, 9)).toBe("threefold");
    expect(drawReason(g, 5)).toBeUndefined();
  });

  it("fifty moves without a capture or a pawn move", () => {
    const g = after(["Ra2"], "7k/8/8/8/8/8/8/R6K w - - 99 80");
    expect(drawReason(g, 1)).toBe("fifty-moves");
    expect(drawReason(g, 0)).toBeUndefined();
  });

  it("insufficient material: kings only, or a lone minor piece", () => {
    const g = after(["Kxb2"], "7K/8/8/8/8/8/1Q6/2k5 b - - 0 1");
    expect(drawReason(g, 1)).toBe("insufficient");
    expect(drawReason(newGame("8/8/8/8/8/8/1N6/K6k w - - 0 1"), 0)).toBe("insufficient");
    expect(drawReason(newGame("8/8/8/8/8/8/1R6/K6k w - - 0 1"), 0)).toBeUndefined();
  });

  it("checkmate is not a draw, even on the hundredth half-move", () => {
    const g = after(["Ra8#"], "6k1/5ppp/8/8/8/8/8/R5K1 w - - 99 80");
    expect(drawReason(g, 1)).toBeUndefined();
  });
});

describe("who can still mate, for a flag that falls (chessops's rule)", () => {
  it("a king alone, or king and one minor against a bare king, cannot", () => {
    expect(canMate("8/8/8/8/8/8/8/K6k w - - 0 1", "w")).toBe(false);
    expect(canMate("8/8/8/8/8/8/1N6/K6k w - - 0 1", "w")).toBe(false);
    expect(canMate("8/8/8/8/8/8/1B6/K6k w - - 0 1", "w")).toBe(false);
  });

  it("a pawn, a rook, or a knight against pieces that can block, can", () => {
    expect(canMate("8/8/8/8/8/8/1P6/K6k w - - 0 1", "w")).toBe(true);
    expect(canMate("8/8/8/8/8/8/1R6/K6k w - - 0 1", "w")).toBe(true);
    expect(canMate("8/8/8/8/8/6p1/1N6/K6k w - - 0 1", "w")).toBe(true);
  });
});

describe("the PGN of a game ended off the board", () => {
  it("carries the result it is given, not the board's", () => {
    const g = play(newGame(), 0, "e2", "e4");
    if (!g) throw new Error("e4 is legal");
    expect(toPgn(g, "0-1")).toContain('[Result "0-1"]');
    expect(toPgn(g)).toContain('[Result "*"]');
  });
});

/** The value, or a failed test saying the move was refused. */
function must<T>(value: T | undefined): T {
  if (value === undefined) throw new Error("the move was refused");
  return value;
}

describe("the special moves (M1 acceptance)", () => {
  it("no castling out of, through or into check", () => {
    // A black rook on f8 covers f1, the square the king crosses.
    const through = "5r1k/8/8/8/8/8/8/R3K2R w KQ - 0 1";
    expect(play(newGame(through), 0, "e1", "g1")).toBeUndefined();
    expect(legalTargets(through, "e1").map((t) => t.square)).not.toContain("g1");
    // The other side is free.
    expect(play(newGame(through), 0, "e1", "c1")?.plies[0].san).toMatch(/^O-O-O/);
    // In check: no castling at all.
    const checked = "4r2k/8/8/8/8/8/8/R3K2R w KQ - 0 1";
    expect(play(newGame(checked), 0, "e1", "g1")).toBeUndefined();
    expect(play(newGame(checked), 0, "e1", "c1")).toBeUndefined();
  });

  it("en passant, only on the move right after the double step", () => {
    const start = "4k3/3p4/8/4P3/8/8/8/4K3 b - - 0 1";
    const doubled = play(newGame(start), 0, "d7", "d5");
    if (!doubled) throw new Error("d5 is legal");
    expect(legalTargets(fenAt(doubled, 1), "e5")).toContainEqual({ square: "d6", capture: true });
    const taken = play(doubled, 1, "e5", "d6");
    expect(taken?.plies[1].san).toBe("exd6");
    expect(placement(fenAt(must(taken), 2)).some((p) => p.square === "d5")).toBe(false);
    // One move later the right is gone.
    const waited = must(play(must(play(doubled, 1, "e1", "e2")), 2, "e8", "e7"));
    expect(play(waited, 3, "e5", "d6")).toBeUndefined();
  });

  it.each(["q", "r", "b", "n"])("a pawn promotes to %s", (piece) => {
    const g = play(newGame("8/4P3/8/8/8/8/k7/4K3 w - - 0 1"), 0, "e7", "e8", piece);
    expect(g?.plies[0].san.startsWith(`e8=${piece.toUpperCase()}`)).toBe(true);
    expect(placement(fenAt(must(g), 1))).toContainEqual({ square: "e8", piece: `w${piece.toUpperCase()}` });
  });
});

describe("sanToUci", () => {
  it("writes a book move as the engine speaks, castling and promotion included", () => {
    expect(sanToUci(START_FEN, "Nf3")).toBe("g1f3");
    expect(sanToUci("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1", "O-O-O")).toBe("e1c1");
    expect(sanToUci("8/P7/8/8/8/8/8/k6K w - - 0 1", "a8=N")).toBe("a7a8n");
    expect(sanToUci(START_FEN, "Nf6")).toBeUndefined();
  });
});
