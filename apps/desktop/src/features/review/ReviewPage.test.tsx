// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Review, ReviewCoach, ReviewEvent, ReviewPly, ReviewSide } from "../../api/review";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
const { create, follow, cancel, coach } = vi.hoisted(() => ({
  create: vi.fn<(pgn: string) => Promise<Review>>(),
  follow: vi.fn<(id: string, signal?: AbortSignal) => AsyncGenerator<ReviewEvent>>(),
  cancel: vi.fn<(id: string) => Promise<void>>(),
  coach: vi.fn<(id: string, name: string, piece: string, side?: string) => Promise<ReviewCoach>>(),
}));
vi.mock("../../api", () => ({ review: { create, follow, cancel, coach }, games: { get: vi.fn() } }));
vi.mock("../profile/myGames", () => ({ useMyGames: () => ({ list: [], loading: false }) }));
const { reviewLocally } = vi.hoisted(() => ({ reviewLocally: vi.fn() }));
vi.mock("./localReview", () => ({ reviewLocally }));

import { MemoryRouter, Route, Routes } from "react-router";
import { useSettings } from "../../db/settings";
import { ReviewPage } from "./ReviewPage";
import { reviewActions, useReview } from "./reviewStore";

const PGN = '[White "Morphy"]\n[Black "Allies"]\n\n1. e4 e5 2. Qh5 Nc6 *';
const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

const ply = (n: number, cls: ReviewPly["class"]): ReviewPly => ({
  ply: n,
  color: n % 2 ? "w" : "b",
  san: ["e4", "e5", "Qh5", "Nc6"][n - 1],
  uci: ["e2e4", "e7e5", "d1h5", "b8c6"][n - 1],
  class: cls,
  phase: "opening",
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
  phases: { opening: accuracy, middlegame: null, endgame: null },
});
const queued: Review = {
  id: "r1",
  key: "k",
  status: "queued",
  start_fen: START,
  white: "Morphy",
  black: "Allies",
  game_id: null,
  white_elo: null,
  black_elo: null,
  speed: null,
  played_at: null,
  result: "*",
  depth: 18,
  method: "default-v1",
  done_plies: 0,
  total_plies: 4,
  plies: [],
  summary: { white: side(null), black: side(null), key_moments: [], opening: null },
  created_at: "2026-12-07T00:00:00Z",
};
const done: Review = {
  ...queued,
  status: "done",
  done_plies: 4,
  plies: [ply(1, "book"), ply(2, "book"), ply(3, "mistake"), ply(4, "best")],
  summary: { white: side(84.4), black: side(75.8), key_moments: [3], opening: null },
};

async function* events(list: ReviewEvent[], then?: unknown): AsyncGenerator<ReviewEvent> {
  for (const e of list) yield e;
  if (then) throw then;
}

const renderReview = (state: { pgn: string } | null = { pgn: PGN }) =>
  render(
    <MemoryRouter initialEntries={[{ pathname: "/review", state }]}>
      <Routes>
        <Route path="/review" element={<ReviewPage />} />
      </Routes>
    </MemoryRouter>,
  );

