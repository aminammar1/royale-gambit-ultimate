import { invoke } from "@tauri-apps/api/core";
import { create } from "zustand";
import type { EngineLoad } from "../engine/local";
import {
  COACH_ACCESSORIES,
  COACH_PIECES,
  COACH_SPEAKS,
  COACH_TINTS,
  coachNameProblem,
  type CoachAccessory,
  type CoachPiece,
  type CoachSpeaks,
  type CoachTint,
} from "../features/coach/coach";

/** Board themes: the presets of design/newsprint/board-customization.png (Newspaper first), then the extra palettes Amine asked for. */
export const BOARD_THEMES = [
  "newspaper",
  "newsprint",
  "tournament",
  "green",
  "ocean",
  "wood",
  "walnut",
  "champion",
  "freestyle",
  "arcade",
  "sakura",
  "contrast",
] as const;
export type BoardTheme = (typeof BOARD_THEMES)[number];

/** Piece sets: Classic (Amine's own pictures), react-chessboard's own (cburnett), then the other sets in src/assets/pieces. */
export const PIECE_SETS = [
  "classic",
  "cburnett",
  "chessnut",
  "fantasy",
  "spatial",
  "celtic",
  "rhosgfx",
  "staunton-wood",
  "staunton-basic",
] as const;
export type PieceSet = (typeof PIECE_SETS)[number];

/** How deep the engine searches on the Analysis page (half-moves), or until the position changes. */
export const ENGINE_DEPTHS = [12, 16, 20, 24, 28, "infinite"] as const;
export type EngineDepth = (typeof ENGINE_DEPTHS)[number];

/** How hard the local engine works (src/engine/local.ts). */
export const ENGINE_LOADS = ["full", "light"] as const;

/** How fast a piece glides from square to square (Board & pieces); fast by default, as on chess sites. */
export const PIECE_SPEEDS = ["fast", "normal", "slow", "off"] as const;
export type PieceSpeed = (typeof PIECE_SPEEDS)[number];
/**
 * Colours that fill a square, as on chess sites (Amine, 2026-11-27): the picked piece and the last
 * move take `highlight`, squares marked with the right button take `markColour`. Theme is the board
 * theme's own highlight (--board-highlight: teal on Arcade, yellow on Green…); Ink is the print look,
 * the theme's own mark. Values: --board-highlight and --board-hl-<colour> in tokens.css.
 */
export const HIGHLIGHT_COLOURS = ["theme", "yellow", "green", "blue", "orange", "red", "ink"] as const;
export type HighlightColour = (typeof HIGHLIGHT_COLOURS)[number];
export const HIGHLIGHT_NAMES: Record<HighlightColour, string> = {
  theme: "Theme",
  yellow: "Yellow",
  green: "Green",
  blue: "Blue",
  orange: "Orange",
  red: "Red",
  ink: "Ink",
};
/** What a colour paints: the theme's own highlight, a set colour, or the board's ink. */
export const colourValue = (c: HighlightColour) =>
  c === "theme" ? "var(--board-highlight)" : c === "ink" ? "var(--board-ink)" : `var(--board-hl-${c})`;
/**
 * How the player's own arrows (right button) are drawn: printed ink with a paper casing (the
 * newspaper's diagrams), round and see-through, broad and flat, a thin line, or dashed.
 */
export const ARROW_STYLES = ["printed", "lichess", "broad", "thin", "dashed"] as const;
export type ArrowStyle = (typeof ARROW_STYLES)[number];
export const ARROW_STYLE_NAMES: Record<ArrowStyle, string> = {
  printed: "Printed",
  lichess: "Round",
  broad: "Broad",
  thin: "Thin",
  dashed: "Dashed",
};
const highlightOf = (value: string | undefined, fallback: HighlightColour): HighlightColour =>
  HIGHLIGHT_COLOURS.find((c) => c === value) ?? fallback;

/** The glide of each speed, in milliseconds. */
export const GLIDE_MS: Record<PieceSpeed, number> = { fast: 200, normal: 260, slow: 360, off: 0 };

/** What the board shows besides the pieces (Board & pieces, "Display"). */
export type BoardDisplay = {
  coordinates: boolean;
  lastMove: boolean;
  legalMoves: boolean;
  arrows: boolean;
};

export type EditionSetting = "system" | "day" | "night";

/** How large pages print: fitted to the window's height ("auto") or a fixed share of the design size. */
export const PAGE_SIZES = ["auto", "85", "100", "115"] as const;
export type PageSize = (typeof PAGE_SIZES)[number];

