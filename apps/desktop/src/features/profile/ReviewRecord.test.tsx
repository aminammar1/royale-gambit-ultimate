// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
const { stats } = vi.hoisted(() => ({ stats: vi.fn() }));
vi.mock("../../api", () => ({ review: { stats } }));

import type { ReviewStats } from "../../api/review";
import { useSession } from "../../api/auth/session";
import { ReviewRecord } from "./ReviewRecord";

const SOME: ReviewStats = {
  games: 2,
  accuracy: 81.4,
  game_rating: 1550,
  white: { games: 1, accuracy: 85.2 },
  black: { games: 1, accuracy: 77.6 },
  speeds: { blitz: { games: 2, accuracy: 81.4 } },
  phases: { opening: 92.1, middlegame: 74.3, endgame: null },
  counts: { brilliant: 1, blunder: 3, best: 20 },
  openings: [{ eco: "C50", name: "Italian Game", games: 2, accuracy: 81.4, score: 0.75 }],
  recent: [
    {
      id: "a",
      key: "ka",
      color: "w",
      opponent: "X",
      result: "1-0",
      accuracy: 85.2,
      opponent_accuracy: 70,
      game_rating: 1600,
      speed: "blitz",
      played_at: null,
      counts: {},
    },
    {
      id: "b",
      key: "kb",
      color: "b",
      opponent: "Y",
      result: "1/2-1/2",
      accuracy: 77.6,
      opponent_accuracy: 80,
      game_rating: 1500,
      speed: "blitz",
      played_at: null,
      counts: {},
    },
  ],
};

afterEach(() => {
  cleanup();
  useSession.setState({ status: "loading" });
  vi.clearAllMocks();
});

const show = () =>
  render(
    <MemoryRouter>
      <ReviewRecord names={["me"]} unreviewed={[]} />
    </MemoryRouter>,
  );

describe("the Profile's review figures", () => {
  it("sums up the reviewed games, signed in", async () => {
    useSession.setState({ status: "signedIn" });
    stats.mockResolvedValue(SOME);
    show();
    await waitFor(() => expect(screen.getByText("2 reviewed games")).toBeTruthy());
    expect(stats).toHaveBeenCalledWith(["me"], 30);
    expect(screen.getByText("1550")).toBeTruthy();
    expect(screen.getByText("92.1")).toBeTruthy(); // the opening phase
    expect(screen.getByText("Italian Game")).toBeTruthy();
    expect(screen.getByText("1.5")).toBeTruthy(); // 3 blunders in 2 games
    expect(screen.getByRole("img", { name: /Accuracy over your last 2 reviewed games/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Every game reviewed" })).toHaveProperty("disabled", true);
  });

  it("asks a guest to sign in, and asks the server nothing", () => {
    show();
    expect(screen.getByText(/to keep your reviews/)).toBeTruthy();
    expect(stats).not.toHaveBeenCalled();
  });
});
