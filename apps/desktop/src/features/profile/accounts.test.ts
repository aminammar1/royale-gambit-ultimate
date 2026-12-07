import { describe, expect, it } from "vitest";
import type { MyGame } from "./myGames";
import { accountRows } from "./accounts";
import { accountKey, keyOfGame } from "./stats";

const at = (d: string) => new Date(`${d}T12:00:00`).getTime();
let n = 0;
const g = (over: Partial<MyGame>): MyGame => ({
  key: `g${++n}`,
  playedAt: at("2026-11-01"),
  side: "w",
  opponent: "someone",
  outcome: "win",
  result: "1-0",
  source: "lichess",
  account: "DrNyk",
  speed: "bullet",
  moves: 40,
  open: { id: `g${n}` },
  ...over,
});

const list: MyGame[] = [
  g({ rating: 3100 }),
  g({ rating: 3120, playedAt: at("2026-11-02"), outcome: "loss", result: "0-1" }),
  g({ source: "chesscom", account: "Hikaru", speed: "blitz", rating: 3300 }),
  g({ source: "chesscom", account: "Hikaru", speed: "blitz", rating: 3310, playedAt: at("2026-11-03") }),
  g({ source: "here", account: undefined, speed: "rapid", rating: 1500 }),
  g({ source: "pgn", account: undefined }),
];
const accounts = [
  { site: "lichess" as const, username: "DrNyk" },
  { site: "chesscom" as const, username: "Hikaru" },
];

describe("the player's accounts", () => {
  it("keys games by their account, never mixing the sites", () => {
    expect(list.map(keyOfGame)).toEqual([
      "lichess:drnyk",
      "lichess:drnyk",
      "chesscom:hikaru",
      "chesscom:hikaru",
      "here",
      "other",
    ]);
    expect(accountKey("lichess", "DrNyk")).toBe("lichess:drnyk");
  });

  it("takes each speed's rating from the site, rapid and classical too, and the score from the games", () => {
    const rows = accountRows(
      accounts,
      {
        "lichess:drnyk": {
          site: "lichess",
          username: "DrNyk",
          ratings: [
            { speed: "bullet", rating: 3201, games: 900, best: 3230, provisional: false },
            { speed: "classical", rating: 2500, games: 3, best: null, provisional: true },
            { speed: "chess960", rating: 2400, games: 12, best: 2450, provisional: false },
            { speed: "puzzle", rating: 2900, games: 50, best: 2950, provisional: false },
          ],
          history: [
            { speed: "bullet", points: [{ date: "2026-01-02", rating: 3230 }] },
            { speed: "puzzle", points: [{ date: "2026-03-01", rating: 2950 }] },
          ],
        },
      },
      list,
    );
    const [lichess, chesscom, here] = rows;
    expect(rows.map((r) => r.key)).toEqual(["lichess:drnyk", "chesscom:hikaru", "here"]);
    expect(lichess?.speeds.map((s) => [s.speed, s.rating, s.games, s.official])).toEqual([
      ["bullet", 3201, 900, true],
      ["classical", 2500, 3, true],
      ["chess960", 2400, 12, true],
      ["puzzle", 2900, 50, true],
    ]);
    // The site's puzzle rating, with its history: no games of it are filed here.
    expect(lichess?.speeds[3]?.points).toEqual([{ at: at("2026-03-01"), rating: 2950 }]);
    expect(lichess?.speeds[3]?.line.games).toBe(0);
    expect(lichess?.speeds[0]?.line).toMatchObject({ games: 2, wins: 1, losses: 1, score: 0.5 });
    expect(lichess?.speeds[0]?.points).toEqual([{ at: at("2026-01-02"), rating: 3230 }]);
    // Chess.com not answering: its ratings come from the games filed, marked as such.
    expect(chesscom?.speeds).toMatchObject([{ speed: "blitz", rating: 3310, best: 3310, games: 2, official: false }]);
    expect(chesscom?.speeds[0]?.points.map((p) => p.rating)).toEqual([3300, 3310]);
    expect(here?.speeds).toMatchObject([{ speed: "rapid", rating: 1500, games: 1 }]);
  });
});
