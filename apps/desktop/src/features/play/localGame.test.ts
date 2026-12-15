import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...args: unknown[]) => invoke(...args) }));

import { timeLeft } from "./clock";
import { fresh, localGame, usePlay } from "./localGame";

const TEN = { minutes: 10, increment: 0 };

/** Plays moves given as "e2e4", one second apart from `at`. */
function moves(list: string[], at = 1_000) {
  list.forEach((m, i) => {
    expect(localGame.move(m.slice(0, 2), m.slice(2, 4), m[4], at + i * 1_000), m).toBe(true);
  });
}

beforeEach(() => {
  invoke.mockReset();
  invoke.mockResolvedValue(1);
  usePlay.setState(fresh(TEN, 1, false), true);
});

describe("a local game", () => {
  it("White moves first, then Black, and an illegal move is refused", () => {
    moves(["e2e4", "e7e5"]);
    expect(localGame.move("e1", "e3")).toBe(false);
    expect(usePlay.getState().game.plies.map((p) => p.san)).toEqual(["e4", "e5"]);
  });

  it("each move presses the clock", () => {
    moves(["e2e4"], 0);
    expect(usePlay.getState().clock?.running).toBe("b");
    expect(localGame.move("e7", "e5", undefined, 7_000)).toBe(true);
    const clock = usePlay.getState().clock;
    expect(clock?.running).toBe("w");
    expect(clock && timeLeft(clock, "b", 7_000)).toBe(593_000);
  });

  it("checkmate ends it, stops the clock and saves the game", () => {
    moves(["e2e4", "e7e5", "f1c4", "b8c6", "d1h5", "g8f6", "h5f7"]);
    const s = usePlay.getState();
    expect(s.ending).toEqual({ result: "1-0", reason: "checkmate" });
    expect(s.clock?.running).toBeUndefined();
    expect(localGame.move("e8", "f7")).toBe(false);
    expect(invoke).toHaveBeenCalledTimes(1);
    const [command, { game }] = invoke.mock.calls[0] as [string, { game: Record<string, unknown> }];
    expect(command).toBe("game_save");
    expect(game).toMatchObject({ result: "1-0", reason: "checkmate", timeControl: "600+0" });
    expect(game.pgn).toContain("4. Qxf7#");
    expect(game.pgn).toContain('[TimeControl "600+0"]');
  });

  it("stalemate draws it, stops the clock and saves the game (Sam Loyd's ten moves)", () => {
    moves([
      ..."e2e3 a7a5 d1h5 a8a6 h5a5 h7h5 h2h4 a6h6 a5c7 f7f6 c7d7 e8f7 d7b7 d8d3 b7b8 d3h7 b8c8 f7g6".split(" "),
      "c8e6",
    ]);
    const s = usePlay.getState();
    expect(s.ending).toEqual({ result: "1/2-1/2", reason: "stalemate" });
    expect(s.clock?.running).toBeUndefined();
    expect(localGame.move("g6", "g5")).toBe(false);
    const [command, { game }] = invoke.mock.calls[0] as [string, { game: Record<string, unknown> }];
    expect(command).toBe("game_save");
    expect(game).toMatchObject({ result: "1/2-1/2", reason: "stalemate" });
    expect(game.pgn).toContain("10. Qe6 1/2-1/2");
  });

  it("a position seen three times is drawn", () => {
    moves(["g1f3", "g8f6", "f3g1", "f6g8", "g1f3", "g8f6", "f3g1", "f6g8"]);
    expect(usePlay.getState().ending).toEqual({ result: "1/2-1/2", reason: "threefold" });
  });
});

