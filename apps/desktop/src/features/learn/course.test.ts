import { describe, expect, it } from "vitest";
import { fenAt, newGame, normalizeStart, outcome, placement, play } from "../../chess/game";
import { lineOf } from "../../chess/lesson";
import accepted from "./course/accepted.json";
import { CHAPTERS } from "./course";
import { bestMarks, continueAt, LESSONS, minutesLeft, puzzleOf, recordOf } from "./path";

const SQUARE = /^[a-h][1-8]$/;

describe("the Path's lessons", () => {
  it("has nine chapters and lesson ids that are unique and storable", () => {
    expect(CHAPTERS).toHaveLength(9);
    expect(LESSONS).toHaveLength(35);
    const ids = LESSONS.map((p) => p.lesson.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9-]{1,40}$/);
    for (const { lesson } of LESSONS) {
      expect(lesson.steps.length, lesson.id).toBeGreaterThan(0);
      expect(lesson.practice.length, lesson.id).toBeGreaterThan(0);
      expect(lesson.practice.length, lesson.id).toBeLessThanOrEqual(32);
    }
  });

  it("draws every figure on a real board, its arrows and squares on it", () => {
    for (const { lesson } of LESSONS)
      for (const step of lesson.steps) {
        expect(step.fen.split(" ")[0].split("/"), `${lesson.id}: ${step.title}`).toHaveLength(8);
        // A full FEN must be one chess.js accepts; a bare board may show pieces only.
        if (step.fen.includes(" ")) expect(normalizeStart(step.fen).ok, `${lesson.id}: ${step.title}`).toBe(true);
        else expect(placement(step.fen).length).toBeLessThanOrEqual(32);
        for (const a of step.arrows ?? []) for (const sq of a.split("-")) expect(sq, a).toMatch(SQUARE);
        for (const sq of step.lit ?? []) expect(sq).toMatch(SQUARE);
      }
  });

  it("starts every puzzle from a legal position and plays a legal line, ending on the player's move", () => {
    for (const { lesson } of LESSONS)
      lesson.practice.forEach((p, i) => {
        const id = `${lesson.id}/${i + 1}`;
        expect(normalizeStart(p.fen).ok, id).toBe(true);
        const { moves } = lineOf(p.fen, p.line); // throws on an illegal move
        let game = newGame(p.fen);
        for (const uci of moves) game = play(game, game.plies.length, uci.slice(0, 2), uci.slice(2, 4), uci[4]) ?? game;
        expect(
          game.plies.map((ply) => ply.uci),
          id,
        ).toEqual(moves);
        expect(p.line.length % 2, id).toBe(1);
        if (p.goal === "mate") expect(outcome(fenAt(game, game.plies.length)), id).toBe("checkmate");
      });
  });

  it("has every puzzle checked by Stockfish as it stands (scripts/learn-check.mjs --write)", () => {
    const table = accepted as Record<string, { key: string; accept: string[] }>;
    for (const { lesson } of LESSONS)
      lesson.practice.forEach((p, i) => {
        const id = `${lesson.id}/${i + 1}`;
        const { line, accept } = puzzleOf(lesson, i);
        expect(table[id]?.key, `${id} is not checked, or changed since`).toBe(`${p.fen}|${line.moves.join(" ")}`);
        // The line's own last move is always one of those accepted.
        expect(accept, id).toContain(line.moves.at(-1));
      });
    expect(Object.keys(table).length).toBe(LESSONS.reduce((n, p) => n + p.lesson.practice.length, 0));
  });
});

describe("the player's place on the Path", () => {
  const first = LESSONS[0].lesson;
  const second = LESSONS[1].lesson;
  const row = (lesson: string, at: number, done: boolean, updatedAt: number) => ({
    lesson,
    at,
    solved: "",
    done,
    updatedAt,
  });

  it("starts at the first lesson, then continues the newest lesson left unfinished", () => {
    expect(continueAt({})?.placed.lesson.id).toBe(first.id);
    const p = { [first.id]: row(first.id, 2, false, 10), [second.id]: row(second.id, 1, false, 20) };
    expect(continueAt(p)).toMatchObject({ placed: { lesson: { id: second.id } }, at: 1 });
    const done = { [first.id]: row(first.id, 0, true, 10) };
    expect(continueAt(done)).toMatchObject({ placed: { lesson: { id: second.id } }, at: 0 });
  });

  it("counts lessons and puzzles, first tries apart", () => {
    const p = { [first.id]: { ...row(first.id, 0, true, 1), solved: "fs." } };
    expect(recordOf(p)).toMatchObject({ done: 1, solved: 2, firstTry: 1 });
  });

  it("keeps the better mark of each puzzle", () => {
    expect(bestMarks("f.s", "s.f")).toBe("f.f");
    expect(bestMarks("", "s.")).toBe("s.");
  });

  it("gives a time left that shrinks", () => {
    expect(minutesLeft(first, 0)).toBeGreaterThan(minutesLeft(first, first.steps.length));
  });
});
