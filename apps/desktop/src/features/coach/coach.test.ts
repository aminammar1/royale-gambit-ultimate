import { describe, expect, it } from "vitest";
import { coachNameProblem, moodFor, speaks } from "./coach";
import { playerSide } from "./useCoachLines";

describe("the coach's name", () => {
  it("takes what the review service takes", () => {
    for (const ok of ["Monty", "Sir Hop", "O'Brien", "Zoë", "R2-D2", "a".repeat(16)])
      expect(coachNameProblem(ok), ok).toBeUndefined();
    for (const bad of ["", " Monty", "Monty ", "-x", "{move}", "a<b>", "a".repeat(17)])
      expect(coachNameProblem(bad), bad).toBeDefined();
  });
});

describe("the mascot's mood", () => {
  it("is pleased at the player's finds and the other side's errors, worried the other way round", () => {
    expect(moodFor("great", true)).toBe("happy");
    expect(moodFor("blunder", true)).toBe("worried");
    expect(moodFor("blunder", false)).toBe("happy");
    expect(moodFor("brilliant", false)).toBe("worried");
    // Neither side the player's: pleased by finds, worried by errors.
    expect(moodFor("great", null)).toBe("happy");
    expect(moodFor("miss", null)).toBe("worried");
  });
});

describe("when the coach speaks", () => {
  it("follows the player's choice", () => {
    expect(speaks("all", "mistake", false)).toBe(true);
    expect(speaks("big", "mistake", true)).toBe(false);
    expect(speaks("big", "blunder", false)).toBe(true);
    expect(speaks("mine", "blunder", false)).toBe(false);
    expect(speaks("mine", "blunder", null)).toBe(true);
  });
});

describe("the player's side", () => {
  it("is the side under one of their names, case ignored, and none when both or neither match", () => {
    expect(playerSide({ white: "Morphy", black: "Allies" }, ["allies"])).toBe("b");
    expect(playerSide({ white: "Morphy", black: "Allies" }, ["MORPHY"])).toBe("w");
    expect(playerSide({ white: "Morphy", black: "Allies" }, [])).toBeUndefined();
    expect(playerSide({ white: "me", black: "me" }, ["me"])).toBeUndefined();
  });
});
