import { fenAfter } from "../../../chess/lesson";
import type { Chapter } from "./types";

export const OPENINGS: Chapter = {
  num: "VIII",
  title: "Opening principles",
  summary: "Four rules for the first moves, and what happens to those who break them.",
  lessons: [
    {
      id: "centre",
      name: "Take the centre",
      steps: [
        {
          title: "Pawns to the middle",
          text: [
            "Start with a pawn to the centre: e4 or d4. It takes space, and it opens lines for the queen and a bishop.",
          ],
          key: "Begin with a centre pawn.",
          fen: fenAfter("e4"),
          arrows: ["f1-a6", "d1-h5"],
          lit: ["d5", "f5"],
          caption: "1.e4 frees the bishop and the queen, and watches d5 and f5.",
        },
        {
          title: "Fight for it",
          text: [
            "Black answers in the centre too. After 1.e4 e5 each side has a pawn there, and the knights come out to attack and defend them.",
          ],
          fen: fenAfter("e4 e5 Nf3 Nc6"),
          arrows: ["f3-e5", "c6-e5"],
          caption: "1.e4 e5 2.Nf3 Nc6: the knight attacks e5, the other defends it.",
        },
      ],
      practice: [
        {
          fen: fenAfter("e4 e5 Nf3 f6"),
          line: ["Nxe5"],
          title: "A weak defence",
          prompt: "Black's last move, f6, defends e5 badly and weakens the king. Make the most of it.",
        },
        {
          fen: fenAfter("e4 e5 Nf3 Nf6 Nxe5 Nxe4"),
          line: ["Qe2"],
          title: "Copying is dangerous",
          prompt: "Black copied you and took on e4. Attack the knight along the e-file.",
        },
      ],
    },
    {
      id: "develop",
      name: "Develop your pieces",
      steps: [
        {
          title: "Knights and bishops out",
          text: [
            "Bring the knights and bishops off the back rank early: each one you move joins the game. Knights usually go to f3 and c3, before the bishops.",
          ],
          key: "Knights before bishops, and every piece out once.",
          fen: fenAfter("e4 e5 Nf3 Nc6 Bc4 Bc5"),
          lit: ["f3", "c4", "c6", "c5"],
          caption: "Four pieces out after three moves each.",
        },
        {
          title: "Pieces before the queen",
          text: [
            "A queen brought out early is chased by knights and bishops, and every move she makes to escape is a move your opponent develops with.",
          ],
          fen: fenAfter("e4 e5 Qh5 Nc6 Bc4 g6 Qf3 Nf6"),
          arrows: ["f6-e4", "c6-d4"],
          caption: "The queen moved twice; Black's knights came out instead.",
        },
      ],
      practice: [
        {
          fen: fenAfter("e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 Bxd1"),
          line: ["Bxf7+", "Ke7", "Nd5#"],
          title: "Mate in two",
          prompt: "Black took your queen, but your three pieces are out and Black's are not.",
          goal: "mate",
        },
        {
          fen: fenAfter("e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2"),
          line: ["Nf3#"],
          title: "Mate in one",
          prompt: "White grabbed pawns with one knight while the rest stayed home. Black to play.",
          goal: "mate",
        },
      ],
    },
    {
      id: "castle",
      name: "Castle early",
      steps: [
        {
          title: "The king in the middle",
          text: [
            "In the opening the centre files open fast, and a king left on e1 or e8 is checked along them.",
            "Castle within the first ten moves or so: the king goes to safety and a rook comes to the middle.",
          ],
          key: "Castle early, usually on the kingside.",
          fen: fenAfter("e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6"),
          arrows: ["e1-g1"],
          caption: "White has castled; Black should soon do the same.",
        },
        {
          title: "Keep the pawns in front",
          text: [
            "The pawns in front of a castled king are its shield. Moving them, above all the f- and g-pawns, opens lines to your own king.",
          ],
          fen: fenAfter("f3 e5 g4"),
          arrows: ["d8-h4"],
          caption: "1.f3 e5 2.g4: the diagonal to White's king is open.",
        },
      ],
      practice: [
        {
          fen: fenAfter("f3 e5 g4"),
          line: ["Qh4#"],
          title: "Mate in one",
          prompt: "White moved the two pawns that guarded the king. Black to play.",
          goal: "mate",
        },
        {
          fen: fenAfter("e4 e5 Nf3 f6 Nxe5 fxe5"),
          line: ["Qh5+", "Ke7", "Qxe5+"],
          title: "The king in the open",
          prompt: "Black's king has lost its shield. Check it, and win back the knight with interest.",
        },
      ],
    },
    {
      id: "one-move",
      name: "One move per piece",
      steps: [
        {
          title: "Don't waste time",
          text: [
            "In the opening, move each piece once and move on. Every second move of the same piece, or of side pawns, leaves another piece at home.",
          ],
          key: "Develop a new piece with each move.",
          fen: fenAfter("d4 d5 c4 dxc4 e3 b5 a4 c6"),
          lit: ["b5", "c6", "c4"],
          caption: "Black has moved only pawns, three of them on the queenside.",
        },
        {
          title: "Guard f7 and f2",
          text: [
            "At the start the pawn on f7 is guarded only by the king. Quick attacks aim at it: here the queen and the bishop threaten Qxf7, mate.",
            "Block the attack or guard f7. Here g6 does both jobs at once: it shuts the queen out and drives her away.",
          ],
          fen: fenAfter("e4 e5 Bc4 Nc6 Qh5"),
          arrows: ["h5-f7", "c4-f7"],
          caption: "Qh5 and Bc4 both aim at f7.",
        },
      ],
      practice: [
        {
          fen: fenAfter("d4 d5 c4 dxc4 e3 b5 a4 c6 axb5 cxb5"),
          line: ["Qf3"],
          title: "Too many pawn moves",
          prompt: "Black's rook on a8 is loose, and the long diagonal is open.",
        },
        {
          fen: fenAfter("e4 e5 Bc4 Nc6 Qh5"),
          line: ["g6"],
          title: "Stop the mate",
          prompt: "Black to play. White threatens Qxf7, mate. Stop it and drive the queen away.",
        },
      ],
    },
  ],
};
