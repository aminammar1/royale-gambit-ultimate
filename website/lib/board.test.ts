import assert from "node:assert/strict";
import { test } from "node:test";
import { squares } from "./board.ts";
import { OPERA } from "./opera.ts";

test("the start after 1. e4", () => {
  const s = squares("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR", "e2e4");
  assert.equal(s.length, 64);
  assert.deepEqual(s[0], { name: "a8", piece: "r", light: true, moved: null });
  assert.equal(s[63].name, "h1");
  assert.equal(s[63].light, true);
  assert.equal(s.find((q) => q.name === "e4")?.piece, "P");
  assert.equal(s.find((q) => q.name === "e4")?.moved, "to");
  assert.equal(s.find((q) => q.name === "e2")?.moved, "from");
});

test("a broken placement is refused", () => {
  assert.throws(() => squares("8/8/8", ""));
  assert.throws(() => squares("9/8/8/8/8/8/8/8", ""));
});

test("every Opera Game position has 64 squares and its moved piece on the target square", () => {
  for (const m of OPERA) {
    const s = squares(m.placement, m.move);
    assert.equal(s.length, 64, m.san);
    assert.ok(s.find((q) => q.moved === "to")?.piece, `${m.san}: nothing on ${m.move.slice(2)}`);
    assert.equal(s.find((q) => q.moved === "from")?.piece, null, `${m.san}: ${m.move.slice(0, 2)} not empty`);
  }
});
