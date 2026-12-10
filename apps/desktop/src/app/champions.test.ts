import { describe, expect, it } from "vitest";
import { CHAMPIONS, championsOfTheDay } from "./champions";

describe("champions", () => {
  it("numbers all nineteen in order, each with a photo", () => {
    expect(CHAMPIONS.map((c) => c.no)).toEqual(Array.from({ length: 19 }, (_, i) => i + 1));
    expect(CHAMPIONS.filter((c) => !c.portrait).map((c) => c.name)).toEqual([]);
  });

  it("prints a different run of consecutive champions each day, wrapping after Sindarov", () => {
    const today = championsOfTheDay(new Date(2026, 10, 25), 3);
    const tomorrow = championsOfTheDay(new Date(2026, 10, 26), 3);
    expect(today).toHaveLength(3);
    expect(tomorrow[0]).toBe(today[1]);
    const nos = Array.from({ length: 19 }, (_, d) => championsOfTheDay(new Date(2026, 0, 1 + d), 1)[0].no);
    expect(new Set(nos).size).toBe(19);
  });
});
