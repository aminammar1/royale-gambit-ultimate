import type { Chapter } from "./types";

export const PIECES: Chapter = {
  num: "II",
  title: "How the pieces move",
  summary: "Six kinds of piece, each with its own way of moving and of taking.",
  lessons: [
    {
      id: "rook",
      name: "The rook",
      steps: [
        {
          title: "Straight lines",
          text: [
            "The rook moves along its file or its rank, as far as it likes.",
            "From d4 it reaches fourteen squares, wherever it stands on an empty board.",
          ],
          fen: "8/8/8/8/3R4/8/8/8",
          arrows: ["d4-d8", "d4-d1", "d4-a4", "d4-h4"],
          caption: "The rook on d4 and its four lines.",
        },
        {
          title: "Stopped, or taking",
          text: [
            "A rook cannot jump. Its own pawn on d6 stops it at d5.",
            "An enemy piece in its way can be taken: the rook lands on its square and the piece leaves the board. Here Rxf4 takes the knight.",
          ],
          key: "Every piece but the knight stops at the first piece in its way.",
          fen: "8/8/3P4/8/3R1n2/8/8/8",
          arrows: ["d4-d5", "d4-f4"],
          lit: ["f4"],
          caption: "Stopped by its own pawn; it can take the knight.",
        },
      ],
      practice: [
        {
          fen: "4k3/pp1n4/8/8/3R2b1/8/PP6/2K5 w - - 0 1",
          line: ["Rxg4"],
          title: "The free piece",
          prompt: "Your rook can take two pieces. One is guarded by the king; take the other.",
        },
        {
          fen: "6k1/5ppp/8/q6R/8/8/5PPP/6K1 w - - 0 1",
          line: ["Rxa5"],
          title: "Across the board",
          prompt: "Your rook on h5 sees all the way along the fifth rank.",
        },
      ],
    },
    {
      id: "bishop",
      name: "The bishop",
      steps: [
        {
          title: "Diagonals",
          text: [
            "The bishop moves along the diagonals, as far as it likes. Like the rook, it stops at the first piece in its way.",
          ],
          fen: "8/8/8/8/3B4/8/8/8",
          arrows: ["d4-h8", "d4-a7", "d4-a1", "d4-g1"],
          caption: "The bishop on d4 and its four diagonals.",
        },
        {
          title: "One colour for ever",
          text: [
            "A bishop on a dark square stays on dark squares all game, and a light one on light squares.",
            "So each side starts with one bishop of each colour, and they never meet.",
          ],
          key: "A bishop sees only half the board.",
          fen: "8/8/8/8/8/8/8/2B2B2",
          arrows: ["c1-h6", "f1-a6"],
          caption: "The bishop on c1 lives on dark squares, the one on f1 on light squares.",
        },
      ],
      practice: [
        {
          fen: "1k5r/ppp5/8/8/8/2B5/PPP5/1K6 w - - 0 1",
          line: ["Bxh8"],
          title: "The long diagonal",
          prompt: "Your bishop on c3 aims at the corner. What stands there?",
        },
        {
          fen: "6k1/5ppp/8/1n6/8/8/5PPP/5BK1 w - - 0 1",
          line: ["Bxb5"],
          title: "From f1",
          prompt: "A knight stands loose on b5. Your bishop can reach it.",
        },
        {
          fen: "6k1/5ppp/q7/8/8/8/4BPPP/6K1 w - - 0 1",
          line: ["Bxa6"],
          title: "Face to face",
          prompt: "The black queen and your bishop look at each other. It is your move.",
        },
      ],
    },
    {
      id: "queen",
      name: "The queen",
      steps: [
        {
          title: "A rook and a bishop in one",
          text: [
            "The queen moves along files, ranks and diagonals, as far as she likes. She is the strongest piece on the board.",
          ],
          fen: "8/8/8/8/3Q4/8/8/8",
          arrows: ["d4-d8", "d4-d1", "d4-a4", "d4-h4", "d4-h8", "d4-a7", "d4-a1", "d4-g1"],
          caption: "The queen on d4 and her eight lines.",
        },
        {
          title: "What the pieces are worth",
          text: [
            "Count a pawn as 1, a knight or a bishop as 3, a rook as 5 and the queen as 9.",
            "These numbers tell you whether a trade is good: giving a knight for a rook wins two points.",
          ],
          key: "Pawn 1, knight 3, bishop 3, rook 5, queen 9.",
          fen: "8/8/8/8/8/8/8/PNBRQ3",
          caption: "From the smallest to the strongest.",
        },
      ],
      practice: [
        {
          fen: "r5k1/5pp1/7p/8/8/8/5PPP/Q5K1 w - - 0 1",
          line: ["Qxa8+"],
          title: "Up the a-file",
          prompt: "The rook on a8 and your queen on a1 face each other. Take first.",
        },
        {
          fen: "r5k1/5pp1/7p/7n/8/7P/5PP1/3Q2K1 w - - 0 1",
          line: ["Qxh5"],
          title: "Along the diagonal",
          prompt: "A knight stands loose on h5. Your queen can reach it in one move.",
        },
      ],
    },
    {
      id: "king",
      name: "The king",
      steps: [
        {
          title: "One square, any way",
          text: [
            "The king moves one square in any direction. He is the piece the whole game is about: lose him and you lose.",
          ],
          fen: "8/8/8/8/3K4/8/8/8",
          lit: ["c3", "c4", "c5", "d3", "d5", "e3", "e4", "e5"],
          caption: "The king on d4 and the eight squares around him.",
        },
        {
          title: "Never into check",
          text: [
            "A king may never move to a square an enemy piece attacks. So the two kings can never stand side by side: the squares between them are closed to both.",
          ],
          key: "Kings never touch.",
          fen: "8/8/8/3k4/8/3K4/8/8",
          lit: ["c4", "d4", "e4"],
          caption: "Neither king may step onto c4, d4 or e4.",
        },
        {
          title: "The king takes too",
          text: ["The king can take an enemy piece next to him, as long as nothing guards it."],
          fen: "8/8/8/4n3/3K4/8/8/8",
          arrows: ["d4-e5"],
          caption: "The knight on e5 is not guarded: the king takes it.",
        },
      ],
      practice: [
        {
          fen: "8/5k2/8/4n3/3K4/8/2P5/8 w - - 0 1",
          line: ["Kxe5"],
          title: "The loose knight",
          prompt: "A knight stands next to your king with nothing to guard it.",
        },
        {
          fen: "8/8/8/8/8/2Kr4/1P6/7k w - - 0 1",
          line: ["Kxd3"],
          title: "Too close",
          prompt: "A rook gives check right beside your king. Nothing guards it.",
        },
      ],
    },
    {
      id: "knight",
      name: "The knight",
      steps: [
        {
          title: "Two squares, then one",
          text: [
            "The knight moves in an L: two squares along a file or rank, then one to the side. From the middle it has eight squares.",
          ],
          fen: "8/8/8/8/3N4/8/8/8",
          lit: ["b3", "b5", "c2", "c6", "e2", "e6", "f3", "f5"],
          caption: "The knight on d4 and its eight squares.",
        },
        {
          title: "It jumps",
          text: [
            "The knight is the only piece that jumps over others. At the start it is the only piece, besides the pawns, that can move.",
            "It always lands on a square of the other colour.",
          ],
          key: "A knight on the rim is dim: near the edge it reaches fewer squares.",
          fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
          arrows: ["g1-f3", "b1-c3"],
          caption: "Over the pawns: Nf3 and Nc3.",
        },
      ],
      practice: [
        {
          fen: "6k1/5ppp/8/6q1/8/5N2/5PPP/6K1 w - - 0 1",
          line: ["Nxg5"],
          title: "Jump to g5",
          prompt: "The black queen stands where your knight can land.",
        },
        {
          fen: "r5k1/5ppp/1N6/8/8/8/5PPP/6K1 w - - 0 1",
          line: ["Nxa8"],
          title: "Into the corner",
          prompt: "Your knight on b6 can reach a rook.",
        },
        {
          fen: "6k1/5ppp/8/3b4/8/2N5/5PPP/6K1 w - - 0 1",
          line: ["Nxd5"],
          title: "A bishop in reach",
          prompt: "Find the piece your knight can take.",
        },
      ],
    },
    {
      id: "pawn",
      name: "The pawn",
      steps: [
        {
          title: "Forward, one square",
          text: [
            "A pawn moves straight ahead, one square at a time. On its very first move it may go two squares instead.",
            "It never moves backwards.",
          ],
          fen: "8/8/8/8/8/8/4P3/8",
          arrows: ["e2-e4"],
          lit: ["e3"],
          caption: "From e2 a pawn may go to e3 or e4.",
        },
        {
          title: "It takes on the diagonal",
          text: [
            "A pawn takes one square diagonally forward. It cannot take straight ahead: a piece in front simply blocks it.",
            "Here the pawn on e4 can take the knight on d5 or the bishop on f5.",
          ],
          key: "A pawn moves straight and takes diagonally.",
          fen: "8/8/8/3n1b2/4P3/8/8/8",
          arrows: ["e4-d5", "e4-f5"],
          caption: "exd5 or exf5.",
        },
      ],
      practice: [
        {
          fen: "6k1/5ppp/8/5n2/4P3/8/5PPP/6K1 w - - 0 1",
          line: ["exf5"],
          title: "A pawn takes a knight",
          prompt: "Take the knight with the pawn.",
        },
        {
          fen: "6k1/5ppp/8/4q3/3P4/8/5PPP/6K1 w - - 0 1",
          line: ["dxe5"],
          title: "A pawn takes a queen",
          prompt: "The black queen came too close to your pawn.",
        },
      ],
    },
    {
      id: "capturing",
      name: "Capturing",
      steps: [
        {
          title: "Count before you take",
          text: [
            "A piece that is guarded can be taken back. Taking a guarded knight with your queen gives 9 points for 3.",
            "Before you take, look at what guards the piece, and with what you would take it.",
          ],
          fen: "6k1/8/3p4/4n3/3P4/8/4Q3/6K1",
          arrows: ["d6-e5"],
          lit: ["e5"],
          caption: "The pawn on d6 guards the knight on e5.",
        },
        {
          title: "Take with the smallest piece",
          text: [
            "Here both your pawn and your queen attack the knight. Take with the pawn: if Black takes back, you gave a pawn for a knight.",
          ],
          key: "Take a guarded piece only with something worth less.",
          fen: "6k1/8/3p4/4n3/3P4/8/4Q3/6K1",
          arrows: ["d4-e5"],
          caption: "dxe5 wins a knight for a pawn.",
        },
      ],
      practice: [
        {
          fen: "r5k1/5ppp/3p4/4n3/3P4/7P/4QPP1/6K1 w - - 0 1",
          line: ["dxe5"],
          title: "The right piece",
          prompt: "Two of your pieces can take the knight. Pick the one that wins.",
        },
        {
          fen: "6k1/5pp1/1p5p/2b5/3Q2n1/8/5PPP/6K1 w - - 0 1",
          line: ["Qxg4"],
          title: "Guarded or not?",
          prompt: "Your queen is attacked and can take one of two pieces. One of them is guarded.",
        },
        {
          fen: "5k2/p3r1pp/8/3N4/8/8/PP4PP/6K1 w - - 0 1",
          line: ["Nxe7"],
          title: "A good trade",
          prompt: "The rook is guarded, but your knight is worth less.",
        },
      ],
    },
  ],
};
