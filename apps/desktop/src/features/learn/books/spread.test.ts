import { describe, expect, it } from "vitest";
import { nextPage, pagesText, previousPage, spreadOf, turnOf, titleOf } from "./spread";

describe("a book's spreads", () => {
  it("opens on page 1 alone, then facing pages with the even one on the left", () => {
    expect(spreadOf(1, 212, true)).toEqual({ right: 1 });
    expect(spreadOf(46, 212, true)).toEqual({ left: 46, right: 47 });
    expect(spreadOf(47, 212, true)).toEqual({ left: 46, right: 47 });
    expect(spreadOf(212, 212, true)).toEqual({ left: 212, right: undefined });
    expect(spreadOf(5, 212, false)).toEqual({ right: 5 });
  });

  it("turns by spreads, and stops at both ends", () => {
    expect(nextPage(1, 212, true)).toBe(2);
    expect(nextPage(47, 212, true)).toBe(48);
    expect(nextPage(211, 212, true)).toBe(212);
    expect(nextPage(212, 212, true)).toBeUndefined();
    expect(previousPage(2, 212, true)).toBe(1);
    expect(previousPage(47, 212, true)).toBe(44);
    expect(previousPage(1, 212, true)).toBeUndefined();
    expect(nextPage(212, 212, false)).toBeUndefined();
    expect(previousPage(5, 212, false)).toBe(4);
  });

  it("lifts the right page forward and the left page back", () => {
    expect(turnOf({ left: 46, right: 47 }, { left: 48, right: 49 }, true)).toEqual({
      under: { left: 46, right: 49 },
      front: 47,
      back: 48,
    });
    expect(turnOf({ left: 46, right: 47 }, { left: 44, right: 45 }, false)).toEqual({
      under: { left: 44, right: 47 },
      front: 45,
      back: 46,
    });
    expect(pagesText({ left: 46, right: 47 }, 212)).toBe("Pages 46–47 of 212");
    expect(pagesText({ right: 1 }, 212)).toBe("Page 1 of 212");
  });
});

describe("titleOf", () => {
  it("keeps a real title and drops a word processor's placeholder", () => {
    expect(titleOf("  My System ")).toBe("My System");
    expect(titleOf("untitled")).toBe("");
    expect(titleOf("Untitled Document")).toBe("");
    expect(titleOf("Microsoft Word - Endgame notes.docx")).toBe("Endgame notes");
  });
});
