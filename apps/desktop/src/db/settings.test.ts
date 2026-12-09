import { describe, expect, it } from "vitest";
import { DEFAULTS, GLIDE_MS, HIGHLIGHT_COLOURS, HIGHLIGHT_NAMES, fromRows, withMyName } from "./settings";

describe("saved settings", () => {
  it("fall back to the defaults on a new machine", () => {
    expect(fromRows({})).toEqual(DEFAULTS);
  });

  it("read the stored rows and ignore what this version does not know", () => {
    const s = fromRows({
      board_theme: "wood",
      board_arrows: "off",
      edition: "night",
      board_coordinates: "maybe",
      board_theme_x: "neon",
    });
    expect(s.boardTheme).toBe("wood");
    expect(s.edition).toBe("night");
    expect(s.display).toEqual({ coordinates: true, lastMove: true, legalMoves: true, arrows: false });
    expect(fromRows({ board_theme: "neon" }).boardTheme).toBe("newspaper");
  });

  it("read the engine's depth, infinite included, and its load", () => {
    expect(fromRows({ engine_depth: "24", engine_load: "light" })).toMatchObject({
      engineDepth: 24,
      engineLoad: "light",
    });
    expect(fromRows({ engine_depth: "infinite" }).engineDepth).toBe("infinite");
    expect(fromRows({}).liveAccuracy).toBe(true);
    expect(fromRows({ live_accuracy: "off" }).liveAccuracy).toBe(false);
    expect(fromRows({ engine_depth: "17", engine_load: "turbo" })).toMatchObject({
      engineDepth: DEFAULTS.engineDepth,
      engineLoad: "full",
    });
  });
});

describe("piece speed", () => {
  it("is fast on a new machine, as on chess sites", () => {
    expect(DEFAULTS.pieceSpeed).toBe("fast");
    expect(GLIDE_MS.fast).toBeLessThan(GLIDE_MS.normal);
    expect(GLIDE_MS.normal).toBeLessThan(GLIDE_MS.slow);
    expect(GLIDE_MS.off).toBe(0);
  });

  it("reads a stored speed, and ignores one it does not know", () => {
    expect(fromRows({ piece_speed: "slow" }).pieceSpeed).toBe("slow");
    expect(fromRows({ piece_speed: "warp" }).pieceSpeed).toBe("fast");
  });
});

describe("highlight colours", () => {
  it("the theme's own colour for the picked piece and last move, red for marked squares, on a new machine", () => {
    expect(DEFAULTS.highlight).toBe("theme");
    expect(DEFAULTS.markColour).toBe("red");
  });

  it("read the stored colours, and ignore one this version does not know", () => {
    const s = fromRows({ board_highlight: "blue", board_mark_colour: "ink" });
    expect(s.highlight).toBe("blue");
    expect(s.markColour).toBe("ink");
    expect(fromRows({ board_highlight: "neon" }).highlight).toBe("theme");
  });

  it("arrows: printed ink by default, the stored colour and style read back, an unknown style ignored", () => {
    expect(fromRows({})).toMatchObject({ arrowColour: "ink", arrowStyle: "printed" });
    expect(fromRows({ board_arrow_colour: "green", board_arrow_style: "broad" })).toMatchObject({
      arrowColour: "green",
      arrowStyle: "broad",
    });
    expect(fromRows({ board_arrow_style: "wavy" }).arrowStyle).toBe("printed");
  });

  it("every colour has a name for Board & pieces", () => {
    for (const c of HIGHLIGHT_COLOURS) expect(HIGHLIGHT_NAMES[c]).toBeTruthy();
  });
});

describe("the player's own names", () => {
  it("are read from a stored list, and nothing else", () => {
    expect(fromRows({ library_my_names: '["DrNykterstein","magnus"]' }).myNames).toEqual(["DrNykterstein", "magnus"]);
    expect(fromRows({ library_my_names: '{"a":1}' }).myNames).toEqual([]);
    expect(fromRows({ library_my_names: "not json" }).myNames).toEqual([]);
    expect(fromRows({ library_my_names: '["a",2,"b"]' }).myNames).toEqual(["a", "b"]);
  });

  it("put the newest first, once whatever its case, and keep four", () => {
    expect(withMyName(["a", "B"], "b", true)).toEqual(["b", "a"]);
    expect(withMyName(["a", "b", "c", "d"], "e", true)).toEqual(["e", "a", "b", "c"]);
    expect(withMyName(["a", "B"], "b", false)).toEqual(["a"]);
  });
});