describe("time", () => {
  it("the side whose flag falls loses", () => {
    moves(["e2e4"], 0);
    localGame.flag(599_999);
    expect(usePlay.getState().ending).toBeUndefined();
    localGame.flag(600_000);
    expect(usePlay.getState().ending).toEqual({ result: "1-0", reason: "timeout" });
    expect(usePlay.getState().clock?.left.b).toBe(0);
  });

  it("but it is drawn when the other side could never mate", () => {
    usePlay.setState(fresh(TEN, 1, false, "7k/8/8/8/8/8/1P6/K7 w - - 0 1"), true);
    moves(["a1a2"], 0);
    // White still has a pawn: Black's flag falls, White wins.
    localGame.flag(600_000);
    expect(usePlay.getState().ending?.result).toBe("1-0");

    usePlay.setState(fresh(TEN, 1, false, "7k/8/8/8/8/8/1P6/K7 w - - 0 1"), true);
    moves(["a1a2", "h8g8"], 0);
    // White's flag falls, and Black has only a king.
    localGame.flag(700_000);
    expect(usePlay.getState().ending).toEqual({ result: "1/2-1/2", reason: "timeout" });
  });

  it("a move made after the flag fell does not count", () => {
    moves(["e2e4"], 0);
    expect(localGame.move("e7", "e5", undefined, 600_001)).toBe(false);
    expect(usePlay.getState().ending).toEqual({ result: "1-0", reason: "timeout" });
  });

  it("a flag already down wins over a resignation, a draw agreed or a take back", () => {
    moves(["e2e4"], 0);
    localGame.offerDraw(); // Black offers, then runs out of time
    localGame.answerDraw(true, 600_000);
    expect(usePlay.getState().ending).toEqual({ result: "1-0", reason: "timeout" });

    usePlay.setState(fresh(TEN, 1, false), true);
    moves(["e2e4"], 0);
    localGame.resign(600_000);
    expect(usePlay.getState().ending?.reason).toBe("timeout");

    usePlay.setState(fresh(TEN, 1, false), true);
    moves(["e2e4"], 0);
    expect(localGame.takeBack(600_000)).toBe(false);
    expect(usePlay.getState().ending?.reason).toBe("timeout");
  });

  it("untimed games have no clock", () => {
    usePlay.setState(fresh(null, 1, false), true);
    moves(["e2e4"]);
    expect(usePlay.getState().clock).toBeUndefined();
  });
});

describe("resigning and draws", () => {
  it("the side to move resigns", () => {
    moves(["e2e4"]);
    localGame.resign(5_000);
    expect(usePlay.getState().ending).toEqual({ result: "1-0", reason: "resignation" });
  });

  it("nothing to resign or offer before the first move", () => {
    localGame.resign();
    localGame.offerDraw();
    expect(usePlay.getState().ending).toBeUndefined();
    expect(usePlay.getState().drawOffer).toBeUndefined();
  });

  it("a draw offered and accepted", () => {
    moves(["e2e4"]);
    localGame.offerDraw(); // Black offers
    moves(["e7e5"]); // the offer stands while its side moves
    expect(usePlay.getState().drawOffer).toBe("b");
    localGame.answerDraw(true, 9_000);
    expect(usePlay.getState().ending).toEqual({ result: "1/2-1/2", reason: "agreement" });
  });

  it("a draw offered and declined, by a word or by moving on", () => {
    moves(["e2e4"]);
    localGame.offerDraw();
    moves(["e7e5"]);
    localGame.answerDraw(false);
    expect(usePlay.getState().drawOffer).toBeUndefined();
    localGame.offerDraw(); // White offers
    moves(["g1f3", "b8c6"]); // White's offer stands while White moves; Black moving on declines it
    expect(usePlay.getState().drawOffer).toBeUndefined();
    expect(usePlay.getState().ending).toBeUndefined();
  });
});

describe("taking back", () => {
  it("takes back the last move; the side to move again runs from now", () => {
    moves(["e2e4", "e7e5"], 0);
    expect(localGame.takeBack(5_000)).toBe(true);
    const s = usePlay.getState();
    expect(s.game.plies.map((p) => p.san)).toEqual(["e4"]);
    expect(s.clock?.running).toBe("b");
  });

  it("gives back the increment the taken-back move earned, so taking back never gains time", () => {
    usePlay.setState(fresh({ minutes: 10, increment: 5 }, 1, false), true);
    moves(["e2e4", "e7e5"], 0); // Black's e5 at 1 s: 600 - 1 + 5
    expect(usePlay.getState().clock?.left.b).toBe(604_000);
    localGame.takeBack(1_500);
    expect(usePlay.getState().clock?.left.b).toBe(599_000);
  });

  it("back to the start, the clocks stop", () => {
    moves(["e2e4"], 0);
    localGame.takeBack(3_000);
    expect(usePlay.getState().clock?.running).toBeUndefined();
  });

  it("not once the game is over", () => {
    moves(["e2e4"]);
    localGame.resign();
    expect(localGame.takeBack()).toBe(false);
  });
});

