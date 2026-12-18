// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn<(cmd: string, args?: unknown) => Promise<unknown>>(async (cmd) =>
  cmd === "learn_videos_list" ? [] : cmd === "video_player_url" ? "http://127.0.0.1:40000/player" : undefined,
);
vi.mock("@tauri-apps/api/core", () => ({ invoke: (cmd: string, args?: unknown) => invoke(cmd, args) }));

import { MemoryRouter, Route, Routes } from "react-router";
import { useVideos } from "../../../db/videos";
import { report } from "./player";
import { KeptVideo, VideoRoute } from "./VideoPage";

const ID = "dQw4w9WgXcQ";
const open = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/learn/videos" element={<VideoRoute />} />
        <Route path="/learn/videos/:id" element={<VideoRoute />} />
      </Routes>
      <KeptVideo />
    </MemoryRouter>,
  );
const saved = () =>
  invoke.mock.calls
    .filter(([cmd]) => cmd === "learn_video_save")
    .map(([, a]) => (a as { video: Record<string, unknown> }).video);

beforeEach(() => {
  invoke.mockClear();
  useVideos.setState({ loaded: false, videos: [] });
});
afterEach(cleanup);

describe("Learn's Videos page", () => {
  it("opens a pasted link in the local player page, at its time", async () => {
    open("/learn/videos");
    await screen.findByText(/Paste a link to a chess video/);
    fireEvent.change(screen.getByLabelText("YouTube link"), { target: { value: `https://youtu.be/${ID}?t=90` } });
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    const frame = (await screen.findByTitle("YouTube video player")) as HTMLIFrameElement;
    const src = new URL(frame.getAttribute("src") ?? "");
    expect(src.origin + src.pathname).toBe("http://127.0.0.1:40000/player");
    expect(src.searchParams.get("v")).toBe(ID);
    expect(src.searchParams.get("t")).toBe("90");
  });

  it("refuses a link that is not a YouTube video", async () => {
    open("/learn/videos");
    fireEvent.change(await screen.findByLabelText("YouTube link"), { target: { value: "https://example.com/x" } });
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(screen.getByText("That is not a link to a YouTube video.")).toBeTruthy();
    expect(screen.queryByTitle("YouTube video player")).toBeNull();
  });

  it("keeps a moment with the board, and falls back when the owner refuses embeds", async () => {
    open(`/learn/videos/${ID}`);
    await screen.findByTitle("YouTube video player");
    report({
      kind: "state",
      time: 754.4,
      duration: 2285,
      state: 2,
      title: "The Italian",
      author: "A channel",
      live: false,
    });
    fireEvent.click(screen.getByRole("button", { name: /Save moment/ }));
    const note = await screen.findByLabelText("Note for the moment at 12:34");
    fireEvent.change(note, { target: { value: "Why Bc4" } });
    fireEvent.blur(note);
    await waitFor(() =>
      expect(saved().at(-1)).toMatchObject({
        id: ID,
        title: "The Italian",
        moments: [{ t: 754, note: "Why Bc4", ply: 0 }],
      }),
    );

    report({ kind: "error", code: 150 });
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByText(/lets it play on YouTube only \(YouTube error 150\)/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Open on YouTube/ }));
    expect(invoke).toHaveBeenCalledWith("video_open", { id: ID, seconds: 754 });
  });
});
