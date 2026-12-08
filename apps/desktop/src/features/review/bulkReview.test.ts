// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
const { create, summaries, get } = vi.hoisted(() => ({ create: vi.fn(), summaries: vi.fn(), get: vi.fn() }));
vi.mock("../../api", () => ({ review: { create, summaries }, games: { get } }));

import { DEFAULTS, useSettings } from "../../db/settings";
import type { MyGame } from "../profile/myGames";
import { BATCH, bulkReview, useBulkReview } from "./bulkReview";
import { reviewPgn } from "./reviewStore";
import { load } from "../../chess/game";

const game = (key: string, playedAt: number, open: MyGame["open"]): MyGame => ({
  key,
  playedAt,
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
  useBulkReview.setState({ waiting: {}, asked: 0, finished: 0, skipped: 0, error: undefined });
  vi.clearAllMocks();
});

describe("reviewing many games", () => {
  it("sends the newest first, skips what cannot be reviewed, and notes each review as it finishes", async () => {
    get.mockResolvedValue({ pgn: '[Result "0-1"]\n\n1. d4 d5 0-1' });
    create.mockImplementation((pgn: string) =>
      Promise.resolve({ id: pgn.includes("d4") ? "r-import" : "r-local", key: pgn.includes("d4") ? "kd" : "ke" }),
    );
    summaries.mockResolvedValue([{ id: "r-import", key: "kd", white: { accuracy: 80 }, black: { accuracy: 70 } }]);
    const games = [
      game("old", 1, { pgn: "1. e4 e5 *" }),
      game("new", 3, { id: "lib-9" }),
      game("empty", 2, { pgn: '[Event "x"]\n\n*' }),
    ];
    await bulkReview.start(games);

    expect(create.mock.calls.map(([pgn]) => (pgn as string).includes("d4"))).toEqual([true, false]);
    expect(create.mock.calls[0][0]).toContain('[Result "0-1"]'); // the result kept, not "*"
    const s = useBulkReview.getState();
    expect(s.asked).toBe(3);
    expect(s.skipped).toBe(1);
    await vi.waitFor(() => expect(useBulkReview.getState().finished).toBe(1));
    expect(Object.keys(useBulkReview.getState().waiting)).toEqual(["r-local"]);
    expect(useSettings.getState().reviewed["game:lib-9"]).toEqual({ id: "r-import", white: 80, black: 70 });
    expect(useSettings.getState().reviewed["key:kd"]).toBeDefined();
  });

  it("asks for a batch at most", async () => {
    create.mockImplementation(() => Promise.resolve({ id: crypto.randomUUID(), key: "k" }));
    summaries.mockResolvedValue([]);
    const many = Array.from({ length: BATCH + 5 }, (_, i) => game(`g${i}`, i, { pgn: "1. e4 e5 *" }));
    await bulkReview.start(many);
    expect(create).toHaveBeenCalledTimes(BATCH);
  });
});

describe("the game as reviewed", () => {
  it("keeps a resigned game's result", () => {
    const r = load('[White "A"]\n[Black "B"]\n[Result "1-0"]\n[WhiteElo "1500"]\n\n1. e4 e5 1-0');
    if (!r.ok) throw new Error(r.error);
    const pgn = reviewPgn(r.game);
    expect(pgn).toContain('[Result "1-0"]');
    expect(pgn).toContain('[WhiteElo "1500"]');
  });
});
