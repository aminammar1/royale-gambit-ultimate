import type { Chapter } from "./types";

export const SPECIAL: Chapter = {
  num: "IV",
  title: "Castling, en passant and promotion",
  summary: "Three special moves that every player must know.",
  lessons: [
    {
      id: "castling",
      name: "Castling",
      steps: [
        {
          title: "Two pieces in one move",
          text: [
            "Castling moves the king two squares towards a rook, and the rook jumps over the king to the square beside him.",
            "It tucks the king away and brings the rook to the middle, in one move.",
          ],
          fen: "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1",
          arrows: ["e1-g1", "h1-f1"],
          caption: "Kingside castling, O-O: the king to g1, the rook to f1.",
        },
        {
          title: "The long side",
          text: [
            "Castling queenside, written O-O-O, puts the king on c1 and the rook on d1. The rook has three squares to cross.",
          ],
          fen: "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1",
          arrows: ["e1-c1", "a1-d1"],
          caption: "Queenside castling, O-O-O: the king to c1, the rook to d1.",
        },
        {
          title: "When you may castle",
          text: [
            "Neither the king nor that rook may have moved before, and the squares between them must be empty.",
            "And the king may not castle out of check, through check, or into check. Here the bishop on c4 watches f1, so White cannot castle kingside yet.",
          ],
          key: "Not out of check, not through check, not into check.",
          fen: "4k3/8/8/8/2b5/8/8/4K2R w K - 0 1",
          arrows: ["c4-f1"],
          lit: ["f1"],
          caption: "f1 is attacked: no castling this move.",
        },
      ],
      practice: [
        {
          fen: "2rkr3/2p1p3/8/8/8/8/PP6/R3K3 w Q - 0 1",
          line: ["O-O-O#"],
          title: "Mate in one",
          prompt: "The black king is boxed in by his own pieces. Castling mates.",
          goal: "mate",
        },
        {
          fen: "4rkr1/4p1p1/8/8/8/8/P7/4K2R w K - 0 1",
          line: ["O-O#"],
          title: "Mate in one",
          prompt: "The f-file is open all the way to the black king. Castling mates.",
          goal: "mate",
        },
      ],
    },
    {
      id: "en-passant",
      name: "En passant",
      steps: [
        {
          title: "The two-square step",
          text: [
            "A pawn on its first move may go two squares. Here Black's pawn goes from d7 to d5, right past White's pawn on e5.",
          ],
          fen: "4k3/3p4/8/4P3/8/8/8/4K3 b - - 0 1",
          arrows: ["d7-d5"],
          caption: "Black plays d7–d5.",
        },
        {
          title: "Taken in passing",
          text: [
            "White's pawn may take it as if it had moved only one square: it goes to d6 and the pawn on d5 leaves the board. This is en passant, French for in passing.",
            "It is allowed only on the very next move, and only by a pawn standing beside the one that stepped two squares.",
          ],
          key: "Now or never: en passant is only possible at once.",
          fen: "4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2",
          arrows: ["e5-d6"],
          lit: ["d5"],
          caption: "exd6: the pawn on d5 is taken.",
        },
      ],
      practice: [
        {
          fen: "7k/8/8/3pP3/8/8/8/1K6 w - d6 0 2",
          line: ["exd6"],
          title: "Take in passing",
          prompt: "Black's pawn just stepped two squares past yours. Take it and run.",
        },
        {
          fen: "8/8/8/8/5pP1/4k3/8/3K4 b - g3 0 1",
          line: ["fxg3"],
          title: "Take in passing",
          prompt:
            "White's pawn went two squares to g4. Black takes it in passing, and no king can stop the pawn that is left.",
        },
      ],
    },
    {
      id: "promotion",
      name: "Promotion",
      steps: [
        {
          title: "Reach the far side",
          text: [
            "A pawn that reaches the last rank must become a queen, a rook, a bishop or a knight, of its own colour. The pawn leaves the board and the new piece takes its square.",
            "Almost always it becomes a queen. You may have two queens, or more.",
          ],
          key: "A pawn that walks across the board becomes a queen.",
          fen: "8/4P3/8/8/8/8/8/8",
          arrows: ["e7-e8"],
          caption: "e8=Q: a new queen.",
        },
        {
          title: "Taking on the way",
          text: ["A pawn can also promote by taking a piece on the last rank, diagonally, as it always takes."],
          fen: "r7/1P6/8/8/8/8/8/8",
          arrows: ["b7-a8"],
          caption: "bxa8=Q: the pawn takes the rook and becomes a queen.",
        },
      ],
      practice: [
        {
          fen: "8/4P1k1/8/8/8/8/6K1/8 w - - 0 1",
          line: ["e8=Q"],
          title: "Crown the pawn",
          prompt: "Nothing guards the square in front of your pawn.",
        },
        {
          fen: "rb3k2/1P6/8/8/8/8/5PP1/6K1 w - - 0 1",
          line: ["bxa8=Q"],
          title: "Promote by taking",
          prompt: "The square in front of your pawn is taken. Look to the side.",
        },
      ],
    },
  ],
};
