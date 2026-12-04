// How a puzzle is announced: its motif's name (from the Lichess theme keys, in the order the
// importer files them), a line of advice under the prompt, and the prompt itself.

const MOTIFS: ReadonlyArray<readonly [key: string, label: string, advice: string]> = [
  ["backRankMate", "Back rank", "The king is shut in behind its own pawns. Look along the last rank."],
  ["smotheredMate", "Smothered mate", "The king is walled in by its own men. A knight can reach it."],
  ["fork", "Fork", "One piece can attack two things at once."],
  ["pin", "Pin", "A piece cannot move without exposing something worth more."],
  ["skewer", "Skewer", "Attack the big piece; what stands behind it falls next."],
  ["discoveredAttack", "Discovered attack", "Move one piece and another one strikes."],
  ["doubleCheck", "Double check", "Check with two pieces: only the king can answer."],
  ["deflection", "Deflection", "A defender has too much to do. Pull it away."],
  ["attraction", "Attraction", "Lure a piece onto the square where it is lost."],
  ["clearance", "Clearance", "Make room: one piece steps aside for another."],
  ["interference", "Interference", "Cut the line between a defender and what it guards."],
  ["hangingPiece", "Hanging piece", "Something is left unguarded."],
  ["trappedPiece", "Trapped piece", "A piece has nowhere to go. Win it."],
  ["promotion", "Promotion", "A pawn is close to queening."],
  ["sacrifice", "Sacrifice", "Give something to get more."],
  ["quietMove", "Quiet move", "No check, no capture: the strongest move is a quiet one."],
  ["defensiveMove", "Defence", "Find the move that holds."],
  ["mateIn1", "Mate in one", "One move ends it."],
  ["mateIn2", "Mate in two", "Force it: two moves end it."],
  ["mateIn3", "Mate in three", "Force it: three moves end it."],
  ["endgame", "Endgame", "Few pieces left. Every tempo counts."],
];

const NUMBERS = ["one", "two", "three", "four", "five"];

/** The puzzle's motif, as printed after its number ("Puzzle No. 214 · Back rank"). */
export function motifOf(themes: readonly string[]): { label: string; advice: string } {
  const m = MOTIFS.find(([key]) => themes.includes(key));
  return m ? { label: m[1], advice: m[2] } : { label: "Tactic", advice: "Look for checks, captures and threats." };
}

/** "White to move and win.", "Black to move and mate in two." */
export function promptOf(themes: readonly string[], side: "w" | "b"): string {
  const who = side === "w" ? "White" : "Black";
  const mate = themes.map((t) => /^mateIn(\d)$/.exec(t)?.[1]).find(Boolean);
  if (mate) return `${who} to move and mate in ${NUMBERS[Number(mate) - 1] ?? mate}.`;
  if (themes.includes("mate")) return `${who} to move and mate.`;
  if (themes.includes("equality")) return `${who} to move and hold.`;
  return `${who} to move and win.`;
}

/** Theme keys the Themes page offers, grouped as Lichess groups them. */
export const THEME_GROUPS: ReadonlyArray<{ title: string; themes: readonly string[] }> = [
  {
    title: "Motifs",
    themes: ["fork", "pin", "skewer", "discoveredAttack", "doubleCheck", "hangingPiece", "trappedPiece", "sacrifice"],
  },
  {
    title: "Advanced",
    themes: [
      "deflection",
      "attraction",
      "clearance",
      "interference",
      "quietMove",
      "xRayAttack",
      "zugzwang",
      "intermezzo",
    ],
  },
  {
    title: "Mates",
    themes: [
      "mateIn1",
      "mateIn2",
      "mateIn3",
      "backRankMate",
      "smotheredMate",
      "anastasiaMate",
      "arabianMate",
      "hookMate",
    ],
  },
  {
    title: "Phases",
    themes: [
      "opening",
      "middlegame",
      "endgame",
      "rookEndgame",
      "pawnEndgame",
      "queenEndgame",
      "knightEndgame",
      "bishopEndgame",
    ],
  },
  {
    title: "Goals and length",
    themes: ["promotion", "defensiveMove", "equality", "crushing", "oneMove", "short", "long", "veryLong"],
  },
];

const EXTRA: Record<string, string> = {
  xRayAttack: "X-ray",
  zugzwang: "Zugzwang",
  intermezzo: "In-between move",
  anastasiaMate: "Anastasia's mate",
  arabianMate: "Arabian mate",
  hookMate: "Hook mate",
  opening: "Opening",
  middlegame: "Middlegame",
  rookEndgame: "Rook endgame",
  pawnEndgame: "Pawn endgame",
  queenEndgame: "Queen endgame",
  knightEndgame: "Knight endgame",
  bishopEndgame: "Bishop endgame",
  equality: "Hold the draw",
  crushing: "Crushing",
  advantage: "Advantage",
  oneMove: "One move",
  short: "Short",
  long: "Long",
  veryLong: "Very long",
  mate: "Mate",
};

/** A theme key's name: "Fork", "Mate in two", "Rook endgame". */
export function themeLabel(key: string): string {
  return (
    MOTIFS.find(([k]) => k === key)?.[1] ??
    EXTRA[key] ??
    key.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase())
  );
}
