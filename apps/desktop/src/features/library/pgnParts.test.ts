import { describe, expect, it } from "vitest";
import { pgnParts } from "./pgnParts";

const game = (n: number, moves = "1. e4 e5 2. Nf3 Nc6") => `[Event "G${n}"]\n[White "A"]\n[Black "B"]\n[Result "*"]\n\n${moves} *`;

describe("pgnParts", () => {
  it("never cuts inside a game", () => {
    const text = Array.from({ length: 5 }, (_, i) => game(i)).join("\n\n");
    const parts = pgnParts(text, 2, Infinity);
    expect(parts.map((p) => p.games)).toEqual([2, 2, 1]);
    expect(parts[2].text).toBe(game(4));
    expect(parts.map((p) => p.text).join("\n\n")).toBe(text);
  });

  it("keeps a comment line that starts with a bracket in its game", () => {
    const text = `${game(1, "1. e4 {a long note\n[%clk 0:03:00] still the note} e5")}\n\n${game(2)}`;
    expect(pgnParts(text, 1, Infinity).map((p) => p.games)).toEqual([1, 1]);
    expect(pgnParts(text, 1, Infinity)[0].text).toContain("[%clk 0:03:00] still the note");
  });

  it("starts a new part before a game would pass the size", () => {
    const text = [game(1), game(2), game(3)].join("\n\n");
    const one = new TextEncoder().encode(game(1)).length + 2;
    expect(pgnParts(text, 100, one * 2).map((p) => p.games)).toEqual([2, 1]);
  });

  it("reads Windows line ends and a byte-order mark, and nothing from an empty file", () => {
    expect(pgnParts(`\uFEFF${game(1)}\r\n\r\n${game(2)}`.replace(/\n/g, "\r\n"), 1, Infinity)).toHaveLength(2);
    expect(pgnParts("  \n\n")).toEqual([]);
  });
});
