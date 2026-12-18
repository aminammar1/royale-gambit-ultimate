import type { Chapter } from "./types";

// Puzzles marked "from a real game" come from the Lichess puzzle database (CC0), as bundled with
// the Puzzles page (src/features/puzzles/starter.json), from the position after the first move.
export const TACTICS: Chapter = {
  num: "VII",
  title: "Tactics",
  summary: "Win material with one move that does two things at once.",
  lessons: [
    {
      id: "forks",
      name: "Forks",
      steps: [
        {
          title: "One piece, two targets",
          text: [
            "A fork is one piece attacking two at once. Your opponent can save only one of them.",
            "Here the queen on d4 attacks both the rook on a7 and the bishop on h8.",
          ],
          fen: "7b/r7/8/8/3Q4/8/8/8",
          arrows: ["d4-a7", "d4-h8"],
          caption: "Qd4 forks the rook and the bishop.",
        },
        {
          title: "Two targets, one move",
          text: [
            "The knight jumped to c7: it gives check and it hits the rook on a8.",
            "Black must answer the check first. The king steps away, and the knight takes the rook.",
          ],
          key: "Look for two loose pieces, or a piece and the king, that one of your pieces could hit from the same square.",
          fen: "r3k3/2N5/8/8/8/8/8/4K3 b - - 0 1",
          arrows: ["c7-e8", "c7-a8"],
          lit: ["b5", "c7"],
          caption: "Nb5–c7+: the king and the rook are both attacked.",
        },
        {
          title: "The pawn fork",
          text: ["Even a pawn forks. Pushed between two pieces, it attacks both, and it is worth less than either."],
          fen: "8/8/2n1n3/3P4/8/8/8/8",
          arrows: ["d5-c6", "d5-e6"],
          caption: "The pawn on d5 attacks both knights.",
        },
      ],
      practice: [
        {
          fen: "2q3k1/5ppp/8/3N4/8/8/5PPP/6K1 w - - 0 1",
          line: ["Ne7+", "Kf8", "Nxc8"],
          title: "Find the fork",
          prompt: "One knight move wins the queen.",
        },
        {
          fen: "6k1/5ppp/2n1n3/8/3P4/8/5PPP/6K1 w - - 0 1",
          line: ["d5", "Ne5", "dxe6"],
          title: "A pawn fork",
          prompt: "One pawn step attacks both knights.",
        },
        {
          fen: "6k1/5pp1/7p/pp1N1r2/3P4/6P1/7P/5BK1 w - - 2 34",
          line: ["Ne7+", "Kf8", "Nxf5"],
          title: "Find the fork",
          prompt: "From a real game. Check the king and hit the rook.",
        },
        {
          fen: "2r3k1/1p4p1/p4pp1/1N3q2/3R4/6P1/PP3PP1/3R2K1 w - - 2 34",
          line: ["Nd6", "Qe6", "Nxc8"],
          title: "Find the fork",
          prompt: "From a real game. The knight hits the queen and the rook together.",
        },
      ],
    },
    {
      id: "pins",
      name: "Pins",
      steps: [
        {
          title: "Pinned to the king",
          text: [
            "The bishop on b5 attacks the knight on c6, and behind the knight stands the king.",
            "The knight may not move: it would leave the king in check. It is pinned.",
          ],
          fen: "4k3/8/2n5/1B6/8/8/8/4K3 b - - 0 1",
          arrows: ["b5-e8"],
          lit: ["c6"],
          caption: "Bb5 pins the knight to the king.",
        },
        {
          title: "Pinned to the queen",
          text: [
            "When the piece behind is the queen, the pinned piece may move, but then the queen is lost. It is almost as stuck.",
          ],
          fen: "3qk3/8/8/3n4/8/8/8/3RK3 b - - 0 1",
          arrows: ["d1-d8"],
          lit: ["d5"],
          caption: "The rook pins the knight to the queen.",
        },
        {
          title: "Attack what is pinned",
          text: ["A pinned piece cannot run away. Attack it once more, with a pawn if you can, and it falls."],
          key: "Pin it, then attack it.",
          fen: "4k3/8/2n5/1B6/3P4/8/8/4K3 w - - 0 1",
          arrows: ["d4-d5"],
          caption: "d5 attacks the pinned knight: it cannot move.",
        },
      ],
      practice: [
        {
          fen: "4k3/pp3ppp/2n5/1B6/3P4/8/PP3PP1/6K1 w - - 0 1",
          line: ["d5"],
          title: "Attack the pinned piece",
          prompt: "The knight on c6 is pinned to its king.",
        },
        {
          fen: "2b3rk/1p1pqp1p/2r4P/p1n1PBpR/P2Q4/6B1/1PP2PP1/2KR4 b - - 6 28",
          line: ["Nb3+", "Kb1", "Nxd4"],
          title: "Use the pin",
          prompt: "From a real game. The pawn on c2 is pinned by your rook on c6: it cannot take on b3.",
        },
        {
          fen: "r2qk1r1/1p2bp2/2pp4/p3nP2/P2Q4/2N5/1PP2PPB/4RRK1 b q - 0 19",
          line: ["Nf3+", "Kh1", "Nxd4"],
          title: "Use the pin",
          prompt: "From a real game. White's queen is loose, and the pawn on g2 is pinned.",
        },
      ],
    },
    {
      id: "skewers",
      name: "Skewers",
      steps: [
        {
          title: "The big piece in front",
          text: [
            "A skewer is a pin the other way round: the more valuable piece stands in front.",
            "The king must step out of the check, and the rook behind him is taken.",
          ],
          key: "Check the king, take what stood behind him.",
          fen: "8/8/8/8/r3k2R/8/8/8",
          arrows: ["h4-a4"],
          caption: "Rh4+ checks the king; the rook on a4 falls next.",
        },
        {
          title: "On the diagonal",
          text: ["Bishops and queens skewer along the diagonals."],
          fen: "6r1/8/4k3/8/2B5/8/8/8",
          arrows: ["c4-g8"],
          caption: "Bc4+: the king moves, the rook on g8 is taken.",
        },
      ],
      practice: [
        {
          fen: "8/8/8/8/r3k3/8/5K2/7R w - - 0 1",
          line: ["Rh4+", "Kd5", "Rxa4"],
          title: "Find the skewer",
          prompt: "The king and the rook stand on the same rank.",
        },
        {
          fen: "6r1/p7/4k3/8/8/8/PP3K2/5B2 w - - 0 1",
          line: ["Bc4+", "Kd6", "Bxg8"],
          title: "Find the skewer",
          prompt: "The king and the rook stand on the same diagonal.",
        },
        {
          fen: "5Q2/7p/pq2k3/1p6/1Pr2p2/P6P/5PP1/6K1 w - - 0 35",
          line: ["Qh6+", "Kd7", "Qxb6"],
          title: "Find the skewer",
          prompt: "From a real game. Check the king and win the queen behind him.",
        },
      ],
    },
    {
      id: "discovered",
      name: "Discovered attacks",
      steps: [
        {
          title: "Move one, uncover another",
          text: [
            "When a piece moves out of the way, the piece behind it may attack. That is a discovered attack: two pieces act with one move.",
          ],
          fen: "4k3/8/8/8/4B3/8/8/4R1K1 w - - 0 1",
          arrows: ["e4-h7", "e1-e8"],
          caption: "Wherever the bishop goes, the rook gives check.",
        },
        {
          title: "Discovered check",
          text: [
            "If the uncovered piece gives check, the piece that moved may go anywhere, even take a guarded piece: the opponent must deal with the check first.",
          ],
          key: "A discovered check lets the other piece run riot.",
          fen: "r3k3/7q/8/8/4B3/8/5PPP/4R1K1 w - - 0 1",
          arrows: ["e4-h7", "e1-e8"],
          caption: "Bxh7+: the bishop takes the queen while the rook checks.",
        },
      ],
      practice: [
        {
          fen: "r3k3/7q/8/8/4B3/8/5PPP/4R1K1 w - - 0 1",
          line: ["Bxh7+"],
          title: "Discovered check",
          prompt: "Move the bishop out of the rook's way, and take something on the way.",
        },
        {
          fen: "2kr3r/p1pp1Qp1/1p2p3/3bP2P/6P1/2qB2R1/P1P5/1K1R4 w - - 1 22",
          line: ["Ba6+", "Kb8", "Rxc3"],
          title: "Discovered attack",
          prompt: "From a real game. The bishop moves with check, and the rook behind it is set free.",
        },
        {
          fen: "1r1q1rk1/1p3p1p/p2p1b2/2p2pB1/P7/2NP2Q1/BP4PP/n5K1 w - - 2 19",
          line: ["Bxf6#"],
          title: "Discovered mate",
          prompt: "From a real game. The bishop moves, and the queen behind it mates.",
          goal: "mate",
        },
      ],
    },
  ],
};
