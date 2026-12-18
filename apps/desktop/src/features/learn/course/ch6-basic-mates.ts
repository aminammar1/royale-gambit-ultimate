import type { Chapter } from "./types";

export const BASIC_MATES: Chapter = {
  num: "VI",
  title: "Basic mates",
  summary: "How to finish the game once you are a queen or a rook ahead.",
  lessons: [
    {
      id: "queen-mate",
      name: "Queen and king",
      steps: [
        {
          title: "Shrink the box",
          text: [
            "The queen alone can push the king back. Put her a knight's move away from him: he keeps fewer and fewer squares and walks to the edge.",
          ],
          fen: "8/8/8/4k3/8/8/2Q5/4K3 w - - 0 1",
          arrows: ["c2-c6"],
          caption: "Qc6 leaves the king a smaller box.",
        },
        {
          title: "Bring the king",
          text: [
            "Once the black king is on the edge, stop pushing and bring your own king up. Mate comes when your king guards the squares beside the queen.",
            "Watch for stalemate at every move: leave him a square until you give the mate.",
          ],
          key: "First the edge, then your king, then the mate.",
          fen: "7k/4Q3/8/6K1/8/8/8/8 w - - 0 1",
          arrows: ["g5-g6"],
          caption: "Kg6, and mate follows.",
        },
      ],
      practice: [
        {
          fen: "7k/8/6K1/8/8/8/Q7/8 w - - 0 1",
          line: ["Qa8#"],
          title: "Mate in one",
          prompt: "Your king covers the squares in front of his.",
          goal: "mate",
        },
        {
          fen: "k7/8/1K6/8/8/8/7Q/8 w - - 0 1",
          line: ["Qh8#"],
          title: "Mate in one",
          prompt: "The king is in the corner. Close the last rank.",
          goal: "mate",
        },
        {
          fen: "4k3/8/4K3/8/8/8/8/1Q6 w - - 0 1",
          line: ["Qb8#"],
          title: "Mate in one",
          prompt: "The kings face each other. Your queen does the rest.",
          goal: "mate",
        },
      ],
    },
    {
      id: "two-rooks",
      name: "Two rooks",
      steps: [
        {
          title: "The ladder",
          text: [
            "Two rooks mate without the king's help. One rook guards a rank, the other checks on the next one, and the king steps back.",
            "Then the rooks swap roles and climb, rank by rank, until the king is on the edge.",
          ],
          key: "One rook guards, the other checks.",
          fen: "8/8/8/4k3/R7/7R/8/4K3 w - - 0 1",
          arrows: ["h3-h5"],
          caption: "Rh5+: the rook on a4 keeps the king from coming back.",
        },
        {
          title: "Out of reach",
          text: [
            "If the king comes close to a rook, move it to the far side of the board. A rook checks just as well from a distance.",
          ],
          fen: "8/8/4k3/8/R7/7R/8/4K3 b - - 0 1",
          caption: "Keep the rooks away from the king.",
        },
      ],
      practice: [
        {
          fen: "6k1/R7/8/8/8/8/8/1R4K1 w - - 0 1",
          line: ["Rb8#"],
          title: "Mate in one",
          prompt: "One rook holds the seventh rank.",
          goal: "mate",
        },
        {
          fen: "7R/8/8/k7/8/8/8/1R4K1 w - - 0 1",
          line: ["Ra8#"],
          title: "Mate in one",
          prompt: "The king is on the a-file and the b-file is closed.",
          goal: "mate",
        },
        {
          fen: "1k6/7R/8/8/8/8/8/6RK w - - 0 1",
          line: ["Rg8#"],
          title: "Mate in one",
          prompt: "Climb the last step of the ladder.",
          goal: "mate",
        },
      ],
    },
    {
      id: "rook-mate",
      name: "Rook and king",
      steps: [
        {
          title: "The kings face each other",
          text: [
            "A rook needs its king. Drive the black king to the edge, then bring your king in front of his, with one square between.",
            "Now a check along the edge is mate.",
          ],
          key: "King in front of king, then check on the edge.",
          fen: "4k3/8/4K3/8/8/8/8/7R w - - 0 1",
          arrows: ["h1-h8"],
          caption: "Rh8#.",
        },
        {
          title: "Wait a move",
          text: [
            "Often the black king steps aside instead of facing yours. Then a quiet rook move along its rank, a waiting move, makes him come back.",
          ],
          fen: "5k2/8/4K3/8/8/8/8/7R w - - 0 1",
          arrows: ["h1-g1"],
          caption: "Rg1: the king must step back in front of yours.",
        },
      ],
      practice: [
        {
          fen: "7k/8/6K1/8/8/8/8/R7 w - - 0 1",
          line: ["Ra8#"],
          title: "Mate in one",
          prompt: "Your king keeps his king on the edge.",
          goal: "mate",
        },
        {
          fen: "3k4/8/3K4/8/8/8/8/7R w - - 0 1",
          line: ["Rh8#"],
          title: "Mate in one",
          prompt: "The kings face each other.",
          goal: "mate",
        },
        {
          fen: "8/8/8/8/8/1K6/7R/k7 w - - 0 1",
          line: ["Rh1#"],
          title: "Mate in one",
          prompt: "The king is in the corner and the second rank is closed.",
          goal: "mate",
        },
      ],
    },
    {
      id: "back-rank",
      name: "The back-rank mate",
      steps: [
        {
          title: "Shut in by his own pawns",
          text: [
            "A castled king behind three pawns has no square to step to. A rook or a queen checking along the back rank mates him.",
          ],
          fen: "3R2k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1",
          arrows: ["d8-g8"],
          caption: "Rd8#.",
        },
        {
          title: "Make a window",
          text: [
            "The cure is a pawn move: h3 or g3 gives the king a square, often called a window. Make it before your back rank is attacked.",
          ],
          key: "Give your king a window before he needs it.",
          fen: "6k1/5pp1/7p/8/8/7P/5PP1/6K1 w - - 0 1",
          lit: ["h7", "h2"],
          caption: "Both kings have a window.",
        },
      ],
      practice: [
        {
          fen: "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1",
          line: ["Rd8#"],
          title: "Mate in one",
          prompt: "The black king has no window.",
          goal: "mate",
        },
        {
          fen: "2r3k1/5ppp/8/8/8/8/5PPP/2R1R1K1 w - - 0 1",
          line: ["Rxc8#"],
          title: "Mate in one",
          prompt: "One black rook guards the back rank. Two of yours attack it.",
          goal: "mate",
        },
        {
          fen: "6k1/5ppp/8/8/1Q6/8/5PPP/6K1 w - - 0 1",
          line: ["Qb8#"],
          title: "Mate in one",
          prompt: "The queen mates on the back rank too.",
          goal: "mate",
        },
        {
          fen: "3Q4/3p1kqp/n2Rp3/p1p2p2/2P5/PP6/5PPP/R5K1 b - - 0 31",
          line: ["Qxa1+", "Rd1", "Qxd1#"],
          title: "Mate in two",
          prompt: "From a real game. White's back rank has no window, and the rook on a1 is loose.",
          goal: "mate",
        },
      ],
    },
  ],
};