describe("the setup page", () => {
  const AMINE = { id: 1, name: "Amine", rating: 1500, games: 40 };
  const ZOE = { id: 2, name: "Zoé", rating: 1500, games: 40 };
  const IDA = { id: 3, name: "Ida", rating: 1300, games: 2 };
  const roster = () => {
    invoke.mockImplementation((cmd: string) => Promise.resolve(cmd === "players_list" ? [AMINE, ZOE, IDA] : 1));
    return localGame.loadPlayers();
  };

  it("the first two players sit down when nobody is seated; a player taken to the other side swaps", async () => {
    usePlay.setState({ setup: { ...usePlay.getState().setup, white: undefined, black: undefined } });
    await roster();
    expect(usePlay.getState().setup).toMatchObject({ white: 1, black: 2 });
    localGame.seat("w", 2);
    expect(usePlay.getState().setup).toMatchObject({ white: 2, black: 1 });
    localGame.seat("b", undefined);
    expect(usePlay.getState().setup).toMatchObject({ white: 2, black: undefined });
  });

  it("starts the game it describes: time control, players, a new game number", async () => {
    await roster();
    localGame.setSetup({ timeControl: { minutes: 3, increment: 2 }, white: 3, black: 1 });
    localGame.start();
    const s = usePlay.getState();
    expect(s.stage).toBe("game");
    expect(s.clock?.left.w).toBe(180_000);
    expect(s.seats.w).toMatchObject({ name: "Ida", rating: 1300 });
    expect(s.seats.b).toMatchObject({ name: "Amine", rating: 1500 });
    expect(s.gameNo).toBe(2);
    expect(s.rated).toBe(true);
  });

  it("Chess960 starts from its numbered position and plays by Chess960 rules", () => {
    localGame.setSetup({ start: { kind: "chess960", n: 0 } });
    localGame.start();
    const s = usePlay.getState();
    expect(s.game.variant).toBe("chess960");
    expect(s.game.startFen.split(" ")[0]).toBe("bbqnnrkr/pppppppp/8/8/8/8/PPPPPPPP/BBQNNRKR");
  });

  it("odds and a set-up board are never rated; a guest neither", async () => {
    await roster();
    localGame.setSetup({ white: 1, black: 2, start: { kind: "odds", odds: "knight", giver: "w" } });
    localGame.start();
    expect(usePlay.getState().rated).toBe(false);
    expect(usePlay.getState().game.startFen).toContain("R1BQKBNR");
    localGame.setSetup({ start: { kind: "standard" }, black: undefined });
    localGame.start();
    expect(usePlay.getState().rated).toBe(false);
  });

  it("a rated game moves both ratings and saves them with the game", async () => {
    await roster();
    localGame.setSetup({ white: 1, black: 2, start: { kind: "standard" } });
    localGame.start();
    moves(["f2f3", "e7e5", "g2g4", "d8h4"]);
    const s = usePlay.getState();
    expect(s.ratingChange).toEqual({ w: -10, b: 10 });
    const save = invoke.mock.calls.find(([cmd]) => cmd === "game_save") as [string, { game: Record<string, unknown> }];
    expect(save[1].game).toMatchObject({ whiteId: 1, blackId: 2, ratingChange: { white: -10, black: 10 } });
    expect(save[1].game.pgn).toContain('[WhiteElo "1500"]');
    expect(save[1].game.pgn).toContain('[Event "Rated local game"]');
  });

  it("a game over before both sides moved is not rated", async () => {
    await roster();
    localGame.setSetup({ white: 1, black: 2 });
    localGame.start();
    moves(["e2e4"], 0);
    localGame.flag(10 * 60_000);
    expect(usePlay.getState().ending?.reason).toBe("timeout");
    expect(usePlay.getState().ratingChange).toBeUndefined();
  });

  it("a rematch swaps the sides, and the odds go with the player who gave them", async () => {
    await roster();
    localGame.setSetup({ white: 1, black: 2, start: { kind: "odds", odds: "rook", giver: "w" } });
    localGame.start();
    localGame.resign();
    localGame.rematch();
    const s = usePlay.getState();
    expect(s.seats.w.name).toBe("Zoé");
    expect(s.setup.start).toEqual({ kind: "odds", odds: "rook", giver: "b" });
    expect(s.game.startFen.split(" ")[0]).toBe("1nbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR");
  });

  it("a set-up board starts with its side to move; one no game could have does not start", () => {
    localGame.setSetup({ start: { kind: "custom", board: "4k3/8/8/8/8/8/8/3QK3", turn: "b" } });
    localGame.start();
    expect(usePlay.getState().game.startFen).toBe("4k3/8/8/8/8/8/8/3QK3 b - - 0 1");
    const before = usePlay.getState().gameNo;
    localGame.setSetup({ start: { kind: "custom", board: "8/8/8/8/8/8/8/3QK3", turn: "w" } });
    localGame.start();
    expect(usePlay.getState().gameNo).toBe(before);
  });

  it("New game goes back to the setup page", () => {
    localGame.newGame();
    expect(usePlay.getState().stage).toBe("setup");
  });
});

