import { describe, expect, it } from "vitest";
import { LEVEL_GOAL, levelStates, rankOf } from "./ladder";
import { clock, missed, remaining, solved, startRun, tick, MISTAKE_MS, STORM_MS, COMBO_MS } from "./run";

describe("ranks", () => {
  it("names the rank and how far along to the next", () => {
    expect(rankOf(500)).toMatchObject({ name: "Beginner", next: { name: "Novice", at: 800 } });
    expect(rankOf(1250)).toMatchObject({ name: "Club player", from: 1100, progress: 0.5 });
    expect(rankOf(2900)).toMatchObject({ name: "Grandmaster", progress: 1 });
    expect(rankOf(2900).next).toBeUndefined();
  });
});

describe("levels", () => {
  it("opens the first, then each after the one before is done or the rating reaches it", () => {
    const fresh = levelStates([], 1000);
    expect(fresh.map((l) => l.open).slice(0, 5)).toEqual([true, true, true, true, false]); // 400, 600, 800 by rating; 1000 too
    const done = levelStates([{ from: 400, tried: 11, solved: LEVEL_GOAL }], 500);
    expect(done[0]).toMatchObject({ done: true, stars: 3 });
    expect(done[1]?.open).toBe(true);
    expect(done[2]?.open).toBe(false);
  });

  it("gives stars for accuracy once a level is done", () => {
    const stars = (tried: number) => levelStates([{ from: 400, tried, solved: 10 }], 0)[0]?.stars;
    expect([stars(10), stars(14), stars(20)]).toEqual([3, 2, 1]);
    expect(levelStates([{ from: 400, tried: 9, solved: 9 }], 0)[0]?.stars).toBe(0);
  });
});

describe("a Storm run", () => {
  it("runs three minutes; a mistake costs ten seconds; five in a row add three", () => {
    let r = startRun("storm", 0);
    expect(remaining(r, 0)).toBe(STORM_MS);
    r = missed(r, 1000, 60);
    expect(remaining(r, 1000)).toBe(STORM_MS - MISTAKE_MS - 1000);
    for (let i = 0; i < 5; i++) r = solved(r, 2000 + i, 800 + i * 30, 60);
    expect(r).toMatchObject({ score: 5, combo: 5, bestCombo: 5, mistakes: 1, index: 6, top: 920, missed: [0] });
    expect(r.endsAt).toBe(STORM_MS - MISTAKE_MS + COMBO_MS);
    r = missed(r, 3000, 60);
    expect(r.combo).toBe(0);
    expect(tick(r, r.endsAt)).toMatchObject({ over: true, ending: "time" });
    expect(solved(r, r.endsAt + 1, 2000, 60)).toMatchObject({ over: true, score: 5 }); // too late: not counted
  });

  it("ends when the ladder does", () => {
    const r = solved(startRun("storm", 0), 1, 900, 1);
    expect(r).toMatchObject({ over: true, ending: "ladder", score: 1 });
  });
});

describe("a Rush run", () => {
  it("has no clock and ends at the third mistake", () => {
    let r = startRun("rush", 0);
    expect(tick(r, 10 * STORM_MS).over).toBe(false);
    r = missed(missed(r, 1, 60), 2, 60);
    expect(r.over).toBe(false);
    r = missed(r, 3, 60);
    expect(r).toMatchObject({ over: true, ending: "strikes", mistakes: 3, missed: [0, 1, 2] });
  });
});

it("prints a clock", () => {
  expect([clock(180_000), clock(125_000), clock(9_100), clock(0)]).toEqual(["3:00", "2:05", "0:10", "0:00"]);
});
