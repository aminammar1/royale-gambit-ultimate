// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => undefined) }));
// The five hand-checked sample puzzles, not the pack the app ships.
vi.mock("./starter.json", async () => await import("./testdata/starter-sample.json"));

import { MemoryRouter } from "react-router";
import { useSettings } from "../../db/settings";
import { PuzzlesPage } from "./PuzzlesPage";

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
const play = (uci: string) => {
  click(uci.slice(0, 2));
  click(uci.slice(2, 4));
};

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
  useSettings.setState({ sounds: false });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const yourMove = () => waitFor(() => expect(screen.getByText("Your move.")).toBeTruthy(), { timeout: 2000 });

describe("the Puzzles page, as a guest", () => {
  it("plays the starter pack: the opponent moves, a wrong move is marked, a retry and another mate solve it", async () => {
    render(
      <MemoryRouter>
        <PuzzlesPage />
      </MemoryRouter>,
    );
    // The pack's first puzzle (smp02): Black's knight goes to g4, then White mates on the back rank.
    await yourMove();
    expect(screen.getByText("Back rank", { selector: "#puzzle" })).toBeTruthy();
    expect(screen.getByText("White to move and mate in one.")).toBeTruthy();
    expect(screen.getByText(/Practice puzzles, not rated/)).toBeTruthy();

    play("d1d7");
    expect(screen.getByText(/Not the move/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await yourMove();

    play("e1e8"); // not the line's move, but mate all the same
    expect(screen.getByText(/Solved\./)).toBeTruthy();
    expect(screen.getByText("Practice, not rated.")).toBeTruthy();
    expect(screen.getByText("Missed:")).toBeTruthy(); // the first try is what the sheet keeps
    expect(screen.getByRole("button", { name: "Next puzzle" })).toBeTruthy();
  });
});
