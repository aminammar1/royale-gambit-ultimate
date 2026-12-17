import { expect, test } from "vitest";
import { places } from "./lastPlace";

test("a root comes back to the page last open under it", () => {
  const p = places(["/", "/learn/books", "/learn", "/library"]);
  expect(p.of("/learn")).toBe("/learn");
  p.keep("/learn/books/3");
  p.keep("/learn/lesson/mate-1");
  p.keep("/library/players");
  p.keep("/");
  p.keep("/learning");
  expect(p.of("/learn/books")).toBe("/learn/books/3");
  expect(p.of("/learn")).toBe("/learn/lesson/mate-1");
  expect(p.of("/library")).toBe("/library/players");
  expect(p.of("/")).toBe("/");
});
