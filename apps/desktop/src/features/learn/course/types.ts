/** A figure of a lesson: a position, what it shows, and the words beside it. */
export type Step = {
  title: string;
  /** Paragraphs. */
  text: string[];
  /** The key idea, boxed under the text. */
  key?: string;
  /** A FEN, or only its board (White to move then). */
  fen: string;
  /** Arrows drawn on the figure, as "c7-e8". */
  arrows?: string[];
  /** Squares tinted on the figure. */
  lit?: string[];
  /** The caption under the board, after "Fig. n". */
  caption: string;
};

/**
 * A practice puzzle. The player moves first: `line` holds the player's moves and the replies in
 * turn, in SAN. Every line is checked with Stockfish (scripts/learn-check.mjs): each of the
 * player's moves is the best one, and `accepted.json` lists the other last moves that win as well.
 */
export type Practice = {
  fen: string;
  line: string[];
  /** The headline over the puzzle: "Find the fork". */
  title: string;
  /** What to do, in a line: "One knight move wins the queen." */
  prompt: string;
  /** "mate": only a checkmate solves it (any mate does). */
  goal?: "mate";
};

export type Lesson = {
  id: string;
  name: string;
  steps: Step[];
  practice: Practice[];
};

export type Chapter = {
  num: string;
  title: string;
  /** One line under the chapter's title on the Path. */
  summary: string;
  lessons: Lesson[];
};
