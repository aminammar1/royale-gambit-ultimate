import { describe, expect, it } from "vitest";
import type { GameSummary, ImportJob } from "../../api";
import {
  countLabel,
  ratingsLabel,
  importShare,
  cardDate,
  creditLine,
  cardName,
  fideName,
  playersLike,
  sideOf,
  sinceDay,
  movesLabel,
  progressLine,
  resultLabel,
  sizeLabel,
} from "./format";

const card = (white: string, black: string): GameSummary =>
  ({
    id: "x",
    source: "lichess",
    white,
    black,
    result: "1-0",
    ply_count: 41,
    first_moves: "",
    created_at: "2026-11-01T00:00:00Z",
  }) as GameSummary;

describe("an index card's lines", () => {
  it("dates a game as the board does, the year only when it is not this one", () => {
    const now = new Date("2026-11-28T12:00:00Z");
    expect(cardDate("2026-11-17T19:54:01Z", now)).toBe("17 NOV");
    expect(cardDate("2024-03-05T18:04:22Z", now)).toBe("5 MAR 2024");
    expect(cardDate(null, now)).toBe("Undated");
  });

  it("counts moves, not half-moves", () => {
    expect(movesLabel(81)).toBe("41 moves");
    expect(movesLabel(2)).toBe("1 move");
    expect(movesLabel(0)).toBe("No moves");
  });

  it("sets results as printed: an en dash, and a half for a draw", () => {
    expect(resultLabel("1-0")).toBe("1–0");
    expect(resultLabel("1/2-1/2")).toBe("½–½");
    expect(resultLabel("*")).toBe("*");
  });
});

describe("the players a search names", () => {
  it("those whose name holds the words, any case, most games first", () => {
    const found = [card("kingside_tal", "Guest"), card("Guest", "kingside_tal"), card("King", "other")];
    expect(playersLike(found, "kin")).toEqual(["kingside_tal", "King"]);
    expect(playersLike(found, "KINGSIDE_TAL")).toEqual(["kingside_tal"]);
  });

  it("no more than asked", () => {
    expect(playersLike([card("ab", "abc"), card("abcd", "abcde")], "ab", 2)).toHaveLength(2);
  });

  it("nobody for no words, opening words or nothing found", () => {
    expect(playersLike([card("a", "b")], "")).toEqual([]);
    expect(playersLike([card("a", "b"), card("a", "c")], "sicilian")).toEqual([]);
    expect(playersLike([], "tal")).toEqual([]);
  });
});

describe("an import in one line", () => {
  const job = (status: ImportJob["status"], saved: number, duplicates: number, error?: string): ImportJob => ({
    id: "j",
    site: "lichess",
    username: "DrNykterstein",
    max_games: 2000,
    status,
    fetched: saved + duplicates,
    saved,
    duplicates,
    error,
    waiting: false,
    created_at: "2026-11-28T10:00:00Z",
  });

  it("says what it is doing, then what it filed", () => {
    expect(progressLine(job("queued", 0, 0))).toBe("Waiting to read DrNykterstein on Lichess…");
    expect(progressLine(job("running", 118, 2))).toBe(
      "Reading DrNykterstein on Lichess: 120 games read (118 new, 2 already here)…",
    );
    expect(progressLine(job("done", 300, 0))).toBe("Filed 300 new games from DrNykterstein on Lichess.");
    expect(progressLine({ ...job("done", 300, 0), from_year: 2023, to_year: 2024 })).toBe(
      "Filed 300 new games from DrNykterstein on Lichess from 2023 to 2024.",
    );
    expect(progressLine(job("done", 0, 300))).toBe(
      "Nothing new from DrNykterstein on Lichess: all 300 games are already here.",
    );
    expect(progressLine(job("failed", 0, 0, "No player named DrNykterstein on Lichess."))).toBe(
      "No player named DrNykterstein on Lichess.",
    );
  });
});

describe("an import that found nothing, and one over the board", () => {
  const base: ImportJob = {
    id: "j",
    site: "lichess",
    username: "MagnusCarlsen",
    max_games: 2000,
    status: "done",
    fetched: 0,
    saved: 0,
    duplicates: 0,
    waiting: false,
    created_at: "2026-11-30T10:00:00Z",
  };

  it("says the site has no games, not that they are all here", () => {
    expect(progressLine(base)).toBe("Lichess has no games for MagnusCarlsen.");
  });

  it("names the FIDE player", () => {
    const otb: ImportJob = { ...base, site: "otb", username: "1503014", player: "Carlsen, Magnus" };
    expect(progressLine({ ...otb, status: "running", fetched: 12, saved: 12 })).toBe(
      "Reading Magnus Carlsen's tournament games: 12 games read (12 new)…",
    );
    expect(progressLine(otb)).toBe(
      "No finished games of Magnus Carlsen in the tournaments Lichess broadcasts. Lichess's broadcasts begin about 2020; for older games, file a PGN.",
    );
    expect(progressLine({ ...otb, from_year: 2018, to_year: 2019, to_search: 40 })).toBe(
      "No finished games of Magnus Carlsen in the tournaments Lichess broadcasts from 2018 to 2019 (40 searched). Lichess's broadcasts begin about 2020; for older games, file a PGN.",
    );
    expect(progressLine({ ...otb, fetched: 60, saved: 60, to_search: 24, from_year: 2024 })).toBe(
      "Filed 60 new games from Magnus Carlsen's tournament games since 2024, from 24 tournaments Lichess broadcast. Broadcasts begin about 2020: older games need a PGN file.",
    );
    expect(progressLine({ ...otb, player: null, status: "queued" })).toBe(
      "Waiting to read FIDE player 1503014's tournament games…",
    );
  });
});

