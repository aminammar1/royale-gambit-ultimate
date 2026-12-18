// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => undefined) }));
// The five hand-checked sample puzzles, not the pack the app ships.
vi.mock("./starter.json", async () => await import("./testdata/starter-sample.json"));

import { MemoryRouter, Route, Routes } from "react-router";
import { useSettings } from "../../db/settings";
import { fenAt } from "../../chess/game";
import { startPuzzle } from "../../chess/puzzle";
import { PuzzlesPage } from "./PuzzlesPage";
import { dailyPractice } from "./source";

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
    // The pack's easiest puzzle (smp02, practice climbs): Black's knight goes to g4, then White mates on the back rank.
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

  it("keeps the day's puzzle: no skip to a rated one, and the solution leads back to its calendar", async () => {
    render(
      <MemoryRouter initialEntries={["/puzzles/solve?daily=2026-12-07"]}>
        <Routes>
          <Route path="/puzzles/solve" element={<PuzzlesPage />} />
          <Route path="/puzzles/daily" element={<p>The calendar page</p>} />
        </Routes>
      </MemoryRouter>,
    );
    await yourMove();
    expect(screen.getByText("Daily puzzle")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Skip" })).toBeNull();
    // Solved along its line (the board turned when Black is to move).
    const p = dailyPractice("2026-12-07");
    if (!p) throw new Error("no daily puzzle in the pack");
    const black = fenAt(startPuzzle(p), 1).split(" ")[1] === "b";
    const tap = (sq: string) => {
      const f = sq.charCodeAt(0) - 97;
      const r = 8 - Number(sq[1]);
      const point = { clientX: (black ? 7 - f : f) * 100 + 50, clientY: (black ? 7 - r : r) * 100 + 50 };
      fireEvent.pointerDown(board(), { ...point, button: 0, pointerId: 1 });
      fireEvent.pointerUp(board(), { ...point, button: 0, pointerId: 1 });
    };
    for (let i = 1; i < p.moves.length; i += 2) {
      const uci = p.moves[i] ?? "";
      tap(uci.slice(0, 2));
      tap(uci.slice(2, 4));
      if (i + 2 < p.moves.length) await yourMove();
    }
    await waitFor(() => expect(screen.getByRole("button", { name: "To the calendar" })).toBeTruthy(), {
      timeout: 3000,
    });
    expect(screen.queryByRole("button", { name: "Next puzzle" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "To the calendar" }));
    await waitFor(() => expect(screen.getByText("The calendar page")).toBeTruthy());
  });
});

describe("practice", () => {
  it("climbs on clean solves and steps back on a miss", async () => {
    vi.resetModules();
    const { currentPractice, advancePractice, recordPractice } = await import("./source");
    const play = (solved: boolean) => {
      const p = currentPractice();
      recordPractice(solved);
      advancePractice();
      return p?.id;
    };
    // The sample, easiest first: smp02 1000, smp01 1050, smp03 1100, smp04 1250, smp05 1400.
    expect([play(true), play(true), play(true)]).toEqual(["smp02", "smp01", "smp03"]);
    // Missed at 1100: the next is the easiest left, not a harder one.
    expect(play(false)).toBe("smp04");
    expect(currentPractice()?.id).toBe("smp05");
  });

  it("after a miss, the next round starts below the puzzle missed", async () => {
    vi.resetModules();
    const { currentPractice, advancePractice, recordPractice } = await import("./source");
    for (let i = 0; i < 4; i++) {
      currentPractice();
      recordPractice(true);
      advancePractice();
    }
    expect(currentPractice()?.id).toBe("smp05");
    recordPractice(false); // missed at 1400: aim 1300
    advancePractice();
    expect(currentPractice()?.id).toBe("smp04"); // 1250, not 1400 again
  });
});
