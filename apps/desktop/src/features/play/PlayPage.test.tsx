// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...args: unknown[]) => invoke(...args) }));

import { MotionGlobalConfig } from "motion/react";
import { useSettings } from "../../db/settings";
import { fresh, usePlay } from "./localGame";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { PlayPage } from "./PlayPage";

/** What the Analysis page was handed: the PGN in the navigation's state. */
function AnalysisStub() {
  const state = useLocation().state as { pgn?: string } | null;
  return <pre data-testid="handed">{state?.pgn}</pre>;
}
const renderPlay = () =>
  render(
    <MemoryRouter initialEntries={["/play"]}>
      <Routes>
        <Route path="/play" element={<PlayPage />} />
        <Route path="/analyze" element={<AnalysisStub />} />
      </Routes>
    </MemoryRouter>,
  );

// An 800px board at the window's corner, White at the bottom: a1's centre at (50, 750).
const at = (square: string) => ({
  clientX: (square.charCodeAt(0) - 97) * 100 + 50,
  clientY: (8 - Number(square[1])) * 100 + 50,
});
const board = () => screen.getByRole("group", { name: /^Board/ });
const click = (square: string) => {
  fireEvent.pointerDown(board(), { ...at(square), button: 0, pointerId: 1 });
  fireEvent.pointerUp(board(), { ...at(square), button: 0, pointerId: 1 });
};
const playMoves = (...moves: string[]) =>
  moves.forEach((m) => {
    click(m.slice(0, 2));
    click(m.slice(2, 4));
  });

