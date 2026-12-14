import { describe, expect, it } from "vitest";
import { pageScale } from "./pageSize";

// Heights are the window's inner height in CSS pixels, maximized under the Windows taskbar.
describe("pageScale", () => {
  it("prints at the design size where the window is as tall as it", () => {
    expect(pageScale("auto", 1001, 1)).toBe(1); // 1920x1080 at 100%
    expect(pageScale("auto", 1361, 1)).toBe(1); // 2560x1440 at 100%
    expect(pageScale("auto", 1073, 1.25)).toBe(1); // 2560x1440 at 125%
  });

  it("shrinks on short windows in step with their height", () => {
    expect(pageScale("auto", 785, 1.25)).toBeCloseTo(785 / 900); // 1920x1080 at 125%
    expect(pageScale("auto", 743, 1.75)).toBeCloseTo(743 / 900); // 2560x1440 at 175%
  });

  it("never prints smaller than a readable floor, lower where the screen already enlarges", () => {
    expect(pageScale("auto", 689, 1)).toBe(0.85); // 1366x768 at 100%
    expect(pageScale("auto", 641, 1.5)).toBe(0.75); // 1920x1080 at 150%
    expect(pageScale("auto", 537, 1.75)).toBe(0.75); // 1920x1080 at 175%
  });

  it("keeps a size the player chose, whatever the window", () => {
    expect(pageScale("85", 1361, 1)).toBe(0.85);
    expect(pageScale("115", 537, 1.75)).toBe(1.15);
    expect(pageScale("100", 641, 1.5)).toBe(1);
  });
});
