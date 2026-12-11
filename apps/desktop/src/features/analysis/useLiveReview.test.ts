import { describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => undefined) }));

import { elo } from "./useLiveReview";

describe("a rating tag", () => {
  it("is read as the review service reads it: 1 to 3999, else none", () => {
    expect(["1500", "1", "3999"].map(elo)).toEqual([1500, 1, 3999]);
    expect(["0", "4000", "99999", "?", "-", "", undefined, "15OO"].map(elo)).toEqual(Array(8).fill(null));
  });
});