describe("a game against a champion bot", () => {
  const FISCHER = { id: "fischer-kid" as const, name: "Bobby Fischer, 13", rating: 1726 };
  const YOU = { name: "kingside_tal" };

  it("seats the bot at its side, unrated, and saves the game with the bot's id", () => {
    localGame.startBot(FISCHER, "w", YOU, TEN);
    const s = usePlay.getState();
    expect(s.seats.w).toEqual(YOU);
    expect(s.seats.b).toEqual({ name: "Bobby Fischer, 13", rating: 1726, bot: "fischer-kid" });
    expect(s).toMatchObject({ stage: "game", rated: false, bot: { id: "fischer-kid", side: "b" } });
    moves(["f2f3", "e7e5", "g2g4", "d8h4"]);
    const [, { game }] = invoke.mock.calls[0] as [string, { game: Record<string, unknown> }];
    expect(game).toMatchObject({ result: "0-1", bot: "fischer-kid" });
    expect(game.ratingChange).toBeUndefined();
    expect(game.pgn).toContain('[Event "Game against a champion bot"]');
    expect(game.pgn).toContain('[BlackElo "1726"]');
  });

  it("lets the person resign while the bot is thinking", () => {
    localGame.startBot(FISCHER, "w", YOU, TEN);
    moves(["e2e4"]);
    localGame.resign(2_000);
    expect(usePlay.getState().ending).toEqual({ result: "0-1", reason: "resignation" });
  });

  it("takes back the person's move and the bot's answer, back to the person's turn", () => {
    localGame.startBot(FISCHER, "w", YOU, TEN);
    moves(["e2e4", "c7c5", "g1f3"]);
    // The bot is thinking: only the person's move goes back.
    expect(localGame.takeBackMine(5_000)).toBe(true);
    expect(usePlay.getState().game.plies.map((p) => p.san)).toEqual(["e4", "c5"]);
    // The bot has answered: its move and the person's both go back.
    expect(localGame.takeBackMine(6_000)).toBe(true);
    expect(usePlay.getState().game.plies.map((p) => p.san)).toEqual([]);
    expect(localGame.takeBackMine(7_000)).toBe(false);
  });

  it("never takes back the bot's opening move alone", () => {
    localGame.startBot(FISCHER, "b", YOU, TEN);
    moves(["e2e4"]);
    expect(localGame.takeBackMine(2_000)).toBe(false);
    moves(["c7c5", "g1f3"], 3_000);
    expect(localGame.takeBackMine(6_000)).toBe(true);
    expect(usePlay.getState().game.plies.map((p) => p.san)).toEqual(["e4"]);
  });

  it("plays the rematch with the colours swapped, against the same bot", () => {
    localGame.startBot(FISCHER, "w", YOU, TEN);
    localGame.rematch();
    const s = usePlay.getState();
    expect(s.bot).toEqual({ id: "fischer-kid", side: "w" });
    expect(s.seats.b).toEqual(YOU);
    expect(s.gameNo).toBe(3);
  });

  it("a game between people has no bot", () => {
    localGame.startBot(FISCHER, "w", YOU, TEN);
    localGame.start();
    expect(usePlay.getState().bot).toBeUndefined();
  });
});
