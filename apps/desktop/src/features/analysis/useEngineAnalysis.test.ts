import { describe, expect, it } from "vitest";
import { serverRequest } from "./useEngineAnalysis";

describe("serverRequest", () => {
  it("sends a standard game's start and moves, as before", () => {
    expect(serverRequest("startfen", ["e2e4", "e7e5"], 18, false)).toEqual({
      fen: "startfen",
      moves: ["e2e4", "e7e5"],
      depth: 18,
      multipv: 3,
    });
  });

  it("marks a Chess960 position, with its moves since the last castling", () => {
    expect(serverRequest("bnrkqbrn/pppppppp/8/8/8/8/PPPPPPPP/BNRKQBRN w KQkq - 0 1", ["b1c3"], 18, true)).toEqual({
      fen: "bnrkqbrn/pppppppp/8/8/8/8/PPPPPPPP/BNRKQBRN w KQkq - 0 1",
      moves: ["b1c3"],
      chess960: true,
      depth: 18,
      multipv: 3,
    });
  });
});
