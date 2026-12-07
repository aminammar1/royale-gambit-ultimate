import { describe, expect, it } from "vitest";
import { datesOf, monthOf, practiceMonth, shiftMonth } from "./DailyCalendarPage";
import { dailyPractice } from "./source";

describe("the daily calendar", () => {
  it("knows each month's days, leap years included, and steps across years", () => {
    expect(datesOf("2026-02")).toHaveLength(28);
    expect(datesOf("2028-02")).toHaveLength(29);
    expect(datesOf("2026-12")[0]).toBe("2026-12-01");
    expect(datesOf("2026-12").at(-1)).toBe("2026-12-31");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(monthOf("2026-12-04")).toBe("2026-12");
  });

  it("gives a guest each day's practice puzzle, picked as Home picks it, nothing tried", () => {
    const days = practiceMonth("2026-12");
    expect(days).toHaveLength(31);
    for (const d of days) {
      expect(d.puzzle).toBe(dailyPractice(d.date));
      expect(d.state).toBe("untried");
    }
  });
});
