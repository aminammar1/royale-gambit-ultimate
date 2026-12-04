// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke }));

import { MemoryRouter } from "react-router";
import { useSession } from "../../api/auth/session";
import { useProfile } from "../../db/profile";
import { useSettings } from "../../db/settings";
import { ProfilePage } from "./ProfilePage";

const pgn = (white: string, black: string, result: string, moves: string) =>
  `[White "${white}"]\n[Black "${black}"]\n[BlackElo "1620"]\n[WhiteElo "1480"]\n\n${moves} ${result}`;

beforeEach(() => {
  invoke.mockReset();
  invoke.mockImplementation(async (cmd: string, args?: { name?: string }) =>
    cmd === "game_list" && args?.name === "kingside_tal"
      ? [
          {
            id: 2,
            pgn: pgn("Zoé", "kingside_tal", "0-1", "1. f3 e5 2. g4 Qh4#"),
            result: "0-1",
            reason: "checkmate",
            timeControl: "600+0",
            playedAt: Date.parse("2026-11-23T12:00:00"),
            white: "Zoé",
            black: "kingside_tal",
          },
          {
            id: 1,
            pgn: pgn("Zoé", "kingside_tal", "1-0", "1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7#"),
            result: "1-0",
            reason: "checkmate",
            timeControl: "600+0",
            playedAt: Date.parse("2026-11-21T12:00:00"),
            white: "Zoé",
            black: "kingside_tal",
          },
        ]
      : undefined,
  );
  useSession.setState({ status: "guest", account: undefined });
  useSettings.setState({ myNames: [] });
  useProfile.setState({
    status: "registered",
    card: {
      cardNo: "000215",
      username: "kingside_tal",
      country: "CU",
      registeredAt: Date.parse("2026-11-01"),
      ownerId: null,
      ownerLabel: null,
      updatedAt: 1,
      synced: false,
    },
  });
});
afterEach(cleanup);

describe("the Profile page", () => {
  it("prints the card's own local games, newest first, with the tally and notes", async () => {
    render(
      <MemoryRouter>
        <ProfilePage />
      </MemoryRouter>,
    );
    expect(screen.getByRole("heading", { level: 1, name: "kingside_tal" })).toBeTruthy();
    await waitFor(() => expect(screen.getByText("W 1 · D 0 · L 1")).toBeTruthy());
    expect(invoke).toHaveBeenCalledWith("game_list", { name: "kingside_tal" });
    expect(screen.getByText("50.0%")).toBeTruthy();
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows.map((r) => r.querySelector("td")?.textContent)).toEqual(["23 Nov", "21 Nov"]);
    expect(screen.getByText("23 Nov · 2... Qh4# (1480)")).toBeTruthy(); // the win, as Black, against White's 1480
    expect(screen.getByText(/Sign in to keep one/)).toBeTruthy();
  });
});
