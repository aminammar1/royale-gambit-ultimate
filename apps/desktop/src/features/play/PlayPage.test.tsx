// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...args: unknown[]) => invoke(...args) }));

import { useSettings } from "../../db/settings";
import { fresh, usePlay } from "./localGame";
import { PlayPage } from "./PlayPage";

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
    render(<PlayPage />);
    expect(screen.getByText("White to move.")).toBeTruthy();
    playMoves("e2e4", "e7e5", "f1c4", "b8c6", "d1h5", "g8f6", "h5f7");
    expect(screen.getByText("Checkmate. White wins.")).toBeTruthy();
    await act(async () => {});
    expect(invoke).toHaveBeenCalledWith(
      "game_save",
      expect.objectContaining({ game: expect.objectContaining({ result: "1-0" }) }),
    );
    expect(screen.getByText("Saved on this computer.")).toBeTruthy();
    expect(screen.getByRole("button", { name: /take back/i }).hasAttribute("disabled")).toBe(true);
  });

  it("both clocks show the time control; the side to move's runs", () => {
    render(<PlayPage />);
    playMoves("e2e4");
    const black = screen.getByRole("timer", { name: "Black's clock" });
    expect(black.textContent).toBe("10:00");
    expect(black.className).toContain("bg-ink");
    expect(screen.getByRole("timer", { name: "White's clock" }).className).not.toContain("bg-ink");
  });

  it("a pawn reaching the last rank asks for its piece on the board", () => {
    usePlay.setState(fresh(null, 1, false, "8/4P3/8/8/8/8/k7/4K3 w - - 0 1"), true);
    render(<PlayPage />);
    playMoves("e7e8");
    fireEvent.click(screen.getByRole("button", { name: "Knight" }));
    expect(usePlay.getState().game.plies.at(-1)?.san).toBe("e8=N");
    expect(screen.queryByRole("dialog", { name: "Promote the pawn" })).toBeNull();
  });

  it("takes a move back, and a draw is offered and accepted", () => {
    render(<PlayPage />);
    playMoves("e2e4", "e7e5");
    fireEvent.click(screen.getByRole("button", { name: /take back/i }));
    expect(usePlay.getState().game.plies).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Offer draw" }));
    expect(screen.getByText("Black offers a draw. White, do you accept?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect(screen.getByText("Drawn by agreement.")).toBeTruthy();
  });

  it("a game in progress asks before a new game replaces it", () => {
    render(<PlayPage />);
    playMoves("e2e4");
    const [primary] = screen.getAllByRole("button", { name: "New game" }).slice(-1);
    fireEvent.click(primary);
    expect(usePlay.getState().game.plies).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Leave this game? Click again" }));
    expect(usePlay.getState().game.plies).toHaveLength(0);
    expect(usePlay.getState().gameNo).toBe(2);
  });
});
