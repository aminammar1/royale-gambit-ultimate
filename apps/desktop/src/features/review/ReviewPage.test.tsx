// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Review, ReviewEvent, ReviewPly, ReviewSide } from "../../api/review";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
const { create, follow, cancel } = vi.hoisted(() => ({
  create: vi.fn<(pgn: string) => Promise<Review>>(),
  follow: vi.fn<(id: string, signal?: AbortSignal) => AsyncGenerator<ReviewEvent>>(),
  cancel: vi.fn<(id: string) => Promise<void>>(),
}));
vi.mock("../../api", () => ({ review: { create, follow, cancel }, games: { get: vi.fn() } }));
vi.mock("../profile/myGames", () => ({ useMyGames: () => ({ list: [], loading: false }) }));

import { MemoryRouter, Route, Routes } from "react-router";
import { ReviewPage } from "./ReviewPage";

const PGN = '[White "Morphy"]\n[Black "Allies"]\n\n1. e4 e5 2. Qh5 Nc6 *';
const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

const ply = (n: number, cls: ReviewPly["class"]): ReviewPly => ({
  ply: n,
  color: n % 2 ? "w" : "b",
  san: ["e4", "e5", "Qh5", "Nc6"][n - 1],
  uci: ["e2e4", "e7e5", "d1h5", "b8c6"][n - 1],
  class: cls,
  eval_before: { cp: 20 },
  eval_after: { cp: -80 },
  wp_before: 52,
  wp_after: 43,
  accuracy: 61.5,
  best: { uci: "g1f3", san: "Nf3", score: { cp: 30 } },
});
const side = (accuracy: number | null): ReviewSide => ({
  accuracy,
  game_rating: null,
  counts: accuracy ? { book: 1, mistake: 1 } : {},
});
const queued: Review = {
  id: "r1",
  key: "k",
  status: "queued",
  start_fen: START,
  white: "Morphy",
  black: "Allies",
  result: "*",
  depth: 18,
  method: "lichess-v1",
  done_plies: 0,
  total_plies: 4,
  plies: [],
  summary: { white: side(null), black: side(null), key_moments: [] },
  created_at: "2026-12-07T00:00:00Z",
};
const done: Review = {
  ...queued,
  status: "done",
  done_plies: 4,
  plies: [ply(1, "book"), ply(2, "book"), ply(3, "mistake"), ply(4, "best")],
  summary: { white: side(84.4), black: side(75.8), key_moments: [3] },
};

async function* events(list: ReviewEvent[], then?: unknown): AsyncGenerator<ReviewEvent> {
  for (const e of list) yield e;
  if (then) throw then;
}

const renderReview = () =>
  render(
    <MemoryRouter initialEntries={[{ pathname: "/review", state: { pgn: PGN } }]}>
      <Routes>
        <Route path="/review" element={<ReviewPage />} />
      </Routes>
    </MemoryRouter>,
  );

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("the Review page", () => {
  it("opens on the start position with the paste box beside it, as Analysis does", () => {
    render(
      <MemoryRouter initialEntries={["/review"]}>
        <Routes>
          <Route path="/review" element={<ReviewPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByRole("group", { name: /^Board, White to move/ })).toBeTruthy();
    expect(screen.getByLabelText(/A PGN from anywhere/)).toBeTruthy();
    expect(create).not.toHaveBeenCalled();
  });

  it("fills in, then shows both accuracies, the classes and the key moment", async () => {
    create.mockResolvedValue(queued);
    follow.mockReturnValue(
      events([
        { event: "ply", ply: ply(1, "book") },
        { event: "done", review: done },
      ]),
    );
    renderReview();
    expect(await screen.findByText("84.4")).toBeTruthy();
    expect(screen.getByText("75.8")).toBeTruthy();
    expect(create).toHaveBeenCalledWith(expect.stringContaining("1. e4 e5 2. Qh5 Nc6"));
    // The key moment goes to the move: its class, the best move instead.
    fireEvent.click(screen.getByRole("button", { name: /2\. Qh5/ }));
    expect(screen.getByText(/Mistake · 2\. Qh5/)).toBeTruthy();
    expect(screen.getByText("2. Nf3")).toBeTruthy();
    expect(screen.getAllByRole("img", { name: "Mistake" }).length).toBeGreaterThan(0);
  });

  it("stops a live review and offers to resume it", async () => {
    create.mockResolvedValue(queued);
    let finish: (r: Review) => void = () => {};
    follow.mockImplementation(async function* () {
      yield { event: "ply", ply: ply(1, "book") };
      yield { event: "done", review: await new Promise<Review>((r) => (finish = r)) };
    });
    cancel.mockResolvedValue();
    renderReview();
    fireEvent.click(await screen.findByRole("button", { name: "Stop" }));
    expect(cancel).toHaveBeenCalledWith("r1");
    finish({ ...queued, status: "cancelled", done_plies: 1, plies: [ply(1, "book")] });
    expect(await screen.findByText("Stopped after 1 of 4 moves.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Resume" })).toBeTruthy();
  });

  it("says it needs a connection when the server cannot be reached", async () => {
    create.mockRejectedValue({ kind: "offline" });
    renderReview();
    expect(await screen.findByText(/Needs connection/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });
});
