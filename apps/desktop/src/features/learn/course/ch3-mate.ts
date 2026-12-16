import { fenAfter } from "../../../chess/lesson";
import type { Chapter } from "./types";

export const MATE: Chapter = {
  num: "III",
  title: "Check and mate",
  summary: "Attacking the king, answering the attack, and winning the game.",
  lessons: [
    {
      id: "check",
      name: "Check",
      steps: [
        {
          title: "The king is attacked",
          text: [
            "A piece that attacks the enemy king gives check. The rook on e1 checks the king on e8.",
            "Check must be answered at once: no other move is allowed.",
          ],
          fen: "4k3/8/8/8/8/8/8/4R1K1 b - - 0 1",
          arrows: ["e1-e8"],
          caption: "Re1 checks the king on e8.",
        },
        {
          title: "A check that does two things",
          text: [
            "A check is strongest when it attacks something else at the same time. The opponent must save the king, and loses the other piece.",
          ],
          key: "Look at every check you can give.",
          fen: "r5k1/6pp/5p2/3Q4/8/8/6PP/6K1 b - - 0 1",
          arrows: ["d5-g8", "d5-a8"],
          caption: "Qd5+ checks the king and attacks the rook on a8.",
        },
      ],
      practice: [
        {
          fen: "r5k1/6pp/5p2/8/8/8/6PP/3Q2K1 w - - 0 1",
          line: ["Qd5+", "Kf8", "Qxa8+"],
          title: "Check, then take",
          prompt: "One queen move checks the king and attacks the rook.",
        },
        {
          fen: "3k3r/8/8/6N1/8/8/6PP/6K1 w - - 0 1",
          line: ["Nf7+", "Ke7", "Nxh8"],
          title: "A knight's check",
          prompt: "Your knight can check the king and attack the rook from the same square.",
        },
      ],
    },
    {
      id: "out-of-check",
      name: "Getting out of check",
      steps: [
        {
          title: "Three ways out",
          text: [
            "There are three ways out of check: move the king, put a piece in between, or take the piece that gives check.",
            "Taking the checking piece is often the best, when it is safe.",
          ],
          key: "Move, block or capture.",
          fen: "4r1k1/5ppp/8/8/8/3B4/5PPP/6K1 w - - 0 1",
          arrows: ["e8-e1"],
          caption: "The rook will check along the e-file. The bishop can block on f1.",
        },
        {
          title: "Check from a knight",
          text: ["A knight's check cannot be blocked, because the knight jumps. Move the king or take the knight."],
          fen: "6k1/8/8/8/8/5n2/5P1P/6K1 w - - 0 1",
          arrows: ["f3-g1"],
          caption: "Nf3+: no piece can step in between.",
        },
      ],
      practice: [
        {
          fen: "6k1/5ppp/1q6/8/8/5P2/6PP/1R4K1 w - - 0 1",
          line: ["Rxb6"],
          title: "Take the checker",
          prompt: "The black queen gives check from b6, and nothing guards her.",
        },
        {
          fen: "r5k1/5ppp/8/8/8/5n2/3Q1PPP/6K1 w - - 0 1",
          line: ["gxf3"],
          title: "A knight's check",
          prompt: "The knight checks your king and attacks your queen. Answer both.",
        },
        {
          fen: "6k1/5ppp/8/R7/8/3B4/5PPP/4r1K1 w - - 0 1",
          line: ["Bf1"],
          title: "Block it",
          prompt: "Your king has no square to go to. Put a piece in the way.",
        },
      ],
    },
    {
      id: "checkmate",
      name: "Checkmate",
      steps: [
        {
          title: "Check with no way out",
          text: [
            "When the king is in check and no move gets him out, it is checkmate, and the game is over.",
            "Here the rook checks along the back rank. The king's own pawns stop him from stepping up, and nothing can block or take the rook.",
          ],
          key: "Checkmate wins the game, whatever the material.",
          fen: "4R1k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1",
          arrows: ["e8-g8"],
          lit: ["g8"],
          caption: "Re8#: checkmate on the back rank.",
        },
        {
          title: "The king helps",
          text: [
            "A queen alone cannot mate a king. With her own king beside her she can: the king guards the squares the queen does not.",
          ],
          fen: "7k/6Q1/6K1/8/8/8/8/8 b - - 0 1",
          lit: ["h8"],
          caption: "Qg7#: the queen is guarded by her king.",
        },
      ],
      practice: [
        {
          fen: "6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1",
          line: ["Re8#"],
          title: "Mate in one",
          prompt: "The black king is shut in by his own pawns.",
          goal: "mate",
        },
        {
          fen: "2k5/8/2K5/8/8/8/8/6Q1 w - - 0 1",
          line: ["Qg8#"],
          title: "Mate in one",
          prompt: "Your king guards the squares in front of his. Mate with the queen.",
          goal: "mate",
        },
        {
          fen: fenAfter("e4 e5 Bc4 Nc6 Qh5 Nf6"),
          line: ["Qxf7#"],
          title: "Mate in one",
          prompt: "Black forgot the pawn on f7. Your queen and bishop both aim at it.",
          goal: "mate",
        },
      ],
    },
  ],
};