afterEach(() => {
  cleanup();
  reviewActions.clear();
  vi.clearAllMocks();
  useSettings.setState({ coachOn: true, coachName: null, coachPiece: "rook", coachSpeaks: "all" });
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
    expect(screen.getByLabelText(/A game from anywhere/)).toBeTruthy();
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
    expect((await screen.findAllByText("84.4")).length).toBeGreaterThan(0);
    expect(screen.getAllByText("75.8").length).toBeGreaterThan(0);
    expect(create).toHaveBeenCalledWith(expect.stringContaining("1. e4 e5 2. Qh5 Nc6"), undefined);
    // The key moment goes to the move: its class, and the best move instead.
    fireEvent.click(screen.getByRole("button", { name: /2\. Qh5/ }));
    expect(screen.getByText(/2\. Qh5 is a mistake/)).toBeTruthy();
    expect(screen.getByText("2. Nf3")).toBeTruthy();
    expect(screen.getAllByRole("img", { name: "Mistake" }).length).toBeGreaterThan(0);
    // Remembered, so game lists can show the accuracies.
    expect(useSettings.getState().reviewed["key:k"]).toEqual({ id: "r1", white: 84.4, black: 75.8 });
  });

  it("goes to the moves of a class from the report's counts", async () => {
    create.mockResolvedValue(queued);
    follow.mockReturnValue(events([{ event: "done", review: done }]));
    renderReview();
    fireEvent.click(await screen.findByRole("button", { name: "Morphy: 1 Mistake, go to the next" }));
    expect(screen.getByText(/2\. Qh5 is a mistake/)).toBeTruthy();
    // The class name steps through both sides' moves of it, then back to the first.
    reviewActions.show("report");
    fireEvent.click(await screen.findByRole("button", { name: "Book" }));
    expect(useReview.getState().cursor).toBe(1);
    reviewActions.show("report");
    fireEvent.click(await screen.findByRole("button", { name: "Book" }));
    expect(useReview.getState().cursor).toBe(2);
    reviewActions.show("report");
    fireEvent.click(await screen.findByRole("button", { name: "Book" }));
    expect(useReview.getState().cursor).toBe(1);
  });

  it("keeps the review when the page is left and opened again", async () => {
    create.mockResolvedValue(queued);
    follow.mockReturnValue(events([{ event: "done", review: done }]));
    renderReview();
    expect((await screen.findAllByText("84.4")).length).toBeGreaterThan(0);
    cleanup();
    renderReview(null);
    expect(screen.getAllByText("84.4").length).toBeGreaterThan(0);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("reviews the moves played from a position (FEN)", async () => {
    create.mockResolvedValue(queued);
    follow.mockReturnValue(events([]));
    renderReview(null);
    fireEvent.click(screen.getByRole("tab", { name: "FEN" }));
    fireEvent.change(screen.getByLabelText(/The position the game started from/), {
      target: { value: "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1" },
    });
    fireEvent.change(screen.getByLabelText(/The moves played from it/), { target: { value: "e4 Kd7" } });
    fireEvent.click(screen.getByRole("button", { name: "Review these moves" }));
    expect(create).toHaveBeenCalledWith(expect.stringContaining('[FEN "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1"]'), undefined);
    expect(useReview.getState().game?.plies.map((p) => p.san)).toEqual(["e4", "Kd7"]);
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
    expect(await screen.findByText("Stopped after 1 of 4 half-moves.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Resume" })).toBeTruthy();
  });

  it("reviews on this computer when the review server cannot be reached", async () => {
    for (const unreachable of [{ kind: "offline" }, { kind: "problem", status: 502, title: "Bad Gateway" }]) {
      create.mockRejectedValue(unreachable);
      reviewLocally.mockResolvedValue({ ...done, id: "local" });
      renderReview();
      expect(await screen.findByText(/Reviewed on this computer/)).toBeTruthy();
      expect(screen.getAllByText("84.4").length).toBeGreaterThan(0);
      expect(screen.getByRole("button", { name: "Try the server again" })).toBeTruthy();
      cleanup();
      reviewActions.clear();
    }
  });

  it("reviews locally with the result the server would get: the board's when the tag is missing", async () => {
    create.mockRejectedValue({ kind: "offline" });
    reviewLocally.mockResolvedValue({ ...done, id: "local" });
    renderReview({ pgn: "1. Nf3 Nf6 2. Ng1 Ng8 3. Nf3 Nf6 4. Ng1 Ng8" });
    expect(await screen.findByText(/Reviewed on this computer/)).toBeTruthy();
    expect(reviewLocally.mock.calls[0][1]).toBe("1/2-1/2");
  });

  it("does not review locally when the server refuses the game", async () => {
    create.mockRejectedValue({ kind: "problem", status: 422, title: "Unprocessable", detail: "Not a game" });
    renderReview();
    expect(await screen.findByText(/The review stopped/)).toBeTruthy();
    expect(reviewLocally).not.toHaveBeenCalled();
  });

  it("says it needs a connection when neither the server nor this computer can review", async () => {
    create.mockRejectedValue({ kind: "offline" });
    reviewLocally.mockRejectedValue({ kind: "offline" });
    renderReview();
    expect(await screen.findByText(/Needs connection/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });
});

describe("the coach on the Review page", () => {
  const lines: ReviewCoach = {
    name: "Monty",
    piece: "rook",
    intro: "Monty at your service. Here are the key moments, one by one.",
    lines: [{ ply: 3, class: "mistake", mine: null, text: "White's 2. Qh5 is a mistake. 2. Nf3 was the move." }],
  };
  const finished = () => {
    create.mockResolvedValue(done);
    follow.mockReturnValue(events([{ event: "done", review: done }]));
  };

  it("speaks on a key moment in place of the verdict line, and hides until shown again", async () => {
    useSettings.setState({ coachName: "Monty", coachPiece: "rook" });
    coach.mockResolvedValue(lines);
    finished();
    renderReview();
    fireEvent.click(await screen.findByRole("button", { name: /2\. Qh5/ }));
    expect(await screen.findByText(lines.lines[0].text)).toBeTruthy();
    expect(screen.getByText("Monty says")).toBeTruthy();
    expect(screen.queryByText(/2\. Qh5 is a mistake$/)).toBeNull();
    expect(coach).toHaveBeenCalledWith("r1", "Monty", "rook", undefined);

    fireEvent.click(screen.getByRole("button", { name: "Hide" }));
    expect(useSettings.getState().coachOn).toBe(false);
    expect(screen.getByText(/2\. Qh5 is a mistake/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Show the coach" }));
    expect(await screen.findByText(lines.lines[0].text)).toBeTruthy();
  });

  it("names the player's side when the game is theirs, and keeps quiet where the player chose", async () => {
    useSettings.setState({ coachName: "Monty", myNames: ["allies"], coachSpeaks: "mine" });
    coach.mockResolvedValue({ ...lines, lines: [{ ...lines.lines[0], mine: false }] });
    finished();
    renderReview();
    fireEvent.click(await screen.findByRole("button", { name: /2\. Qh5/ }));
    await vi.waitFor(() => expect(coach).toHaveBeenCalledWith("r1", "Monty", "rook", "b"));
    expect(screen.getByText(/2\. Qh5 is a mistake/)).toBeTruthy();
    useSettings.setState({ myNames: [] });
  });

  it("asks for a piece and a name the first time it would speak; Not now makes it the bear called Coach", async () => {
    finished();
    renderReview();
    fireEvent.click(await screen.findByRole("button", { name: /2\. Qh5/ }));
    expect(screen.getByText(/Pick who I am, then give me a name/)).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "Pawn" }));
    fireEvent.change(screen.getByLabelText("Its name"), { target: { value: "Pip" } });
    fireEvent.click(screen.getByRole("button", { name: "Call it Pip" }));
    expect(useSettings.getState()).toMatchObject({ coachPiece: "pawn", coachName: "Pip" });

    useSettings.setState({ coachName: null, coachPiece: "rook" });
    fireEvent.click(await screen.findByRole("button", { name: "Not now" }));
    expect(useSettings.getState()).toMatchObject({ coachPiece: "rook", coachName: "Coach" });
  });

  it("stays hidden, with no error, on a review made on this computer", async () => {
    useSettings.setState({ coachName: "Monty" });
    create.mockRejectedValue({ kind: "offline" });
    reviewLocally.mockResolvedValue({ ...done, id: "local" });
    renderReview();
    expect(await screen.findByText(/Reviewed on this computer/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /2\. Qh5/ }));
    expect(screen.getByText(/2\. Qh5 is a mistake/)).toBeTruthy();
    expect(screen.queryByText("Monty says")).toBeNull();
    expect(screen.queryByText(/Pick who I am/)).toBeNull();
    expect(coach).not.toHaveBeenCalled();
  });
});
