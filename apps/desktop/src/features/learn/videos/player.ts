// The state of the video on show, as the local player page reports it (src-tauri/src/video.rs),
// and the commands sent back. Kept apart from the page so that its four reports a second
// re-render only what shows the time, never the board.
import { create } from "zustand";

export type PlayerState = {
  ready: boolean;
  /** YouTube's error code (2, 5, 100, 101, 150, 153), or why the page never answered. */
  error?: number | "timeout" | "local";
  /** Seconds into the video; set by hand when the video plays on YouTube instead. */
  time: number;
  duration: number;
  /** YouTube's player state: -1 unstarted, 0 ended, 1 playing, 2 paused, 3 buffering, 5 cued. */
  state: number;
  rate: number;
  rates: number[];
  muted: boolean;
  volume: number;
  title: string;
  author: string;
  live: boolean;
};

export const EMPTY: PlayerState = {
  ready: false,
  time: 0,
  duration: 0,
  state: -1,
  rate: 1,
  rates: [1],
  muted: false,
  volume: 100,
  title: "",
  author: "",
  live: false,
};

export const usePlayer = create<PlayerState>(() => EMPTY);

export type Command =
  | { cmd: "play" | "pause" | "mute" | "unmute" }
  | { cmd: "seek"; to: number }
  | { cmd: "rate"; rate: number }
  | { cmd: "volume"; volume: number };

let target: { frame: () => Window | null | undefined; origin: string } | undefined;

/** Where commands go: the player page's frame, posted to its origin only. */
export function connect(frame: () => Window | null | undefined, origin: string) {
  target = { frame, origin };
  return () => {
    if (target?.frame === frame) target = undefined;
  };
}

export function send(command: Command) {
  if (command.cmd === "seek") usePlayer.setState({ time: Math.max(0, command.to) });
  target?.frame()?.postMessage(command, target.origin);
}

/** Reads a report from the player page; anything else is ignored. */
export function report(data: unknown) {
  if (typeof data !== "object" || data === null) return;
  const m = data as Record<string, unknown>;
  const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
  const text = (v: unknown) => (typeof v === "string" ? v.slice(0, 300) : "");
  if (m.kind === "ready") usePlayer.setState({ ready: true, error: undefined });
  else if (m.kind === "error") usePlayer.setState({ error: num(m.code, 0) });
  else if (m.kind === "state") {
    const now = usePlayer.getState();
    const state = num(m.state, now.state);
    // A video opened at a place reports 0 until it plays: that 0 is not where it is, and saving it
    // lost the place left.
    const time = num(m.time, now.time);
    usePlayer.setState({
      ready: true,
      time: time === 0 && state !== 1 ? now.time : time,
      duration: num(m.duration, now.duration),
      state,
      rate: num(m.rate, now.rate),
      rates:
        Array.isArray(m.rates) && m.rates.length
          ? m.rates.filter((r): r is number => typeof r === "number")
          : now.rates,
      muted: m.muted === true,
      volume: num(m.volume, now.volume),
      title: text(m.title) || now.title,
      author: text(m.author) || now.author,
      live: m.live === true,
    });
  }
}
