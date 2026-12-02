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

describe("a new game", () => {
  it("a time control chosen before the first move sets the clocks at once", () => {
    localGame.setTimeControl({ minutes: 5, increment: 3 });
    expect(usePlay.getState().clock?.left.w).toBe(300_000);
  });

  it("chosen during a game, it waits for the next one", () => {
    moves(["e2e4"]);
    localGame.setTimeControl({ minutes: 5, increment: 3 });
    expect(usePlay.getState().clock?.left.w).toBe(600_000);
    localGame.newGame();
    const s = usePlay.getState();
    expect(s.game.plies).toHaveLength(0);
    expect(s.clock?.left.w).toBe(300_000);
    expect(s.gameNo).toBe(2);
  });
});
