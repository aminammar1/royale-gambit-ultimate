// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn<(cmd: string, args?: unknown) => Promise<unknown>>(async (cmd) =>
  cmd === "learn_progress_list" ? rows : undefined,
);
let rows: unknown[] = [];
vi.mock("@tauri-apps/api/core", () => ({ invoke: (cmd: string, args?: unknown) => invoke(cmd, args) }));

import { MemoryRouter, Route, Routes } from "react-router";
import { useLearn } from "../../db/learn";
import { useSettings } from "../../db/settings";
import { LessonRoute } from "./LessonPage";
import { PathPage } from "./PathPage";

// An 800px board at the window's corner, White at the bottom.
const at = (square: string) => ({
  clientX: (square.charCodeAt(0) - 97) * 100 + 50,
  clientY: (8 - Number(square[1])) * 100 + 50,
});
const click = (square: string) => {
  const board = screen.getByRole("group", { name: /^Practice puzzle/ });
  fireEvent.pointerDown(board, { ...at(square), button: 0, pointerId: 1 });
  fireEvent.pointerUp(board, { ...at(square), button: 0, pointerId: 1 });
};

const open = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/learn" element={<PathPage />} />
        <Route path="/learn/lesson/:id" element={<LessonRoute />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  rows = [];
  invoke.mockClear();
  useLearn.setState({ loaded: false, progress: {} });
  useSettings.setState({ sounds: false });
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
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const saves = () =>
  invoke.mock.calls
    .filter(([cmd]) => cmd === "learn_progress_save")
    .map(([, args]) => (args as { progress: unknown }).progress);

describe("a lesson of the Path", () => {
  it("turns the steps, saves the place, and solves a practice puzzle at the first try", async () => {
    open("/learn/lesson/rook");
    await screen.findAllByText("Step 1 of 2");
    fireEvent.click(screen.getByRole("button", { name: "Next step →" }));
    expect(screen.getAllByText("Step 2 of 2").length).toBeGreaterThan(0);
    fireEvent.keyDown(window, { key: "ArrowRight" });
    await screen.findAllByText("Practice · Puzzle 1 of 2");
    expect(saves().at(-1)).toMatchObject({ lesson: "rook", at: 2, solved: "..", done: false });

    click("d4");
    click("g4"); // Rxg4, the free bishop
    await screen.findByText(/Solved, at the first try/);
    expect(saves().at(-1)).toMatchObject({ at: 2, solved: "f." });
  });

  it("marks a wrong move, takes it back, and counts the puzzle as solved after help", async () => {
    rows = [{ lesson: "rook", at: 2, solved: "..", done: false, updatedAt: 1 }];
    open("/learn/lesson/rook");
    await screen.findAllByText("Practice · Puzzle 1 of 2"); // resumed where it was left
    click("d4");
    click("d1");
    await screen.findByText(/Not this one/);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    click("d4");
    click("g4");
    await screen.findByText("Solved.");
    expect(saves().at(-1)).toMatchObject({ solved: "s." });
  });

  it("ends on the done card with the marks and the next lesson", async () => {
    rows = [{ lesson: "rook", at: 3, solved: "f.", done: false, updatedAt: 1 }];
    open("/learn/lesson/rook");
    await screen.findAllByText("Practice · Puzzle 2 of 2");
    fireEvent.click(screen.getByRole("button", { name: "Skip this puzzle" }));
    const card = await screen.findByRole("dialog", { name: "Lesson done" });
    expect(card.textContent).toContain("1 of 2 puzzles solved, 1 at the first try.");
    expect(screen.getByRole("button", { name: "Next lesson: The bishop" })).toBeTruthy();
    expect(saves().at(-1)).toMatchObject({ at: 4, done: true });
  });
});

describe("the Path", () => {
  it("offers to continue the lesson left, at its step", async () => {
    rows = [{ lesson: "bishop", at: 1, solved: "..", done: false, updatedAt: 5 }];
    open("/learn");
    await waitFor(() => expect(screen.getByRole("link", { name: /Continue the lesson/ })).toBeTruthy());
    expect(screen.getByRole("link", { name: /Continue the lesson/ }).getAttribute("href")).toBe("/learn/lesson/bishop");
  });
});
