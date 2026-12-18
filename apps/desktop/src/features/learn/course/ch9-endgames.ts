import type { Chapter } from "./types";

export const ENDGAMES: Chapter = {
  num: "IX",
  title: "Simple endgames",
  summary: "When few pieces are left: kings, pawns, and the races between them.",
  lessons: [
    {
      id: "king-and-pawn",
      name: "King and pawn",
      steps: [
        {
          title: "The king goes first",
          text: [
            "A pawn alone is caught by the enemy king. Walk your king in front of it and let the pawn follow: the king clears the way.",
          ],
          key: "King in front, pawn behind.",
          fen: "8/8/4k3/8/8/3K4/4P3/8 w - - 0 1",
          arrows: ["d3-e4"],
          caption: "Ke4: the king steps in front of his pawn.",
        },
        {
          title: "The sixth rank",
          text: [
            "With your king on the sixth rank, in front of the pawn or beside it, the pawn queens whoever is to move (except a rook's pawn, which often draws). The black king cannot hold every square.",
          ],
          fen: "4k3/8/4K3/4P3/8/8/8/8 b - - 0 1",
          lit: ["d6", "e6", "f6"],
          caption: "The king on e6: White wins.",
        },
      ],
      practice: [
        {
          fen: "8/8/8/8/2k5/8/3KP3/8 w - - 0 1",
          line: ["Ke3"],
          title: "Lead with the king",
          prompt: "Only one king move wins. Get in front of the pawn.",
        },
        {
          fen: "8/8/4k3/8/3K4/8/4P3/8 w - - 0 1",
          line: ["Ke4"],
          title: "Lead with the king",
          prompt: "Pushing the pawn now would only draw.",
        },
        {
          fen: "4k3/8/8/4PK2/8/8/8/8 w - - 0 1",
          line: ["Ke6"],
          title: "To the sixth rank",
          prompt: "Bring your king to the sixth rank, in front of the pawn or beside it.",
        },
      ],
    },
    {
      id: "opposition",
      name: "The opposition",
      steps: [
        {
          title: "Face to face",
          text: [
            "When the two kings stand on one file with one square between them, neither may step forward. Whoever has to move must give way.",
            "The king that does not have to move holds the opposition.",
          ],
          key: "Make your move so that the opponent has to give way.",
          fen: "8/8/8/3k4/8/3K4/8/8 b - - 0 1",
          lit: ["d4"],
          caption: "Black to move: White has the opposition.",
        },
        {
          title: "Through the gap",
          text: ["When the defending king gives way, yours walks past it, and the pawn follows behind."],
          fen: "8/8/8/2k5/8/3K4/3P4/8 w - - 0 1",
          arrows: ["d3-e4"],
          caption: "The black king stepped aside: Ke4 goes past.",
        },
      ],
      practice: [
        {
          fen: "8/8/8/3k4/8/8/3KP3/8 w - - 0 1",
          line: ["Kd3"],
          title: "Take the opposition",
          prompt: "Put your king face to face with his.",
        },
        {
          fen: "8/8/8/4k3/8/3K4/4P3/8 w - - 0 1",
          line: ["Ke3"],
          title: "Take the opposition",
          prompt: "One king move wins; all the others draw.",
        },
      ],
    },
    {
      id: "square",
      name: "The rule of the square",
      steps: [
        {
          title: "Draw the square",
          text: [
            "Can a king catch a pawn running to queen? Draw a square: one side from the pawn to its promotion square, the rest drawn sideways towards the king.",
            "If the king can step into the square, he catches the pawn. If not, the pawn queens.",
          ],
          key: "Inside the square, the king catches the pawn.",
          fen: "8/8/8/8/P7/5k2/8/8",
          lit: ["a4", "e4", "e8", "a8"],
          arrows: ["a4-a8"],
          caption: "The square of the pawn on a4: from a4 to e8.",
        },
        {
          title: "Count the move",
          text: [
            "Who is to move matters. When the pawn moves, its square shrinks by one rank, and the king may be left outside.",
          ],
          fen: "8/8/8/P7/5k2/8/8/8",
          lit: ["a5", "d5", "d8", "a8"],
          caption: "After a5 the square runs from a5 to d8: the king on f4 is outside.",
        },
      ],
      practice: [
        {
          fen: "8/8/8/8/P4k2/8/8/K7 w - - 0 1",
          line: ["a5"],
          title: "Run!",
          prompt: "Your king is far away. Can your pawn outrun Black's king on its own?",
        },
        {
          fen: "8/8/8/8/P7/5k2/8/7K b - - 0 1",
          line: ["Ke4"],
          title: "Catch the pawn",
          prompt: "Black to move. Step into the square.",
        },
      ],
    },
    {
      id: "cut-off",
      name: "Cutting off the king",
      steps: [
        {
          title: "A wall made by the rook",
          text: [
            "A rook beats a lone pawn, but only if the pawn's king cannot come to help it. Your own king may be far away.",
            "So first build a wall: put the rook on a file or a rank between the enemy king and the pawn. A king may not step onto a square the rook attacks.",
          ],
          key: "Cut the king off first, then bring your own king.",
          fen: "8/1K6/8/8/5k2/2p5/8/4R3",
          arrows: ["e1-e8"],
          lit: ["e2", "e3", "e4", "e5"],
          caption: "The rook on the e-file: the black king cannot cross to the pawn.",
        },
        {
          title: "Along a rank",
          text: [
            "A rank works as well as a file. The rook on the third rank keeps the king off the squares beside and in front of the pawn.",
            "Behind the pawn is another good place: from there the rook stops it all the way to the last rank.",
          ],
          fen: "8/1K6/8/8/5k2/2p4R/8/8",
          arrows: ["h3-d3"],
          caption: "The rook on the third rank: the king stays above it.",
        },
        {
          title: "Then the king walks in",
          text: [
            "While the wall holds, your king walks to the pawn. Together king and rook win it, and a rook alone mates.",
            "Move the king first and the enemy king reaches the pawn: then it is often a draw.",
          ],
          fen: "8/8/8/2K5/5k2/2p5/8/4R3",
          arrows: ["c5-c4"],
          caption: "The white king comes; the black king is still on the wrong side of the wall.",
        },
      ],
      practice: [
        {
          fen: "8/1K6/8/8/5k2/2p5/8/7R w - - 0 1",
          line: ["Re1"],
          title: "Build the wall",
          prompt: "Your king is far from the pawn. Keep the black king away from it with the rook.",
        },
        {
          fen: "1K6/8/8/8/3p4/6k1/8/7R w - - 0 1",
          line: ["Rf1"],
          title: "Cut him off",
          prompt: "A king move comes too late. Use the rook first.",
        },
      ],
    },
  ],
};
