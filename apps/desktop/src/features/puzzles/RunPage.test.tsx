// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => undefined) }));

import { MemoryRouter } from "react-router";
import { Chess } from "chess.js";
import { useSession } from "../../api/auth/session";
import { fenAt } from "../../chess/game";
import { judge, startPuzzle } from "../../chess/puzzle";
import { useSettings } from "../../db/settings";
import { RunPage } from "./RunPage";
import { practiceLadder } from "./source";

// An 800px board at the window's corner; Black at the bottom flips the squares.
const board = () => screen.getByRole("group", { name: /^Board/ });
const at = (square: string, black: boolean) => {
  const f = square.charCodeAt(0) - 97;
  const r = 8 - Number(square[1]);
  return { clientX: (black ? 7 - f : f) * 100 + 50, clientY: (black ? 7 - r : r) * 100 + 50 };
};
const click = (square: string, black: boolean) => {
  fireEvent.pointerDown(board(), { ...at(square, black), button: 0, pointerId: 1 });
  fireEvent.pointerUp(board(), { ...at(square, black), button: 0, pointerId: 1 });
};
const play = (uci: string, black: boolean) => {
  click(uci.slice(0, 2), black);
  click(uci.slice(2, 4), black);
};
const yourMove = () => waitFor(() => expect(screen.getByText("Your move.")).toBeTruthy(), { timeout: 3000 });

/** A legal move in the puzzle's first position that does not solve it. */
function wrongMove(i: number): { uci: string; black: boolean } {
  const p = practiceLadder()[i];
  if (!p) throw new Error("no puzzle");
  const start = startPuzzle(p);
  const fen = fenAt(start, start.plies.length);
  const black = fen.split(" ")[1] === "b";
  for (const m of new Chess(fen).moves({ verbose: true })) {
    const uci = m.from + m.to + (m.promotion ?? "");
    if (!m.promotion && judge(p, start, uci).verdict === "wrong") return { uci, black };
  }
  throw new Error("every move solves it");
}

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
  useSettings.setState({ sounds: false, pieceSpeed: "off" });
  useSession.setState({ status: "guest", account: undefined });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("a Puzzle Rush, as a guest", () => {
  it("sets the first puzzle at once, starts on the first move; a solve scores, the third mistake ends it", async () => {
    render(
      <MemoryRouter>
        <RunPage mode="rush" />
      </MemoryRouter>,
    );
    // Nothing over the board: the rules read beside it, and the first move starts the run.
    await waitFor(() => expect(screen.getByText("Your move starts the run.")).toBeTruthy());
    expect(screen.queryByRole("button", { name: /start/i })).toBeNull();
    expect(within(screen.getByRole("region", { name: "This puzzle" })).getByText(/Three mistakes/)).toBeTruthy();

    // The easiest puzzle, solved along its line.
    const first = practiceLadder()[0];
    if (!first) throw new Error("no puzzle");
    const black = fenAt(startPuzzle(first), 1).split(" ")[1] === "b";
    for (let i = 1; i < first.moves.length; i += 2) {
      play(first.moves[i] ?? "", black);
      if (i + 2 < first.moves.length) await yourMove();
    }
    await waitFor(() => expect(screen.getByText("Solved:")).toBeTruthy(), { timeout: 3000 });

    for (let k = 1; k <= 3; k++) {
      await yourMove();
      const m = wrongMove(k);
      play(m.uci, m.black);
      expect(screen.getByText(/Missed\. Next one\./)).toBeTruthy();
      await act(async () => {
        await new Promise((r) => setTimeout(r, 800));
      });
    }
    // The results beside the board, which stays as it was.
    await waitFor(() =>
      expect(within(screen.getByRole("region", { name: "This puzzle" })).getByText("Three strikes.")).toBeTruthy(),
    );
    expect(board()).toBeTruthy();
    expect(screen.getByText("Practice: not kept.")).toBeTruthy();
    expect(screen.getByLabelText("3 of 3 mistakes")).toBeTruthy();
  }, 20_000);
});
