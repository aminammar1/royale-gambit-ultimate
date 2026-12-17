// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const BOOK = { id: 7, name: "endgames.pdf", title: "", pages: 0, page: 1, positions: [], updatedAt: 1 };
const invoke = vi.fn<(cmd: string, args?: unknown) => Promise<unknown>>();
vi.mock("@tauri-apps/api/core", () => ({ invoke: (cmd: string, args?: unknown) => invoke(cmd, args) }));
const listeners = new Map<string, (e: { payload: unknown }) => void>();
vi.mock("@tauri-apps/api/event", () => ({
  listen: (name: string, on: (e: { payload: unknown }) => void) => {
    listeners.set(name, on);
    return Promise.resolve(() => listeners.delete(name));
  },
}));
// pdf.js needs a canvas and a worker; the reader's own logic is what is tested here.
vi.mock("./pdf", () => ({
  openPdf: async () => ({ pdf: { numPages: 12 }, title: "Endgame Manual", close: () => undefined }),
  aspectOf: async () => 0.7,
  pageCanvas: async () => document.createElement("canvas"),
  pageReady: () => undefined,
}));

import { MemoryRouter, Route, Routes } from "react-router";
import { useBooks } from "../../../db/books";
import { BookRoute, forgetBook } from "./BookPage";

const open = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/learn/books" element={<BookRoute />} />
        <Route path="/learn/books/:id" element={<BookRoute />} />
      </Routes>
    </MemoryRouter>,
  );
const saved = () =>
  invoke.mock.calls
    .filter(([cmd]) => cmd === "learn_book_save")
    .map(([, a]) => (a as { book: Record<string, unknown> }).book);

beforeEach(() => {
  invoke.mockReset();
  invoke.mockImplementation(async (cmd) => {
    if (cmd === "learn_books_list") return [];
    if (cmd === "book_pick") return BOOK;
    if (cmd === "book_bytes") return new ArrayBuffer(8);
    if (cmd === "book_take_dropped") return [BOOK];
    return undefined;
  });
  listeners.clear();
  useBooks.setState({ loaded: false, books: [] });
});
afterEach(() => {
  cleanup();
  forgetBook(BOOK.id);
});

describe("Learn's Books", () => {
  it("opens a PDF from the picker and files its title and pages", async () => {
    open("/learn/books");
    fireEvent.click(await screen.findByRole("button", { name: "Open a PDF…" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Endgame Manual" })).toBeTruthy();
    await waitFor(() => expect(saved().at(-1)).toMatchObject({ id: 7, title: "Endgame Manual", pages: 12, page: 1 }));
  });

  it("opens a PDF dropped on the window, never seeing its path", async () => {
    open("/learn/books");
    await screen.findByRole("button", { name: "Open a PDF…" });
    listeners.get("book-drag")?.({ payload: true });
    expect(await screen.findByText("Let go to open it")).toBeTruthy();
    listeners.get("book-dropped")?.({ payload: null });
    expect(await screen.findByRole("heading", { level: 1, name: "Endgame Manual" })).toBeTruthy();
    expect(invoke).toHaveBeenCalledWith("book_take_dropped", undefined);
  });

  it("says when the file is gone, and keeps the book's positions", async () => {
    invoke.mockImplementation(async (cmd) => {
      if (cmd === "learn_books_list") return [BOOK];
      if (cmd === "book_bytes") throw "The file is no longer there.";
      return undefined;
    });
    open("/learn/books/7");
    const card = await screen.findByRole("alert");
    expect(card.textContent).toContain("The file is no longer there.");
    expect(card.textContent).toContain("Your positions stay here.");
  });

  it("saves the board with its page and brings it back on that page", async () => {
    const pgn = '[FEN "8/8/8/4k3/8/8/4P3/4K3 b - - 0 1"]\n[SetUp "1"]\n\n*';
    invoke.mockImplementation(async (cmd) => {
      if (cmd === "learn_books_list")
        return [{ ...BOOK, page: 4, positions: [{ page: 5, note: "Opposition", pgn, ply: 0 }] }];
      if (cmd === "book_bytes") return new ArrayBuffer(8);
      return undefined;
    });
    open("/learn/books/7");
    // Pages 4 and 5 face each other, so the board of page 5 is shown.
    expect(await screen.findByText("Opposition")).toBeTruthy();
    expect(await screen.findByLabelText(/Your board, Black to move/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Save to page/ }));
    await waitFor(() => expect((saved().at(-1)?.positions as unknown[]).length).toBe(2));
  });
});