/** A finished review as game lists show it (Home, Profile), by the game's key: `key:<game key>`
 * (its moves' SHA-256, api/review.ts) or `game:<Library id>` for an import. */
export type Reviewed = { id: string; white: number | null; black: number | null };
/** How many reviewed games are remembered, the newest kept. */
const REVIEWED = 500;

type SettingsState = {
  /** False until the local store answered; the defaults show meanwhile. */
  loaded: boolean;
  boardTheme: BoardTheme;
  pieces: PieceSet;
  display: BoardDisplay;
  edition: EditionSetting;
  engineDepth: EngineDepth;
  engineLoad: EngineLoad;
  /** The Analysis page grades the game's moves as they come (a second engine). */
  liveAccuracy: boolean;
  sounds: boolean;
  pieceSpeed: PieceSpeed;
  highlight: HighlightColour;
  markColour: HighlightColour;
  arrowColour: HighlightColour;
  arrowStyle: ArrowStyle;
  /** The player's own names in their games (Lichess and Chess.com usernames): the Library opens on them. */
  myNames: string[];
  reviewed: Record<string, Reviewed>;
  /** The nav is narrowed to its icons (the button at its top, or Ctrl+B). */
  navCollapsed: boolean;
  pageSize: PageSize;
  /** The app opens in full screen (Settings); F11 changes the window, not this choice. */
  fullscreen: boolean;
  /** The coach's mascot speaks on Game Review (Settings, and Hide on the mascot). */
  coachOn: boolean;
  coachPiece: CoachPiece;
  /** The name the player gave it; null until they picked one (Game Review then asks). */
  coachName: string | null;
  coachTint: CoachTint;
  coachAccessory: CoachAccessory;
  coachSpeaks: CoachSpeaks;
};

export const DEFAULTS: Omit<SettingsState, "loaded"> = {
  boardTheme: "newspaper",
  pieces: "classic",
  display: { coordinates: true, lastMove: true, legalMoves: true, arrows: true },
  edition: "system",
  engineDepth: 20,
  engineLoad: "full",
  liveAccuracy: true,
  sounds: true,
  pieceSpeed: "fast",
  highlight: "theme",
  markColour: "red",
  arrowColour: "ink",
  arrowStyle: "printed",
  myNames: [],
  reviewed: {},
  navCollapsed: false,
  pageSize: "auto",
  fullscreen: false,
  coachOn: true,
  coachPiece: "rook",
  coachName: null,
  coachTint: "paper",
  coachAccessory: "none",
  coachSpeaks: "all",
};

export const useSettings = create<SettingsState>(() => ({ loaded: false, ...DEFAULTS }));

const DISPLAY_KEYS: Record<keyof BoardDisplay, string> = {
  coordinates: "board_coordinates",
  lastMove: "board_last_move",
  legalMoves: "board_legal_moves",
  arrows: "board_arrows",
};

/** How many of the player's own names are kept. */
const MY_NAMES = 4;

/** A stored list of names: a JSON array of strings, anything else is none. */
function namesOf(value: string | undefined): string[] {
  try {
    const list: unknown = JSON.parse(value ?? "[]");
    return Array.isArray(list) ? list.filter((n): n is string => typeof n === "string").slice(0, MY_NAMES) : [];
  } catch {
    return [];
  }
}

/** The stored reviewed games: a JSON object of `Reviewed`, anything else is none. */
function reviewedOf(value: string | undefined): Record<string, Reviewed> {
  try {
    const all: unknown = JSON.parse(value ?? "{}");
    if (typeof all !== "object" || all === null || Array.isArray(all)) return {};
    const num = (v: unknown) => (typeof v === "number" ? v : null);
    const out: Record<string, Reviewed> = {};
    for (const [key, r] of Object.entries(all as Record<string, unknown>)) {
      const v = r as Partial<Record<keyof Reviewed, unknown>> | null;
      if (v && typeof v.id === "string") out[key] = { id: v.id, white: num(v.white), black: num(v.black) };
    }
    return out;
  } catch {
    return {};
  }
}

/** `names` with `name` first (case ignored, once), or without it. */
export function withMyName(names: readonly string[], name: string, mine: boolean): string[] {
  const rest = names.filter((n) => n.toLowerCase() !== name.toLowerCase());
  return mine ? [name, ...rest].slice(0, MY_NAMES) : rest;
}

