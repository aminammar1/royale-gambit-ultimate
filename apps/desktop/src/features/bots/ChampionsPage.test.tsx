// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { invoke, channels } = vi.hoisted(() => ({
  invoke: vi.fn<(cmd: string, args?: Record<string, unknown>) => Promise<unknown>>(),
  channels: [] as { onmessage: (m: unknown) => void }[],
}));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (cmd: string, args?: Record<string, unknown>) => invoke(cmd, args),
  Channel: class {
    onmessage: (m: unknown) => void = () => undefined;
    constructor() {
      channels.push(this);
    }
  },
}));

import { MotionGlobalConfig } from "motion/react";
import { MemoryRouter } from "react-router";
import { useSettings } from "../../db/settings";
import { fresh, localGame, usePlay } from "../play/localGame";
import { ChampionsPage } from "./ChampionsPage";

MotionGlobalConfig.skipAnimations = true;

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={["/champions"]}>
      <ChampionsPage />
    </MemoryRouter>,
  );

beforeEach(() => {
  invoke.mockReset();
  invoke.mockResolvedValue(1);
  channels.length = 0;
  useSettings.setState({ sounds: false });
  usePlay.setState(fresh({ minutes: 10, increment: 0 }, 1, false), true);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("the Champions page", () => {
  it("lists the ten champions and picks a version by its rating", () => {
    renderPage();
    expect(screen.getAllByRole("listitem")).toHaveLength(10);
    fireEvent.click(screen.getByRole("button", { name: /Magnus Carlsen at his peak, May 2014, 2882/ }));
    expect(screen.getByRole("heading", { level: 2 }).textContent).toContain("Magnus Carlsen");
    expect(screen.getByText(/UCI_Elo 2882/)).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: /As a kid/ }));
    expect(screen.getByRole("heading", { level: 2 }).textContent).toContain("Magnus, 9");
    expect(screen.getByText(/Skill Level 0 · 400 nodes a move/)).toBeTruthy();
  });

  it("starts a game against the champion picked, the person at the bottom", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Bobby Fischer as a kid/ }));
    fireEvent.click(screen.getByRole("radio", { name: "White" }));
    fireEvent.click(screen.getByRole("button", { name: /Start game vs. Bobby/ }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("vs. Bobby Fischer, 13");
    expect(screen.getByText("Your move.")).toBeTruthy();
    expect(usePlay.getState()).toMatchObject({ bot: { id: "fischer-kid", side: "b" }, rated: false });
  });

  it("plays his move on the bot engine, at his rating, once out of his book", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Bobby Fischer as a kid/ }));
    fireEvent.click(screen.getByRole("radio", { name: "White" }));
    fireEvent.click(screen.getByRole("button", { name: /Start game vs. Bobby/ }));
    act(() => void localGame.move("a2", "a3")); // not in his book: the engine answers
    expect(screen.getByText("Bobby is thinking.")).toBeTruthy();
    await waitFor(() => expect(channels).toHaveLength(1), { timeout: 4000 });
    expect(invoke).toHaveBeenCalledWith(
      "engine_analyse",
      expect.objectContaining({ slot: "bot", request: expect.objectContaining({ elo: 1726, multipv: 1 }) }),
    );
    act(() => channels[0].onmessage({ event: "done", data: { bestmove: "e7e5" } }));
    await waitFor(() => expect(usePlay.getState().game.plies.map((p) => p.san)).toEqual(["a3", "e5"]), {
      timeout: 4000,
    });
    expect(screen.getByText("Your move.")).toBeTruthy();
  });

  it("goes back to the champions after a game", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Start game vs./ }));
    act(() => localGame.newGame());
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("The champions");
  });
});
