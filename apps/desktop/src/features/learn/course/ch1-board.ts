import { fenAfter } from "../../../chess/lesson";
import type { Chapter } from "./types";

export const BOARD: Chapter = {
  num: "I",
  title: "The board",
  summary: "Sixty-four squares, each with its own name, and where the pieces start.",
  lessons: [
    {
      id: "squares",
      name: "The squares and their names",
      steps: [
        {
          title: "Sixty-four squares",
          text: [
            "The board has eight rows of eight squares, light and dark in turn.",
            "Turn it so that each player has a light square in the right-hand corner. White sits at the bottom of our diagrams.",
          ],
          key: "Light on the right.",
          fen: "8/8/8/8/8/8/8/8",
          lit: ["h1", "a8"],
          caption: "The board from White's side. h1 and a8, the right-hand corners, are light.",
        },
        {
          title: "A letter and a number",
          text: [
            "The columns are files, lettered a to h from White's left. The rows are ranks, numbered 1 to 8 from White's side.",
            "A square is named by its file, then its rank. Where the e-file meets the fourth rank is e4.",
          ],
          key: "File first, then rank: letter, then number.",
          fen: "8/8/8/8/8/8/8/8",
          arrows: ["e1-e4", "a4-e4"],
          lit: ["e4"],
          caption: "Up the e-file and along the fourth rank: they meet on e4.",
        },
        {
          title: "Reading a position",
          text: [
            "Here a white knight stands on f3 and a black bishop on c5.",
            "Moves are written with these names. Nf3 means a knight goes to f3; a capture adds an x, so Bxf3 means a bishop takes on f3.",
          ],
          fen: "8/8/8/2b5/8/5N2/8/8",
          lit: ["f3", "c5"],
          caption: "The knight on f3, the bishop on c5.",
        },
      ],
      practice: [
        {
          fen: "6k1/5ppp/8/3q4/8/8/5PPP/3R2K1 w - - 0 1",
          line: ["Rxd5"],
          title: "Find d5",
          prompt: "The black queen stands on d5. Your rook on d1 can take it.",
        },
        {
          fen: "r5k1/5ppp/8/8/8/6P1/5P1P/6KB w - - 0 1",
          line: ["Bxa8"],
          title: "Find a8",
          prompt: "A black rook stands in the corner, on a8. Your bishop on h1 can take it.",
        },
        {
          fen: "6k1/6pp/4n3/8/8/8/5PPP/4R1K1 w - - 0 1",
          line: ["Rxe6"],
          title: "Find e6",
          prompt: "A black knight stands on e6, with nothing guarding it. Take it.",
        },
      ],
    },
    {
      id: "lines",
      name: "Files, ranks and diagonals",
      steps: [
        {
          title: "Files run up the board",
          text: [
            "A file is a column, from your side to your opponent's. The d-file runs from d1 to d8.",
            "A file with no pawns on it is open: rooks love open files.",
          ],
          fen: "8/8/8/8/8/8/8/8",
          arrows: ["d1-d8"],
          caption: "The d-file, from d1 to d8.",
        },
        {
          title: "Ranks run across",
          text: [
            "A rank is a row. White's pieces start on the first rank and White's pawns on the second; Black's start on the eighth and seventh.",
          ],
          fen: "8/8/8/8/8/8/8/8",
          arrows: ["a4-h4"],
          caption: "The fourth rank, from a4 to h4.",
        },
        {
          title: "Diagonals run corner-wise",
          text: [
            "A diagonal is a line of squares of one colour, touching at their corners.",
            "The two longest, a1–h8 and h1–a8, cross the middle of the board.",
          ],
          fen: "8/8/8/8/8/8/8/8",
          arrows: ["a1-h8", "h1-a8"],
          caption: "The two long diagonals.",
        },
        {
          title: "The centre",
          text: [
            "The four squares in the middle, d4, e4, d5 and e5, are the centre. A piece there reaches the most squares, so both players fight for them from the first move.",
          ],
          key: "Pieces are strongest in the centre.",
          fen: "8/8/8/8/8/8/8/8",
          lit: ["d4", "e4", "d5", "e5"],
          caption: "The centre: d4, e4, d5 and e5.",
        },
      ],
      practice: [
        {
          fen: "2k5/7b/8/8/8/8/1K6/7R w - - 0 1",
          line: ["Rxh7"],
          title: "Along the file",
          prompt: "Your rook on h1 looks up the h-file. Take the bishop at the end of it.",
        },
        {
          fen: "6k1/5pp1/7p/8/8/R6n/5P1P/2K5 w - - 0 1",
          line: ["Rxh3"],
          title: "Along the rank",
          prompt: "Your rook on a3 looks along the third rank. Take the knight on h3.",
        },
        {
          fen: "2k4r/pp6/8/8/8/1P6/PB6/6K1 w - - 0 1",
          line: ["Bxh8"],
          title: "Along the diagonal",
          prompt: "Your bishop on b2 looks down the long diagonal. Take the rook in the far corner.",
        },
      ],
    },
    {
      id: "setup",
      name: "Setting up the pieces",
      steps: [
        {
          title: "Rooks, knights, bishops",
          text: [
            "The rooks stand in the corners, the knights beside them, then the bishops.",
            "Black's pieces face White's, file for file.",
          ],
          fen: "rnb2bnr/8/8/8/8/8/8/RNB2BNR",
          caption: "From the corners inward: rook, knight, bishop.",
        },
        {
          title: "The queen on her own colour",
          text: [
            "The white queen goes on the light square d1, the black queen on the dark square d8. Each king takes the square left beside its queen, on the e-file.",
          ],
          key: "The queen on her own colour.",
          fen: "rnbqkbnr/8/8/8/8/8/8/RNBQKBNR",
          lit: ["d1", "d8"],
          caption: "The queens on d1 and d8, the kings on e1 and e8.",
        },
        {
          title: "Pawns in front, White first",
          text: [
            "Eight pawns stand in front of each side's pieces: on the second rank for White, the seventh for Black.",
            "White always makes the first move. Then the players take turns, one move each.",
          ],
          fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
          caption: "The starting position.",
        },
      ],
      practice: [
        {
          fen: fenAfter("e4 e5 Nf3 Qh4"),
          line: ["Nxh4"],
          title: "The queen left d8 too soon",
          prompt: "Black's queen came out from d8 to h4, next to your knight. Take her.",
        },
        {
          fen: fenAfter("e4 Nc6 d4 Nxd4"),
          line: ["Qxd4"],
          title: "From d1 up the d-file",
          prompt: "Black's knight took your pawn on d4. Your queen still guards that square.",
        },
      ],
    },
  ],
};
