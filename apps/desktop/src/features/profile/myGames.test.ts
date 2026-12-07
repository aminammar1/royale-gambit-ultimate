import { describe, expect, it } from "vitest";
import type { GameSummary, PlayerStats } from "../../api";
import type { LocalGame } from "../../db/games";
import { bestWin, favouriteOpening, fromImported, fromLocal, importedTally, moveLabel, tally, type MyGame } from "./myGames";

/** A local game that must count, for tests that build on it. */
const mine = (over: Partial<LocalGame> = {}): MyGame => {
  const g = fromLocal(local(over), "amine");
  if (!g) throw new Error("not the player's game");
  return g;
};

const local = (over: Partial<LocalGame>): LocalGame => ({
  id: 1,
  pgn: '[White "Amine"]\n[Black "Zoé"]\n[BlackElo "1620"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0',
  result: "1-0",
  reason: "checkmate",
  timeControl: "600+0",
  playedAt: 1000,
  white: "Amine",
  black: "Zoé",
  ...over,
});

const imported = (over: Partial<GameSummary>): GameSummary => ({
  id: "0193f5c4-0000-7000-8000-000000000001",
  source: "chesscom",
  variant: "standard",
  white: "kingside_tal",
  black: "Hikaru",
  white_elo: 1540,
  black_elo: 3200,
  result: "0-1",
  played_at: "2026-11-23T10:00:00Z",
  eco: "B90",
  opening: "Sicilian Defense: Najdorf Variation",
  ply_count: 60,
  first_moves: "1. e4 c5",
  created_at: "2026-11-24T10:00:00Z",
  ...over,
});

describe("the player's own games", () => {
  it("counts a local game only when the card's name sat at it, from that side", () => {
    expect(fromLocal(local({}), "someone else")).toBeUndefined();
    const g = fromLocal(local({}), "  AMINE ");
    expect(g).toMatchObject({ side: "w", opponent: "Zoé", opponentRating: 1620, outcome: "win", lastMove: "4. Qxf7#" });
    expect(g?.open).toEqual({ pgn: local({}).pgn });
    expect(fromLocal(local({ white: "Zoé", black: "Amine", result: "1-0" }), "amine")?.outcome).toBe("loss");
    expect(fromLocal(local({ black: null, result: "1/2-1/2" }), "amine")).toMatchObject({
      opponent: "Guest",
      outcome: "draw",
    });
  });

  it("counts an import only under a marked name; never chess960 or unfinished games", () => {
    expect(fromImported(imported({}), ["Magnus"])).toBeUndefined();
    expect(fromImported(imported({}), ["Kingside_Tal"])).toMatchObject({
      side: "w",
      opponent: "Hikaru",
      opponentRating: 3200,
      outcome: "loss",
      open: { id: imported({}).id },
    });
    expect(fromImported(imported({ variant: "chess960" }), ["kingside_tal"])).toBeUndefined();
    expect(fromImported(imported({ result: "*" }), ["kingside_tal"])).toBeUndefined();
  });

  it("writes the last move as a score sheet does", () => {
    expect(moveLabel([])).toBeUndefined();
    expect(moveLabel(["e4", "e5", "Qh5"])).toBe("2. Qh5");
    expect(moveLabel(["e4", "e5"])).toBe("1... e5");
  });

  const stats = (over: Partial<PlayerStats>): PlayerStats => ({
    player: "kingside_tal",
    games: 6,
    rating: 1540,
    fide_id: null,
    chesscom: "kingside_tal",
    as_white: { wins: 2, draws: 1, losses: 0, unfinished: 0 },
    as_black: { wins: 1, draws: 0, losses: 2, unfinished: 1 },
    openings: [],
    openings_white: [{ eco: "C95", opening: "Ruy Lopez: Breyer", games: 3, wins: 2, draws: 1, losses: 0 }],
    openings_black: [
      { eco: "B90", opening: "Sicilian Defense: Najdorf Variation", games: 2, wins: 0, draws: 0, losses: 2 },
    ],
    ...over,
  });

  it("adds every import of every name to the tally, unfinished left out", () => {
    expect(importedTally([stats({}), stats({})])).toEqual({ wins: 6, draws: 2, losses: 4 });
    const games = [mine(), mine({ result: "1/2-1/2" })];
    expect(tally(games)).toEqual({ wins: 1, draws: 1, losses: 0 });
  });

  it("finds the favourite opening by family and side, local and imported together", () => {
    expect(favouriteOpening([], [stats({})])).toEqual({ family: "Ruy Lopez", side: "w" });
    const sicilians = Array.from({ length: 4 }, () => ({
      ...mine(),
      side: "b" as const,
      opening: "Sicilian Defense: Dragon Variation",
    }));
    expect(favouriteOpening(sicilians, [stats({})])).toEqual({ family: "Sicilian Defense", side: "b" });
    expect(favouriteOpening([], [])).toBeUndefined();
  });

  it("names the best win: the strongest opponent beaten, the newest of equals", () => {
    const a = { ...mine(), key: "a", opponentRating: 1600, playedAt: 1 };
    const b = { ...a, key: "b", opponentRating: 1700, playedAt: 2 };
    const c = { ...a, key: "c", opponentRating: 1700, playedAt: 3 };
    const lost = { ...a, key: "d", opponentRating: 2500, outcome: "loss" as const };
    expect(bestWin([a, b, c, lost])?.key).toBe("c");
    expect(bestWin([lost])).toBeUndefined();
  });
});