// happy-dom runs no animations: cards come and go at once.
MotionGlobalConfig.skipAnimations = true;

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    width: 800,
    height: 800,
    right: 800,
    bottom: 800,
    toJSON: () => ({}),
  });
  HTMLElement.prototype.setPointerCapture = () => {};
  HTMLElement.prototype.releasePointerCapture = () => {};
  invoke.mockReset();
  invoke.mockResolvedValue(1);
  useSettings.setState({ sounds: false });
  usePlay.setState(fresh({ minutes: 10, increment: 0 }, 1, false), true);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("the Play page", () => {
  it("plays a game to checkmate on the board, and saves it", async () => {
    renderPlay();
    expect(screen.getByText("White to move.")).toBeTruthy();
    playMoves("e2e4", "e7e5", "f1c4", "b8c6", "d1h5", "g8f6", "h5f7");
    expect(screen.getByText("Checkmate. White wins.")).toBeTruthy();
    await act(async () => {});
    expect(invoke).toHaveBeenCalledWith(
      "game_save",
      expect.objectContaining({ game: expect.objectContaining({ result: "1-0" }) }),
    );
    expect(screen.getAllByText("Saved on this computer.").length).toBeGreaterThan(0);
    // Over: the buttons are a rematch and a new game; the card over the board says who won, and how.
    expect(screen.queryByRole("button", { name: /take back/i })).toBeNull();
    const card = screen.getByRole("dialog", { name: "The game is over" });
    expect(card.textContent).toContain("Guest wins");
    expect(card.textContent).toContain("by checkmate");
    // A crown on the winner's king, a mark on the mated one.
    expect(document.querySelector("[data-badge='winner']")).toBeTruthy();
    expect(document.querySelector("[data-badge='loser']")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Look at the board" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "The game is over" })).toBeNull());
  });

  it("a finished game opens on the Analysis page, every move with it", () => {
    renderPlay();
    playMoves("f2f3", "e7e5", "g2g4", "d8h4");
    fireEvent.click(screen.getAllByRole("button", { name: "Analyze the game" })[0]);
    const pgn = screen.getByTestId("handed").textContent ?? "";
    expect(pgn).toContain("1. f3 e5 2. g4 Qh4#");
    expect(pgn).toContain("0-1");
  });

  it("both clocks show the time control; the side to move's runs", () => {
    renderPlay();
    playMoves("e2e4");
    const black = screen.getByRole("timer", { name: "Black's clock" });
    expect(black.textContent).toBe("10:00");
    expect(black.className).toContain("bg-ink");
    expect(screen.getByRole("timer", { name: "White's clock" }).className).not.toContain("bg-ink");
  });

  it("a pawn reaching the last rank asks for its piece on the board", () => {
    usePlay.setState(fresh(null, 1, false, "8/4P3/8/8/8/8/k7/4K3 w - - 0 1"), true);
    renderPlay();
    playMoves("e7e8");
    fireEvent.click(screen.getByRole("button", { name: "Knight" }));
    expect(usePlay.getState().game.plies.at(-1)?.san).toBe("e8=N");
    expect(screen.queryByRole("dialog", { name: "Promote the pawn" })).toBeNull();
  });

  it("takes a move back, and a draw is offered and accepted", () => {
    renderPlay();
    playMoves("e2e4", "e7e5");
    fireEvent.click(screen.getByRole("button", { name: /take back/i }));
    expect(usePlay.getState().game.plies).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Offer draw" }));
    expect(screen.getByText("Black offers a draw. White, do you accept?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect(screen.getByText("Drawn by agreement.")).toBeTruthy();
  });

  it("a game in progress asks before a new game replaces it", () => {
    renderPlay();
    playMoves("e2e4");
    const [primary] = screen.getAllByRole("button", { name: "New game" }).slice(-1);
    fireEvent.click(primary);
    expect(usePlay.getState().game.plies).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Leave this game? Click again" }));
    expect(usePlay.getState().stage).toBe("setup");
    expect(screen.getByRole("heading", { name: "A game at this board" })).toBeTruthy();
  });
});

describe("the setup page", () => {
  const players = [
    { id: 1, name: "Amine", rating: 1500, games: 40, avatar: "cat" },
    { id: 2, name: "Zoé", rating: 1400, games: 3, avatar: null },
  ];
  beforeEach(() => {
    invoke.mockImplementation((cmd: string) => Promise.resolve(cmd === "players_list" ? players : 1));
    usePlay.setState({ stage: "setup", setup: { ...usePlay.getState().setup, white: undefined, black: undefined } });
  });

  it("lists the players, seats the first two, and starts the game chosen", async () => {
    renderPlay();
    await act(async () => {});
    expect(screen.getByRole("list").textContent).toContain("Amine");
    expect((screen.getByRole("combobox", { name: "White player" }) as HTMLSelectElement).value).toBe("1");
    // The time control opens as on Chess.com: one button, then every choice by kind.
    fireEvent.click(screen.getByRole("button", { name: "Time control: 10 min (Rapid)" }));
    fireEvent.click(screen.getByRole("radio", { name: "3 | 2 (Blitz)" }));
    await waitFor(() => expect(screen.queryByRole("radiogroup", { name: "Time control" })).toBeNull());
    expect(screen.getByRole("button", { name: "Time control: 3 | 2 (Blitz)" })).toBeTruthy();
    // Escape closes it too.
    fireEvent.click(screen.getByRole("button", { name: "Time control: 3 | 2 (Blitz)" }));
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("radiogroup", { name: "Time control" })).toBeNull());
    expect(screen.getAllByText("3:00")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Start game" }));
    const s = usePlay.getState();
    expect(s.stage).toBe("game");
    expect(s.clock?.left.w).toBe(180_000);
    expect(s.rated).toBe(true);
    expect(screen.getByRole("heading", { name: "Amine vs. Zoé" })).toBeTruthy();
    // Each player's picture beside them: Amine's cat, Zoé's initials.
    expect(document.querySelector("[data-avatar='cat']")).toBeTruthy();
    expect(document.querySelector("[data-avatar='initials']")?.textContent).toBe("Z");
    expect(screen.getByRole("status", { name: "The game begins" })).toBeTruthy();
  });

  it("adds a player with the rating and the picture they give", async () => {
    renderPlay();
    await act(async () => {});
    fireEvent.click(screen.getByRole("button", { name: "Add a player" }));
    fireEvent.click(screen.getByRole("radio", { name: "Knight" }));
    fireEvent.change(screen.getByRole("textbox", { name: "New player's name" }), { target: { value: "Ida" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "New player's rating" }), { target: { value: "1650" } });
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Add" })));
    expect(invoke).toHaveBeenCalledWith("player_add", {
      player: { name: "Ida", rating: 1650, avatar: "piece-n" },
    });
  });

  it("removes a player from their row, after asking there", async () => {
    renderPlay();
    await act(async () => {});
    fireEvent.click(screen.getByRole("button", { name: "Remove Amine" }));
    const ask = screen.getByRole("group", { name: "Remove Amine?" });
    // Keeping them is the safe choice, and Escape keeps them too.
    fireEvent.keyDown(ask, { key: "Escape" });
    expect(screen.queryByRole("group", { name: "Remove Amine?" })).toBeNull();
    expect(invoke).not.toHaveBeenCalledWith("player_remove", expect.anything());
    fireEvent.click(screen.getByRole("button", { name: "Remove Amine" }));
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Remove" })));
    expect(invoke).toHaveBeenCalledWith("player_remove", { id: 1 });
  });

  it("sets up a board piece by piece; it cannot start without both kings", async () => {
    renderPlay();
    await act(async () => {});
    fireEvent.click(screen.getByRole("radio", { name: "Set up" }));
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    // A click on a piece with the hand (the default) takes it off; it never puts a queen down.
    fireEvent.click(screen.getByRole("button", { name: "e1" }));
    expect(usePlay.getState().setup.start).toMatchObject({ board: "8/8/8/8/8/8/8/8" });
    fireEvent.click(screen.getByRole("button", { name: "White king" }));
    fireEvent.click(screen.getByRole("button", { name: "e1" }));
    expect(screen.getByRole("button", { name: /^Start/ }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByText("Each side needs its king.")).toBeTruthy();
    // The board takes as many kings as wished; a game cannot start with two.
    fireEvent.click(screen.getByRole("button", { name: "h1" }));
    expect(usePlay.getState().setup.start).toMatchObject({ board: "8/8/8/8/8/8/8/4K2K" });
    fireEvent.click(screen.getByRole("button", { name: "Black king" }));
    fireEvent.click(screen.getByRole("button", { name: "e8" }));
    expect(screen.getByText("Each side has one king.")).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Start/ }).hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "White king" }));
    fireEvent.click(screen.getByRole("button", { name: "h1" }));
    fireEvent.click(screen.getByRole("button", { name: "White queen" }));
    fireEvent.click(screen.getByRole("button", { name: "d1" }));
    // The hand takes a piece off with a click; it never puts one down.
    fireEvent.click(screen.getAllByRole("button", { name: "Move pieces" })[0]);
    fireEvent.click(screen.getByRole("button", { name: "d1" }));
    expect(usePlay.getState().setup.start).toMatchObject({ board: "4k3/8/8/8/8/8/8/4K3" });
    fireEvent.click(screen.getByRole("button", { name: "d4" }));
    expect(usePlay.getState().setup.start).toMatchObject({ board: "4k3/8/8/8/8/8/8/4K3" });
    fireEvent.click(screen.getByRole("button", { name: "White queen" }));
    fireEvent.click(screen.getByRole("button", { name: "d1" }));
    fireEvent.click(screen.getByRole("button", { name: /^Start/ }));
    expect(usePlay.getState().game.startFen).toBe("4k3/8/8/8/8/8/8/3QK3 w - - 0 1");
    // A set-up board is never rated.
    expect(usePlay.getState().rated).toBe(false);
  });
});
