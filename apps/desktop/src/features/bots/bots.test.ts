import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";
import { load, newGame, type Game } from "../../chess/game";
import { bookMove, botRequest, oversight, scoreFor, takesDraw, thinkMs } from "./botMove";
import { ROSTER, botName, botOf, botRating, isBotId } from "./roster";

const gameOf = (sans: string): Game => {
  const r = load(sans);
  if (!r.ok) throw new Error(r.error);
  return r.game;
};

describe("the roster", () => {
  it("has the ten champions in title order", () => {
    expect(ROSTER.map((c) => c.id)).toEqual([
      "tal",
      "fischer",
      "karpov",
      "kasparov",
      "kramnik",
      "anand",
      "carlsen",
      "ding",
      "gukesh",
      "sindarov",
    ]);
    const titles = ROSTER.map((c) => c.title);
    expect([...titles].sort((a, b) => a - b)).toEqual(titles);
  });

  it("plays only legal openings, every line from the start", () => {
    for (const c of ROSTER)
      for (const line of [...c.book.white, ...c.book.black]) {
        const chess = new Chess();
        for (const san of line.split(" ")) expect(() => chess.move(san), `${c.id}: ${san} in ${line}`).not.toThrow();
      }
  });

  it("plays each bot at its rating: Stockfish's Elo limit from 1320, the lowest skill below", () => {
    for (const c of ROSTER)
      for (const era of [c.kid, c.peak]) {
        const s = era.strength;
        if (era.elo >= 1320) expect(s).toEqual({ elo: era.elo });
        else {
          expect(s).toMatchObject({ skill: 0 });
          expect("nodes" in s && s.nodes).toBeGreaterThan(0);
          expect("random" in s && s.random >= 0 && s.random < 1).toBe(true);
        }
        expect(era.elo).toBeLessThanOrEqual(3190);
      }
  });

  it("makes every kid weaker than his peak, and the weakest kid slip the most", () => {
    for (const c of ROSTER) expect(c.kid.elo).toBeLessThan(c.peak.elo);
    const carlsen = botOf("carlsen-kid").at.strength;
    const gukesh = botOf("gukesh-kid").at.strength;
    expect("random" in carlsen && "random" in gukesh && carlsen.random > gukesh.random).toBe(true);
  });

  it("names and reads bot ids", () => {
    expect(botName(botOf("fischer-kid"))).toBe("Bobby Fischer, 13");
    expect(botName(botOf("fischer-peak"))).toBe("Bobby Fischer");
    expect(botRating(botOf("tal-kid").at)).toBe("~1800");
    expect(isBotId("carlsen-peak")).toBe(true);
    expect(isBotId("botvinnik-peak")).toBe(false);
    expect(isBotId("carlsen-old")).toBe(false);
  });
});

describe("bookMove", () => {
  const fischer = botOf("fischer-peak");

  it("answers from his book while the game follows it", () => {
    const after = (sans: string, side: "w" | "b") => bookMove(fischer, gameOf(sans), side, () => 0);
    expect(after("1. e4 c5 2. Nf3 d6", "b")).toBeUndefined(); // White's turn: nothing for Black
    expect(after("1. e4 c5 2. Nf3 d6 3. d4", "b")).toBe("cxd4");
    expect(after("1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6", "w")).toBe("Bc4");
    expect(after("1. a4", "b")).toBeUndefined(); // out of his book: the engine plays
  });

  it("picks among his lines at the same move", () => {
    const first = new Set([0, 0.5, 0.99].map((r) => bookMove(fischer, newGame(), "w", () => r)));
    expect(first).toEqual(new Set(["e4"]));
    const kid = botOf("fischer-kid");
    const replies = new Set([0, 0.5, 0.99].map((r) => bookMove(kid, gameOf("1. d4"), "b", () => r)));
    expect(replies).toEqual(new Set(["Nf6"]));
  });

  it("stops when his book is spent: a kid knows fewer moves", () => {
    const kid = botOf("carlsen-kid"); // two moves of book
    expect(bookMove(kid, gameOf("1. e4 e5"), "w")).toBeDefined();
    expect(bookMove(kid, gameOf("1. e4 e5 2. Nf3 Nc6"), "w")).toBeUndefined();
  });

  it("has no book from another start", () => {
    expect(bookMove(fischer, newGame("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBN1 w Qkq - 0 1"), "w")).toBeUndefined();
  });
});

describe("how the engine plays him", () => {
  it("asks for his Elo for the time he thinks, or skill 0 and a node limit below 1320", () => {
    const game = gameOf("1. e4");
    expect(botRequest(botOf("fischer-kid"), game, 900)).toMatchObject({ elo: 1726, movetime: 900, multipv: 1 });
    const weak = botRequest(botOf("carlsen-kid"), game, 900);
    expect(weak).toMatchObject({ skill: 0, nodes: 400 });
    expect(weak).not.toHaveProperty("elo");
    expect(weak.moves).toEqual(["e2e4"]);
  });

  it("lets only a weak bot slip, into a legal move, as often as his share says", () => {
    const fen = gameOf("1. e4").plies[0].fen;
    const slip = oversight(botOf("carlsen-kid"), fen, () => 0);
    expect(slip && new Chess(fen).moves({ verbose: true }).some((m) => m.lan === slip)).toBe(true);
    expect(oversight(botOf("carlsen-kid"), fen, () => 0.5)).toBeUndefined();
    expect(oversight(botOf("gukesh-kid"), fen, () => 0)).toBeUndefined();
    expect(oversight(botOf("carlsen-peak"), fen, () => 0)).toBeUndefined();
  });

  it("thinks quickly on book moves, and on a fortieth of his clock otherwise", () => {
    expect(thinkMs(true, 60_000, () => 0)).toBe(500);
    expect(thinkMs(false, 600_000, () => 0)).toBe(3000);
    expect(thinkMs(false, 40_000, () => 0)).toBe(1000);
    expect(thinkMs(false, 2_000, () => 0)).toBe(400);
    expect(thinkMs(false, undefined, () => 0)).toBe(1200);
  });

  it("takes a draw only when level or worse for him", () => {
    expect(scoreFor("b", { cp: 50 })).toBe(-50);
    expect(takesDraw("w", { cp: 15 })).toBe(true);
    expect(takesDraw("w", { cp: 80 })).toBe(false);
    expect(takesDraw("b", { cp: 80 })).toBe(true);
    expect(takesDraw("b", { mate: -3 })).toBe(false); // Black mates: he plays on
    expect(takesDraw("w", { mate: -3 })).toBe(true);
  });
});
