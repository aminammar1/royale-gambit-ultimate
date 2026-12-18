import { BOARD } from "./ch1-board";
import { PIECES } from "./ch2-pieces";
import { MATE } from "./ch3-mate";
import { SPECIAL } from "./ch4-special";
import { DRAWS } from "./ch5-draws";
import { BASIC_MATES } from "./ch6-basic-mates";
import { TACTICS } from "./ch7-tactics";
import { OPENINGS } from "./ch8-openings";
import { ENDGAMES } from "./ch9-endgames";
import type { Chapter } from "./types";

export type { Chapter, Lesson, Practice, Step } from "./types";

/** The Path, in the order we advise. */
export const CHAPTERS: readonly Chapter[] = [
  BOARD,
  PIECES,
  MATE,
  SPECIAL,
  DRAWS,
  BASIC_MATES,
  TACTICS,
  OPENINGS,
  ENDGAMES,
];
