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
};

/** Games played on this computer. Local first: saved here, synced to the server later. */
export const localGamesDb = {
  save: (game: FinishedGame): Promise<number> => invoke<number>("game_save", { game }),
};
