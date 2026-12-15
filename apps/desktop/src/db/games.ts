import { invoke } from "@tauri-apps/api/core";

/** A finished game from Play, as `src-tauri/src/db/games.rs` stores it. */
export type FinishedGame = {
  pgn: string;
  result: "1-0" | "0-1" | "1/2-1/2";
  reason: string;
  /** "600+5", or "-" untimed. */
  timeControl: string;
  /** Unix milliseconds. */
  playedAt: number;
  /** The players at each side (`players.ts`); left out for a guest. */
  whiteId?: number;
  blackId?: number;
  /** A rated game: how far each rating moves; the store adds it to the rating it holds. */
  ratingChange?: { white: number; black: number };
  /** The champion bot at one side (M10), as "fischer-kid"; such a game is never rated. */
  bot?: string;
};

/** A stored game, with its players' names as they are now (null for a guest or a removed player). */
export type LocalGame = {
  id: number;
  pgn: string;
  result: "1-0" | "0-1" | "1/2-1/2";
  reason: string;
  timeControl: string;
  playedAt: number;
  white: string | null;
  black: string | null;
};

/** Games played on this computer. Local first: saved here, synced to the server later. */
export const localGamesDb = {
  save: (game: FinishedGame): Promise<number> => invoke<number>("game_save", { game }),
  /** The games where `name` sat at one side (case ignored), newest first. */
  listOf: (name: string): Promise<LocalGame[]> => invoke<LocalGame[]>("game_list", { name }),
};