describe("the catalogue's count and a card's ratings", () => {
  it("says how many match, and how many of them are shown", () => {
    expect(countLabel(30, 1284)).toBe("30 of 1,284 cards");
    expect(countLabel(7, 7)).toBe("7 cards");
    expect(countLabel(1, 1)).toBe("1 card");
    expect(countLabel(0, 0)).toBe("0 cards");
  });

  it("prints White's rating first, and leaves the line empty when neither is known", () => {
    expect(ratingsLabel({ white_elo: 2882, black_elo: 2805 })).toBe("2882 – 2805");
    expect(ratingsLabel({ white_elo: 2000, black_elo: null })).toBe("2000 – ?");
    expect(ratingsLabel({ white_elo: null, black_elo: null })).toBe("");
  });
});

describe("small print", () => {
  it("prints sizes as people read them", () => {
    expect(sizeLabel(512)).toBe("512 bytes");
    expect(sizeLabel(840 * 1024)).toBe("840 KB");
    expect(sizeLabel(3.24 * 1024 * 1024)).toBe("3.2 MB");
    expect(sizeLabel(42 * 1024 * 1024)).toBe("42 MB");
  });

  it("turns FIDE's Surname, Given into the name people say", () => {
    expect(fideName("Carlsen, Magnus")).toBe("Magnus Carlsen");
    expect(fideName("Gukesh D")).toBe("Gukesh D");
    expect(cardName("Nepomniachtchi, Ian")).toBe("Nepomniachtchi");
    expect(cardName("DrNykterstein")).toBe("DrNykterstein");
  });
});

describe("photo credits", () => {
  it("keep the licence's name, not its address", () => {
    expect(
      creditLine("Frans Peeters, CC BY-SA 2.0 <https://creativecommons.org/licenses/by-sa/2.0>, via Wikimedia Commons"),
    ).toBe("Frans Peeters, CC BY-SA 2.0, via Wikimedia Commons");
    expect(creditLine("Brigham Aldrich")).toBe("Brigham Aldrich");
  });
});

describe("an import under way", () => {
  const otb: ImportJob = {
    id: "j",
    site: "otb",
    username: "1503014",
    player: "Carlsen, Magnus",
    max_games: 2000,
    status: "running",
    fetched: 12,
    saved: 12,
    duplicates: 0,
    waiting: false,
    searched: 37,
    to_search: 96,
    created_at: "2026-11-30T10:00:00Z",
  };

  it("says it waits its turn", () => {
    expect(progressLine({ ...otb, waiting: true })).toBe(
      "Waiting for another Lichess import to finish, then Magnus Carlsen's tournament games…",
    );
    expect(importShare({ ...otb, waiting: true })).toBeUndefined();
  });

  it("counts the tournaments searched", () => {
    expect(progressLine(otb)).toBe(
      "Reading Magnus Carlsen's tournament games: 37 of 96 tournaments found so far, 12 games read (12 new)…",
    );
    expect(importShare(otb)).toBeCloseTo(37 / 96);
    // Every tournament found is read, but the search goes on: no full bar while it is not done.
    const searching = { ...otb, searched: 96, fetched: 40, saved: 10, duplicates: 30 };
    expect(progressLine(searching)).toBe(
      "Reading Magnus Carlsen's tournament games: 96 tournaments read, looking for more; 40 games read (10 new, 30 already here)…",
    );
    expect(importShare(searching)).toBeUndefined();
    expect(importShare({ ...otb, site: "lichess", searched: null, to_search: null })).toBeUndefined();
    expect(importShare({ ...otb, status: "done" })).toBe(1);
  });
});

describe("a game from a player's side", () => {
  const g = (result: string, white_elo?: number, black_elo?: number) =>
    ({ ...card("Tal", "Botvinnik"), result, white_elo, black_elo }) as GameSummary;

  it("names the opponent, the colour and the outcome, any case", () => {
    expect(sideOf(g("1-0", 2700, 2650), "TAL")).toEqual({
      color: "White",
      opponent: "Botvinnik",
      outcome: "Won",
      ratings: "2700 vs 2650",
    });
    expect(sideOf(g("1-0"), "botvinnik")).toMatchObject({
      color: "Black",
      opponent: "Tal",
      outcome: "Lost",
      ratings: "",
    });
    expect(sideOf(g("1/2-1/2"), "Tal")?.outcome).toBe("Drawn");
    expect(sideOf(g("*"), "Tal")?.outcome).toBe("Unfinished");
  });

  it("prints the player's rating first, and ? for one not known", () => {
    expect(sideOf(g("0-1", undefined, 2650), "Botvinnik")?.ratings).toBe("2650 vs ?");
  });

  it("is nothing when the player is not in the game", () => {
    expect(sideOf(g("1-0"), "Smyslov")).toBeUndefined();
  });
});

describe("sinceDay", () => {
  it("counts today as the first of the days", () => {
    const today = new Date(Date.UTC(2026, 2, 3, 15, 0));
    expect(sinceDay(1, today)).toBe("2026-03-03");
    expect(sinceDay(7, today)).toBe("2026-02-25");
    expect(sinceDay(365, today)).toBe("2025-03-04");
  });
  it("counts the day in UTC, as the cards and the server do", () => {
    // 23:30 on 2 March in New York is already 3 March in UTC.
    expect(sinceDay(1, new Date(Date.UTC(2026, 2, 3, 4, 30)))).toBe("2026-03-03");
  });
});
