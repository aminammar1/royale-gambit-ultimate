// Ranks and levels: the "how far have I come" of puzzles. No React.

/** Rank names by puzzle rating, lowest first. */
export const RANKS: ReadonlyArray<readonly [from: number, name: string]> = [
  [0, "Beginner"],
  [800, "Novice"],
  [1100, "Club player"],
  [1400, "Strong club player"],
  [1700, "Expert"],
  [2000, "Candidate master"],
  [2200, "Master"],
  [2400, "Grandmaster"],
];

export type Rank = { name: string; from: number; next?: { name: string; at: number }; progress: number };

/** The rank of a rating, the next one up, and how far along to it (0 to 1). */
export function rankOf(rating: number): Rank {
  let i = 0;
  while (i + 1 < RANKS.length && rating >= (RANKS[i + 1]?.[0] ?? Infinity)) i += 1;
  const [from, name] = RANKS[i] ?? [0, "Beginner"];
  const up = RANKS[i + 1];
  if (!up) return { name, from, progress: 1 };
  return {
    name,
    from,
    next: { name: up[1], at: up[0] },
    progress: Math.min(1, Math.max(0, (rating - from) / (up[0] - from))),
  };
}

/** Puzzles to solve in a level to finish it. */
export const LEVEL_GOAL = 10;

export type Level = { n: number; from: number; to: number; name: string };

/** Twelve levels, 200 rating points each, from 400. */
export const LEVELS: readonly Level[] = Array.from({ length: 12 }, (_, i) => {
  const from = 400 + i * 200;
  return { n: i + 1, from, to: from + 200, name: rankOf(from + 100).name };
});

export const levelByNumber = (n: number): Level | undefined => LEVELS.find((l) => l.n === n);

export type LevelState = Level & { tried: number; solved: number; done: boolean; open: boolean; stars: 0 | 1 | 2 | 3 };

/**
 * Each level with the player's first attempts in its band. A level is open when the one before is
 * done, or when the player's rating has already reached it; done after LEVEL_GOAL solves; its stars
 * are for accuracy once done (90% three, 70% two, else one).
 */
export function levelStates(
  bands: ReadonlyArray<{ from: number; tried: number; solved: number }>,
  rating: number,
): LevelState[] {
  const out: LevelState[] = [];
  for (const level of LEVELS) {
    const band = bands.find((b) => b.from === level.from);
    const tried = band?.tried ?? 0;
    const solved = band?.solved ?? 0;
    const done = solved >= LEVEL_GOAL;
    const before = out.at(-1);
    const open = !before || before.done || rating >= level.from;
    const accuracy = tried ? solved / tried : 0;
    const stars = !done ? 0 : accuracy >= 0.9 ? 3 : accuracy >= 0.7 ? 2 : 1;
    out.push({ ...level, tried, solved, done, open, stars });
  }
  return out;
}
