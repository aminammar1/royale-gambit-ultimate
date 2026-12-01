import { describe, expect, it } from "vitest";
import { serverRequest } from "./useServerAnalysis";

describe("serverRequest", () => {
  it("sends a standard game's start and moves, as before", () => {
    expect(serverRequest("startfen", ["e2e4", "e7e5"], 18, false)).toEqual({
      fen: "startfen",
      moves: ["e2e4", "e7e5"],
      depth: 18,
      multipv: 3,
    });
  });

  it("sends a Chess960 position as one FEN, without moves", () => {
    const req = serverRequest("bnrkqbrn/pppppppp/8/8/8/8/PPPPPPPP/BNRKQBRN w KQkq - 0 1", [], 18, true);
    expect(req).toEqual({
      fen: "bnrkqbrn/pppppppp/8/8/8/8/PPPPPPPP/BNRKQBRN w KQkq - 0 1",
      chess960: true,
      depth: 18,
      multipv: 3,
    });
    expect("moves" in req).toBe(false);
  });
});
