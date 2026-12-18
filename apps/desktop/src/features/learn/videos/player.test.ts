import { beforeEach, expect, test } from "vitest";
import { EMPTY, report, usePlayer } from "./player";

beforeEach(() => usePlayer.setState({ ...EMPTY, time: 312 }));

test("a video opened at its place keeps that place until it plays", () => {
  report({ kind: "state", time: 0, state: 5, duration: 900 });
  expect(usePlayer.getState().time).toBe(312);
  report({ kind: "state", time: 0, state: -1 });
  expect(usePlayer.getState().time).toBe(312);
  report({ kind: "state", time: 313, state: 1 });
  expect(usePlayer.getState().time).toBe(313);
});

test("a video playing from its start reports 0 as its place", () => {
  usePlayer.setState({ time: 4 });
  report({ kind: "state", time: 0, state: 1 });
  expect(usePlayer.getState().time).toBe(0);
});
