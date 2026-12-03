import { invoke } from "@tauri-apps/api/core";

/** Someone who plays at this computer, as `src-tauri/src/db/players.rs` keeps them. */
export type LocalPlayer = { id: number; name: string; rating: number; games: number };
export type PlayerInput = { name: string; rating: number };

export const MIN_RATING = 100;
export const MAX_RATING = 3500;

/** The players of Play, kept on this computer. */
export const playersDb = {
  list: (): Promise<LocalPlayer[]> => invoke<LocalPlayer[]>("players_list"),
  add: (player: PlayerInput): Promise<LocalPlayer> => invoke<LocalPlayer>("player_add", { player }),
  update: (id: number, player: PlayerInput): Promise<void> => invoke("player_update", { id, player }),
  remove: (id: number): Promise<void> => invoke("player_remove", { id }),
};
