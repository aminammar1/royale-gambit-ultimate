import { describe, expect, it } from "vitest";
import { timeTicks } from "./RatingChart";

const at = (d: string) => new Date(`${d}T12:00:00`).getTime();

describe("the rating chart's dates", () => {
  it("names years over years, months with their year over more than one", () => {
    expect(timeTicks(at("2019-03-02"), at("2026-11-01")).map((t) => t.label)).toEqual([
      "2020",
      "2021",
      "2022",
      "2023",
      "2024",
      "2025",
      "2026",
    ]);
    expect(timeTicks(at("2024-11-02"), at("2026-11-01"))[0]?.label).toBe("Dec 24");
  });
});