/** Reads the stored rows over the defaults; a value this version does not know is ignored. */
export function fromRows(rows: Record<string, string>): Omit<SettingsState, "loaded"> {
  const theme = rows.board_theme as BoardTheme | undefined;
  const pieces = rows.board_pieces as PieceSet | undefined;
  const edition = rows.edition as EditionSetting | undefined;
  const depth = ENGINE_DEPTHS.find((d) => String(d) === rows.engine_depth);
  const speed = rows.piece_speed as PieceSpeed | undefined;
  const display = { ...DEFAULTS.display };
  for (const [name, key] of Object.entries(DISPLAY_KEYS) as [keyof BoardDisplay, string][]) {
    if (rows[key] === "on" || rows[key] === "off") display[name] = rows[key] === "on";
  }
  return {
    boardTheme: theme && BOARD_THEMES.includes(theme) ? theme : DEFAULTS.boardTheme,
    pieces: pieces && PIECE_SETS.includes(pieces) ? pieces : DEFAULTS.pieces,
    display,
    edition: edition === "day" || edition === "night" || edition === "system" ? edition : DEFAULTS.edition,
    engineDepth: depth ?? DEFAULTS.engineDepth,
    engineLoad: ENGINE_LOADS.find((l) => l === rows.engine_load) ?? DEFAULTS.engineLoad,
    liveAccuracy: rows.live_accuracy === "on" ? true : rows.live_accuracy === "off" ? false : DEFAULTS.liveAccuracy,
    sounds: rows.board_sounds === "on" ? true : rows.board_sounds === "off" ? false : DEFAULTS.sounds,
    pieceSpeed: speed && PIECE_SPEEDS.includes(speed) ? speed : DEFAULTS.pieceSpeed,
    highlight: highlightOf(rows.board_highlight, DEFAULTS.highlight),
    markColour: highlightOf(rows.board_mark_colour, DEFAULTS.markColour),
    arrowColour: highlightOf(rows.board_arrow_colour, DEFAULTS.arrowColour),
    arrowStyle: ARROW_STYLES.find((a) => a === rows.board_arrow_style) ?? DEFAULTS.arrowStyle,
    myNames: namesOf(rows.library_my_names),
    reviewed: reviewedOf(rows.reviewed_games),
    navCollapsed: rows.nav_collapsed === "on",
    pageSize: PAGE_SIZES.find((p) => p === rows.page_size) ?? DEFAULTS.pageSize,
    fullscreen: rows.window_fullscreen === "on",
    coachOn: rows.coach_on !== "off",
    coachPiece: COACH_PIECES.find((p) => p === rows.coach_piece) ?? DEFAULTS.coachPiece,
    coachName: rows.coach_name !== undefined && !coachNameProblem(rows.coach_name) ? rows.coach_name : null,
    coachTint: COACH_TINTS.find((t) => t === rows.coach_tint) ?? DEFAULTS.coachTint,
    coachAccessory: COACH_ACCESSORIES.find((a) => a === rows.coach_accessory) ?? DEFAULTS.coachAccessory,
    coachSpeaks: COACH_SPEAKS.find((w) => w === rows.coach_speaks) ?? DEFAULTS.coachSpeaks,
  };
}

/** Local first: a change shows at once and is written to SQLite behind it. */
async function save(key: string, value: string): Promise<void> {
  try {
    await invoke("settings_set", { key, value });
  } catch (error) {
    // Only the next start would show the old value; the choice still applies now.
    console.warn("settings were not saved", key, error);
  }
}

function fullscreenWindow(on?: boolean): void {
  invoke("window_fullscreen", { on }).catch((error: unknown) => console.warn("full screen did not change", error));
}

