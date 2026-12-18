import { invoke } from "@tauri-apps/api/core";
import { create } from "zustand";

/** A place in a video with the board as it stood (src-tauri/src/db/videos.rs). */
export type Moment = { t: number; note: string; pgn: string; ply: number };

/** A video opened in Learn's YouTube mode, kept on this computer only. */
export type Video = {
  id: string;
  title: string;
  channel: string;
  live: boolean;
  /** The place in the video, in seconds. */
  at: number;
  /** The board beside it: a game and the move shown. */
  pgn: string;
  ply: number;
  moments: Moment[];
  updatedAt: number;
};

export const useVideos = create<{ loaded: boolean; videos: Video[] }>(() => ({ loaded: false, videos: [] }));

let playerUrl: Promise<string> | undefined;

/** YouTube mode's videos, local only (v1.4), and the Rust core's player page (src-tauri/src/video.rs). */
export const videosDb = {
  load: async () => {
    try {
      useVideos.setState({ loaded: true, videos: await invoke<Video[]>("learn_videos_list") });
    } catch {
      useVideos.setState({ loaded: true });
    }
  },
  /** Local first: shown at once, written behind it. */
  save: (v: Omit<Video, "updatedAt">) => {
    const row = { ...v, updatedAt: Date.now() };
    useVideos.setState((s) => ({ videos: [row, ...s.videos.filter((x) => x.id !== v.id)] }));
    invoke("learn_video_save", { video: row }).catch((error: unknown) =>
      console.warn("video was not saved", v.id, error),
    );
  },
  remove: (id: string) => {
    useVideos.setState((s) => ({ videos: s.videos.filter((x) => x.id !== id) }));
    invoke("learn_video_remove", { id }).catch((error: unknown) => console.warn("video was not removed", id, error));
  },
  /** The local player page's address; the server starts on first use. */
  playerUrl: (): Promise<string> => {
    playerUrl ??= invoke<string>("video_player_url").catch((error: unknown) => {
      playerUrl = undefined;
      throw error;
    });
    return playerUrl;
  },
  /** Opens the video's YouTube page in the system browser, at `seconds`. */
  openOnYouTube: (id: string, seconds: number) => invoke("video_open", { id, seconds: Math.floor(seconds) }),
};
