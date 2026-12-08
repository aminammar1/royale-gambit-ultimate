// @vitest-environment happy-dom
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
const { summaries, create, get } = vi.hoisted(() => ({ summaries: vi.fn(), create: vi.fn(), get: vi.fn() }));
vi.mock("../../api", () => ({ review: { summaries, create }, games: { get } }));

import { gameKey } from "../../api/review";
import { useSession } from "../../api/auth/session";
import { DEFAULTS, useSettings } from "../../db/settings";
import type { MyGame } from "../profile/myGames";
import { useAccuracies } from "./useAccuracies";

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const game = (key: string, open: MyGame["open"]): MyGame => ({
  key,
  playedAt: 0,
  side: "w",
  opponent: "x",
  outcome: "win",
  result: "1-0",
  source: "here",
  moves: 2,
  open,
});

afterEach(() => {
  useSettings.setState({ reviewed: DEFAULTS.reviewed });
  useSession.setState({ status: "loading" });
  vi.clearAllMocks();
});

describe("useAccuracies", () => {
  it("finds a game reviewed here: an import by its Library id, a played game by its moves", async () => {
    const k = await gameKey(START, ["e2e4", "e7e5"]);
    useSettings.setState({
      reviewed: {
        "game:lib-1": { id: "r1", white: 82.2, black: 79.3 },
        [`key:${k}`]: { id: "r2", white: 90, black: null },
      },
    });
    const list = [game("a", { id: "lib-1" }), game("b", { pgn: "1. e4 e5 *" }), game("c", { pgn: "1. d4 d5 *" })];
    const { result } = renderHook(() => useAccuracies(list));
    expect(result.current.get("a")).toEqual({ white: 82.2, black: 79.3 });
    await waitFor(() => expect(result.current.get("b")).toEqual({ white: 90, black: null }));
    expect(result.current.get("c")).toBeUndefined();
    expect(summaries).not.toHaveBeenCalled(); // a guest asks nobody
  });

  it("shows the review the account filed on an imported game, from any computer", () => {
    const list = [{ ...game("a", { id: "lib-2" }), review: { white: 77.1, black: 68.9 } }];
    const { result } = renderHook(() => useAccuracies(list));
    expect(result.current.get("a")).toEqual({ white: 77.1, black: 68.9 });
  });

  it("files on the account a Library game reviewed only on this computer, once", async () => {
    useSession.setState({ status: "signedIn" });
    useSettings.setState({ reviewed: { "game:lib-3": { id: "r3", white: 80, black: 70 } } });
    get.mockResolvedValue({ pgn: '[White "a"]\n[Black "b"]\n[Result "1-0"]\n\n1. e4 e5 1-0' });
    create.mockResolvedValue({});
    const list = [game("a", { id: "lib-3" }), { ...game("b", { id: "lib-4" }), review: { white: 1, black: 2 } }];
    const { rerender } = renderHook(() => useAccuracies(list));
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(create.mock.calls[0][1]).toBe("lib-3");
    expect(create.mock.calls[0][0]).toContain("1. e4 e5");
    rerender();
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("asks the server, signed in, for the games whose moves are at hand", async () => {
    useSession.setState({ status: "signedIn" });
    const k = await gameKey(START, ["d2d4", "d7d5"]);
    summaries.mockResolvedValue([{ key: k, white: { accuracy: 71.5 }, black: { accuracy: 64 } }]);
    const { result } = renderHook(() => useAccuracies([game("c", { pgn: "1. d4 d5 *" })]));
    await waitFor(() => expect(result.current.get("c")).toEqual({ white: 71.5, black: 64 }));
  });
});
