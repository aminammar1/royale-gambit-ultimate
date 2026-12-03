import { describe, expect, it } from "vitest";
import { START_FEN } from "./game";
import { materialEdge } from "./material";

describe("the material edge", () => {
  it("is even at the start", () => {
    expect(materialEdge(START_FEN)).toEqual({ w: { taken: [], score: 0 }, b: { taken: [], score: 0 } });
  });

  it("a side a pawn up shows the pawn it took and +1", () => {
    const afterExd5 = "rnbqkbnr/ppp1pppp/8/3P4/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2";
    expect(materialEdge(afterExd5)).toEqual({ w: { taken: ["p"], score: 1 }, b: { taken: [], score: 0 } });
  });

  it("trades cancel; each side lists what it is up, strongest first; only the side ahead scores", () => {
    // White has a rook; Black a knight and a pawn: White is a point up.
    expect(materialEdge("4k3/p7/1n6/8/8/8/8/R3K3 w - - 0 1")).toEqual({
      w: { taken: ["r"], score: 1 },
      b: { taken: ["n", "p"], score: 0 },
    });
    expect(materialEdge("rnb1k3/8/8/8/8/8/8/4K3 w - - 0 1")).toEqual({
      w: { taken: [], score: 0 },
      b: { taken: ["r", "b", "n"], score: 11 },
    });
  });
});