export const settingsDb = {
  /** Remembers a finished review under each of the game's keys, the newest last. */
  setReviewed: (keys: readonly string[], review: Reviewed) => {
    const rest = Object.entries(useSettings.getState().reviewed).filter(([key]) => !keys.includes(key));
    const kept = Object.fromEntries([...rest, ...keys.map((key) => [key, review] as const)].slice(-REVIEWED));
    useSettings.setState({ reviewed: kept });
    void save("reviewed_games", JSON.stringify(kept));
  },
  load: async () => {
    try {
      const rows = await invoke<Record<string, string>>("settings_get");
      useSettings.setState({ loaded: true, ...fromRows(rows) });
    } catch {
      useSettings.setState({ loaded: true });
    }
  },
  setNavCollapsed: (collapsed: boolean) => {
    useSettings.setState({ navCollapsed: collapsed });
    void save("nav_collapsed", collapsed ? "on" : "off");
  },
  /** Saved for the next start (the Rust core opens the window so) and applied to the window now. */
  setFullscreen: (on: boolean) => {
    useSettings.setState({ fullscreen: on });
    void save("window_fullscreen", on ? "on" : "off");
    fullscreenWindow(on);
  },
  /** F11: the window in or out of full screen, from its own state; the start-up choice stays. */
  toggleFullscreen: () => fullscreenWindow(),
  setPageSize: (size: PageSize) => {
    useSettings.setState({ pageSize: size });
    void save("page_size", size);
  },
  setBoardTheme: (theme: BoardTheme) => {
    useSettings.setState({ boardTheme: theme });
    void save("board_theme", theme);
  },
  setPieces: (set: PieceSet) => {
    useSettings.setState({ pieces: set });
    void save("board_pieces", set);
  },
  setDisplay: (name: keyof BoardDisplay, on: boolean) => {
    useSettings.setState((s) => ({ display: { ...s.display, [name]: on } }));
    void save(DISPLAY_KEYS[name], on ? "on" : "off");
  },
  setEngineDepth: (depth: EngineDepth) => {
    useSettings.setState({ engineDepth: depth });
    void save("engine_depth", String(depth));
  },
  setEngineLoad: (load: EngineLoad) => {
    useSettings.setState({ engineLoad: load });
    void save("engine_load", load);
  },
  setLiveAccuracy: (on: boolean) => {
    useSettings.setState({ liveAccuracy: on });
    void save("live_accuracy", on ? "on" : "off");
  },
  setSounds: (on: boolean) => {
    useSettings.setState({ sounds: on });
    void save("board_sounds", on ? "on" : "off");
  },
  setPieceSpeed: (speed: PieceSpeed) => {
    useSettings.setState({ pieceSpeed: speed });
    void save("piece_speed", speed);
  },
  setHighlight: (colour: HighlightColour) => {
    useSettings.setState({ highlight: colour });
    void save("board_highlight", colour);
  },
  setMarkColour: (colour: HighlightColour) => {
    useSettings.setState({ markColour: colour });
    void save("board_mark_colour", colour);
  },
  setArrowColour: (colour: HighlightColour) => {
    useSettings.setState({ arrowColour: colour });
    void save("board_arrow_colour", colour);
  },
  setArrowStyle: (style: ArrowStyle) => {
    useSettings.setState({ arrowStyle: style });
    void save("board_arrow_style", style);
  },
  setEdition: (edition: EditionSetting) => {
    useSettings.setState({ edition });
    void save("edition", edition);
  },
  /** Marks `name` as one of the player's own, or no longer (Library: "This is me"). */
  setMyName: (name: string, mine: boolean) => {
    const myNames = withMyName(useSettings.getState().myNames, name, mine);
    useSettings.setState({ myNames });
    void save("library_my_names", JSON.stringify(myNames));
  },
  setCoachOn: (on: boolean) => {
    useSettings.setState({ coachOn: on });
    void save("coach_on", on ? "on" : "off");
  },
  /** The mascot and its name, picked together (registration, Game Review's bubble, Settings › Coach). */
  setCoach: (piece: CoachPiece, name: string) => {
    if (coachNameProblem(name)) return;
    useSettings.setState({ coachPiece: piece, coachName: name });
    void save("coach_piece", piece);
    void save("coach_name", name);
  },
  setCoachPiece: (piece: CoachPiece) => {
    useSettings.setState({ coachPiece: piece });
    void save("coach_piece", piece);
  },
  setCoachTint: (tint: CoachTint) => {
    useSettings.setState({ coachTint: tint });
    void save("coach_tint", tint);
  },
  setCoachAccessory: (accessory: CoachAccessory) => {
    useSettings.setState({ coachAccessory: accessory });
    void save("coach_accessory", accessory);
  },
  setCoachSpeaks: (speaks: CoachSpeaks) => {
    useSettings.setState({ coachSpeaks: speaks });
    void save("coach_speaks", speaks);
  },
  /** Back to the defaults, saved (Board & pieces, "Reset"). */
  resetBoard: () => {
    settingsDb.setBoardTheme(DEFAULTS.boardTheme);
    settingsDb.setPieces(DEFAULTS.pieces);
    settingsDb.setPieceSpeed(DEFAULTS.pieceSpeed);
    settingsDb.setHighlight(DEFAULTS.highlight);
    settingsDb.setMarkColour(DEFAULTS.markColour);
    settingsDb.setArrowColour(DEFAULTS.arrowColour);
    settingsDb.setArrowStyle(DEFAULTS.arrowStyle);
    for (const name of Object.keys(DISPLAY_KEYS) as (keyof BoardDisplay)[])
      settingsDb.setDisplay(name, DEFAULTS.display[name]);
  },
};
