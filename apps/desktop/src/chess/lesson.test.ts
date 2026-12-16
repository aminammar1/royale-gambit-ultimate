import { describe, expect, it } from "vitest";
import { newGame } from "./game";
import { judgeLesson, lineOf } from "./lesson";

// Back-rank mate in one: Re8# is the line; Rd8 is not.
const FEN = "6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1";

describe("judgeLesson", () => {
  it("solves on the line's move and on a move the engine check accepted, and only on the last ply", () => {
    const line = lineOf(FEN, ["Re8#"]);
    expect(judgeLesson(line, newGame(FEN), "e1e8", []).verdict).toBe("solved");
    expect(judgeLesson(line, newGame(FEN), "e1e7", []).verdict).toBe("wrong");
    expect(judgeLesson(line, newGame(FEN), "e1e7", ["e1e7"]).verdict).toBe("solved");
  });

  it("keeps an illegal move off the board", () => {
    const line = lineOf(FEN, ["Re8#"]);
    const game = newGame(FEN);
    expect(judgeLesson(line, game, "e1e9", ["e1e9"]).game).toBe(game);
  });

  it("refuses a line with an illegal move", () => {
    expect(() => lineOf(FEN, ["Re9"])).toThrow();
  });
});
