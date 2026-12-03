import { describe, expect, it } from "vitest";
import { categoryOf, controlLabel, formatClock, press, resume, startClock, stop, timeLeft } from "./clock";

const tenPlusFive = startClock({ minutes: 10, increment: 5 });

describe("the chess clock", () => {
  it("starts with the time control on both sides and nothing running", () => {
    expect(tenPlusFive.left).toEqual({ w: 600_000, b: 600_000 });
    expect(tenPlusFive.running).toBeUndefined();
    expect(timeLeft(tenPlusFive, "w", 99_999)).toBe(600_000);
  });

  it("White's first move starts Black's clock; that move is not timed and earns nothing", () => {
    const c = press(tenPlusFive, "w", 1_000);
    expect(c.running).toBe("b");
    expect(c.left.w).toBe(600_000);
    expect(timeLeft(c, "b", 4_000)).toBe(597_000);
  });

  it("a timed move spends the time it took, then adds the increment", () => {
    let c = press(tenPlusFive, "w", 0);
    c = press(c, "b", 12_000);
    expect(c.left.b).toBe(600_000 - 12_000 + 5_000);
    expect(c.running).toBe("w");
    expect(timeLeft(c, "w", 20_000)).toBe(592_000);
  });

  it("reads from timestamps, so a late tick never loses or gains time", () => {
    const c = press(tenPlusFive, "w", 0);
    expect(timeLeft(c, "b", 600_000)).toBe(0);
    expect(timeLeft(c, "b", 700_000)).toBe(0);
    // A reading taken just before the press it follows never adds time.
    expect(timeLeft(c, "b", -50)).toBe(600_000);
  });

  it("stops at the end of the game with the time each side had", () => {
    const c = stop(press(tenPlusFive, "w", 0), 30_000);
    expect(c.running).toBeUndefined();
    expect(c.left).toEqual({ w: 600_000, b: 570_000 });
    expect(timeLeft(c, "b", 90_000)).toBe(570_000);
  });

  it("after a take back, the side to move again runs from now and gets nothing back", () => {
    let c = press(tenPlusFive, "w", 0);
    c = press(c, "b", 10_000); // White to move, Black has 595 s
    c = resume(c, "b", 14_000); // Black's move taken back: White's 4 s are spent, Black runs
    expect(c.left.w).toBe(596_000);
    expect(c.running).toBe("b");
    expect(timeLeft(c, "b", 15_000)).toBe(594_000);
  });
});

describe("the clock face", () => {
  it("minutes and seconds, rounded up so it shows 0:00 only when time is out", () => {
    expect(formatClock(600_000)).toBe("10:00");
    expect(formatClock(599_001)).toBe("10:00");
    expect(formatClock(61_000)).toBe("1:01");
    expect(formatClock(0)).toBe("0:00");
  });

  it("tenths under ten seconds", () => {
    expect(formatClock(9_940)).toBe("0:09.9");
    expect(formatClock(420)).toBe("0:00.4");
  });

  it("hours for long games", () => {
    expect(formatClock(90 * 60_000)).toBe("1:30:00");
  });
});

describe("categoryOf", () => {
  it("counts base plus forty increments", () => {
    expect(categoryOf({ minutes: 2, increment: 1 })).toBe("Bullet");
    expect(categoryOf({ minutes: 3, increment: 0 })).toBe("Blitz");
    expect(categoryOf({ minutes: 5, increment: 3 })).toBe("Blitz");
    expect(categoryOf({ minutes: 10, increment: 0 })).toBe("Rapid");
    expect(categoryOf({ minutes: 15, increment: 10 })).toBe("Rapid");
    expect(categoryOf({ minutes: 30, increment: 0 })).toBe("Classical");
    expect(categoryOf(null)).toBe("Untimed");
  });
});

describe("controlLabel", () => {
  it("prints a time control as chess sites do", () => {
    expect(controlLabel({ minutes: 10, increment: 0 })).toBe("10 min");
    expect(controlLabel({ minutes: 3, increment: 2 })).toBe("3 | 2");
    expect(controlLabel(null)).toBe("Untimed");
  });
});
