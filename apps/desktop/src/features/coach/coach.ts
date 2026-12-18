import type { ReviewClass } from "../../api/review";

// The coach's mascot (v1.5): every piece is a cartoon animal wearing its piece. The design is the
// "Royale Gambit v1.5: the coach's mascot" canvas (docs/ROADMAP.md, M17).

export const COACH_PIECES = ["king", "queen", "rook", "bishop", "knight", "pawn"] as const;
export type CoachPiece = (typeof COACH_PIECES)[number];

export const COACH_MOODS = ["idle", "talk", "happy", "worried"] as const;
export type CoachMood = (typeof COACH_MOODS)[number];

/** What dresses the mascot: Natural (each animal's own; kept as `paper`, its first name) or a board theme's square colour. */
export const COACH_TINTS = ["paper", "wood", "olive", "ocean", "gold", "sakura", "arcade"] as const;
export type CoachTint = (typeof COACH_TINTS)[number];

export const COACH_ACCESSORIES = ["none", "glasses", "monocle", "bowtie", "scarf", "headphones"] as const;
export type CoachAccessory = (typeof COACH_ACCESSORIES)[number];

/** When it speaks on Game Review: every key moment, only the big ones, or only the player's own moves. */
export const COACH_SPEAKS = ["all", "big", "mine"] as const;
export type CoachSpeaks = (typeof COACH_SPEAKS)[number];

export const PIECE_NAMES: Record<CoachPiece, string> = {
  king: "King",
  queen: "Queen",
  rook: "Rook",
  bishop: "Bishop",
  knight: "Knight",
  pawn: "Pawn",
};

export const ANIMALS: Record<CoachPiece, string> = {
  king: "lion",
  queen: "cat",
  rook: "bear",
  bishop: "elephant",
  knight: "pony",
  pawn: "mouse",
};

/** Three names offered for each piece. */
export const SUGGESTED_NAMES: Record<CoachPiece, readonly [string, string, string]> = {
  king: ["Leo", "Rex", "Sunny"],
  queen: ["Cleo", "Duchess", "Misty"],
  rook: ["Monty", "Bruno", "Castle"],
  bishop: ["Ellie", "Tusk", "Abbot"],
  knight: ["Kit", "Sir Hop", "Gallop"],
  pawn: ["Pip", "Squeak", "Scout"],
};

export const TINT_NAMES: Record<CoachTint, string> = {
  paper: "Natural",
  wood: "Wood",
  olive: "Tournament olive",
  ocean: "Blue ocean",
  gold: "Champion gold",
  sakura: "Sakura",
  arcade: "Arcade",
};

export const ACCESSORY_NAMES: Record<CoachAccessory, string> = {
  none: "None",
  glasses: "Glasses",
  monocle: "Monocle",
  bowtie: "Bow tie",
  scarf: "Scarf",
  headphones: "Phones",
};

export const SPEAKS_NAMES: Record<CoachSpeaks, string> = {
  all: "Every key moment (blunders, mistakes, misses, great and brilliant moves)",
  big: "Only blunders and great moves",
  mine: "Only my own moves",
};

/** "Not now", or the skip: the Rook's bear, called Coach. */
export const DEFAULT_COACH = { piece: "rook", name: "Coach" } as const satisfies { piece: CoachPiece; name: string };

export const MAX_COACH_NAME = 16;

/** Why `name` cannot be the coach's name (the review service's rule), or undefined. */
export function coachNameProblem(name: string): string | undefined {
  if (name.length < 1 || name.length > MAX_COACH_NAME) return `1 to ${MAX_COACH_NAME} characters.`;
  if (name !== name.trim() || !/^[\p{L}\p{N}]/u.test(name)) return "Start with a letter or a digit.";
  if (!/^[\p{L}\p{N} '’.-]+$/u.test(name)) return "Letters, digits, spaces, apostrophes, dots and hyphens only.";
  return undefined;
}

const GOOD = new Set<ReviewClass>(["brilliant", "great", "best", "excellent", "book"]);

/** How the mascot looks at a move: pleased at the player's good moves and the other side's errors,
 *  worried at the player's errors and the other side's finds. `mine` null: the player sat at neither side. */
export function moodFor(cls: ReviewClass, mine: boolean | null): CoachMood {
  const good = GOOD.has(cls);
  if (cls === "good" || cls === "forced") return "idle";
  return good === (mine !== false) ? "happy" : "worried";
}

/** Whether a line is spoken under the player's choice of when it speaks. */
export function speaks(choice: CoachSpeaks, cls: ReviewClass, mine: boolean | null): boolean {
  if (choice === "big") return cls === "blunder" || cls === "great" || cls === "brilliant";
  if (choice === "mine") return mine !== false;
  return true;
}
