import { describe, expect, it } from "vitest";
import { initials } from "./PlayerPhoto";

describe("initials", () => {
  it("reads FIDE's Surname, Given and a site's username", () => {
    expect(initials("Carlsen, Magnus")).toBe("MC");
    expect(initials("Hou, Yifan")).toBe("YH");
    expect(initials("DrNykterstein")).toBe("D");
    expect(initials("Gukesh D")).toBe("GD");
  });
});
