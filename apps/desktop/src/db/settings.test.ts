import { describe, expect, it } from "vitest";
import {
  ARROW_STYLES,
  BOARD_THEMES,
  DEFAULTS,
  ENGINE_DEPTHS,
  ENGINE_LOADS,
  GLIDE_MS,
  HIGHLIGHT_COLOURS,
  HIGHLIGHT_NAMES,
  PAGE_SIZES,
  PIECE_SETS,
  PIECE_SPEEDS,
  fromRows,
  withMyName,
} from "./settings";
import { COACH_ACCESSORIES, COACH_PIECES, COACH_SPEAKS, COACH_TINTS } from "../features/coach/coach";

// The Rust core stores only the keys and values it knows; one missing there is never kept.
import rust from "../../src-tauri/src/db/settings.rs?raw";
import here from "./settings.ts?raw";

describe("the settings the Rust core accepts", () => {
  it("include every key this file saves", () => {
    const keys = [...here.matchAll(/save\("([a-z_]+)"/g), ...here.matchAll(/: "(board_[a-z_]+)",/g)].map((m) => m[1]);
    expect(keys.length).toBeGreaterThan(15);
    for (const key of keys) expect(rust, key).toMatch(new RegExp(`\\(\\s*"${key}",`));
  });

  it("include every value the app offers", () => {
    const values = [
      ...BOARD_THEMES,
      ...PIECE_SETS,
      ...ENGINE_DEPTHS.map(String),
      ...ENGINE_LOADS,
      ...PIECE_SPEEDS,
      ...ARROW_STYLES,
      ...HIGHLIGHT_COLOURS,
      ...PAGE_SIZES,
      ...COACH_PIECES,
      ...COACH_TINTS,
      ...COACH_ACCESSORIES,
      ...COACH_SPEAKS,
    ];
    for (const value of values) expect(rust, value).toContain(`"${value}"`);
  });
});

describe("saved settings", () => {
  it("fall back to the defaults on a new machine", () => {
    expect(fromRows({})).toEqual(DEFAULTS);
  });

  it("keep the coach, and ask again for a name this version would refuse", () => {
    const s = fromRows({
      coach_on: "off",
      coach_piece: "bishop",
      coach_name: "Ellie",
      coach_tint: "gold",
      coach_speaks: "mine",
    });
    expect(s).toMatchObject({
      coachOn: false,
      coachPiece: "bishop",
      coachName: "Ellie",
      coachTint: "gold",
      coachSpeaks: "mine",
    });
    expect(fromRows({ coach_name: " bad" }).coachName).toBeNull();
    expect(fromRows({ coach_piece: "dragon" }).coachPiece).toBe("rook");
  });

  it("keep the full screen choice for the next start", () => {
    expect(fromRows({ window_fullscreen: "on" }).fullscreen).toBe(true);
    expect(fromRows({ window_fullscreen: "off" }).fullscreen).toBe(false);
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
