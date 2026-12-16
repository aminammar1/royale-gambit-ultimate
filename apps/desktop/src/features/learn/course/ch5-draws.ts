import type { Chapter } from "./types";

export const DRAWS: Chapter = {
  num: "V",
  title: "Stalemate and draws",
  summary: "Not every game is won: how a game is drawn, and how to avoid it or reach it.",
  lessons: [
    {
      id: "stalemate",
      name: "Stalemate",
      steps: [
        {
          title: "No move, and no check",
          text: [
            "When the side to move is not in check but has no legal move, the game is stalemate: a draw.",
            "Here Black is to move. The king is not attacked, yet every square around him is.",
          ],
          key: "Stalemate is a draw, even with a queen up.",
          fen: "7k/5Q2/6K1/8/8/8/8/8 b - - 0 1",
          lit: ["h8"],
          caption: "Black to move: stalemate.",
        },
        {
          title: "Leave the king a square",
          text: [
            "When you are far ahead, check before each move that your opponent still has one. With the king alone, that means a square to go to.",
            "Here Qf8 is not stalemate but mate: the king is attacked.",
          ],
          fen: "5Q1k/8/6K1/8/8/8/8/8 b - - 0 1",
          arrows: ["f8-h8"],
          caption: "Qf8#: check, and no way out.",
        },
      ],
      practice: [
        {
          fen: "7k/8/6K1/8/8/8/8/5Q2 w - - 0 1",
          line: ["Qf8#"],
          title: "Mate, not stalemate",
          prompt: "Qf7 would be stalemate. Find the mate.",
          goal: "mate",
        },
        {
          fen: "k7/8/1K6/8/8/8/8/2R5 w - - 0 1",
          line: ["Rc8#"],
          title: "Mate, not stalemate",
          prompt: "The black king has one square left, b8. Take it with a check: Rb1 would be stalemate.",
          goal: "mate",
        },
      ],
    },
    {
      id: "repetition",
      name: "Repetition and fifty moves",
      steps: [
        {
          title: "Three times the same",
          text: [
            "When the same position comes up three times, with the same player to move, the game may be claimed a draw.",
            "It often happens when one side checks again and again and the king cannot escape: perpetual check.",
          ],
          key: "A player who is losing looks for a perpetual check.",
          fen: "6k1/6p1/8/7Q/8/8/rq3PPP/6K1 w - - 0 1",
          arrows: ["h5-e8"],
          caption: "Qe8+, Qh5+, Qe8+…: the checks never end.",
        },
        {
          title: "Fifty moves",
          text: [
            "If fifty moves go by on each side without a pawn moving and without a capture, the game may be claimed a draw too.",
            "So when you are ahead, make progress: push a pawn, take something, or close in on the king.",
          ],
          fen: "8/8/4k3/8/8/3K4/8/R7 w - - 0 1",
          caption: "Rook against king is a win, but not if it takes fifty moves.",
        },
      ],
      practice: [
        {
          fen: "6k1/6p1/8/8/8/8/rq3PPP/4Q1K1 w - - 0 1",
          line: ["Qe8+"],
          title: "Draw by perpetual check",
          prompt: "Black threatens mate and is far ahead. Your queen can check forever.",
        },
      ],
    },
    {
      id: "material",
      name: "Not enough to mate",
      steps: [
        {
          title: "Too little to mate",
          text: [
            "Some pieces cannot mate a lone king, whatever they do: a king alone, a king with one bishop, a king with one knight.",
            "When only that is left on the board, the game is a draw at once.",
          ],
          key: "King and knight, or king and bishop, cannot mate.",
          fen: "8/8/4k3/8/8/2N5/4K3/8 w - - 0 1",
          caption: "King and knight against king: a draw.",
        },
        {
          title: "Enough to mate",
          text: [
            "A queen or a rook is enough, with the king's help. So are two bishops, or a bishop and a knight, though they take skill.",
            "A pawn is enough too, because it can become a queen.",
          ],
          fen: "8/8/4k3/8/8/8/3PK3/8 w - - 0 1",
          caption: "One pawn can be enough: it may become a queen.",
        },
      ],
      practice: [
        {
          fen: "n7/8/8/8/3p4/4K3/8/7k w - - 0 1",
          line: ["Kxd4"],
          title: "Hold the draw",
          prompt: "You have only your king. Stop Black's last pawn and only a knight is left: a draw.",
        },
        {
          fen: "8/8/8/8/8/6Kp/8/b6k w - - 0 1",
          line: ["Kxh3"],
          title: "Take the last pawn",
          prompt: "A bishop alone cannot mate you. Make sure that is all Black keeps.",
        },
      ],
    },
  ],
};
