/**
 * Morphy v. Duke Karl of Brunswick and Count Isouard, Paris 1858 (the Opera Game). One move per
 * section of the page. Placements generated with chess.js from the game's moves.
 */
export type Move = { san: string; move: string; placement: string; note: string };

const m = (san: string, move: string, placement: string, note: string): Move => ({ san, move, placement, note });

export const OPERA = [
  m("1. e4", "e2e4", "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR", "Morphy opens. Paris Opera, 1858."),
  m("2. Nf3", "g1f3", "rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R", "Develop first. Learn the same way."),
  m("3… Bg4", "c8g4", "rn1qkbnr/ppp2ppp/3p4/4p3/3PP1b1/5N2/PPP2PPP/RNBQKB1R", "Black pins the knight. Pause and look."),
  m("5. Qxf3", "d1f3", "rn1qkbnr/ppp2ppp/3p4/4P3/4P3/5Q2/PPP2PPP/RNB1KB1R", "The queen recaptures. Turn the page."),
  m("7. Qb3", "f3b3", "rn1qkb1r/ppp2ppp/5n2/4p3/2B1P3/1Q6/PPP2PPP/RNB1K2R", "A double attack on b7 and f7. Your coach would point it out."),
  m("9. Bg5", "c1g5", "rn2kb1r/pp2qppp/2p2n2/4p1B1/2B1P3/1QN5/PPP2PPP/R3K2R", "Every piece joins in. Every move gets a grade."),
  m("10. Nxb5!", "c3b5", "rn2kb1r/p3qppp/2p2n2/1N2p1B1/2B1P3/1Q6/PPP2PPP/R3K2R", "A sacrifice. The engine saw it."),
  m("11. Bxb5+", "c4b5", "rn2kb1r/p3qppp/5n2/1B2p1B1/4P3/1Q6/PPP2PPP/R3K2R", "Check. Find the next one."),
  m("12. O-O-O", "e1c1", "r3kb1r/p2nqppp/5n2/1B2p1B1/4P3/1Q6/PPP2PPP/2KR3R", "Castling long, the rook to the open file."),
  m("13. Rxd7", "d1d7", "3rkb1r/p2Rqppp/5n2/1B2p1B1/4P3/1Q6/PPP2PPP/2K4R", "Another sacrifice. Keep every game like this one."),
  m("14. Rd1", "h1d1", "4kb1r/p2rqppp/5n2/1B2p1B1/4P3/1Q6/PPP2PPP/2KR4", "The last piece arrives."),
  m("15. Bxd7+", "b5d7", "4kb1r/p2B1ppp/4qn2/4p1B1/4P3/1Q6/PPP2PPP/2KR4", "Check again. Read every line of it."),
  m("16. Qb8+!!", "b3b8", "1Q2kb1r/p2n1ppp/4q3/4p1B1/4P3/8/PPP2PPP/2KR4", "The queen sacrifice. Give everything."),
  m("17. Rd8#", "d1d8", "1n1Rkb1r/p4ppp/4q3/4p1B1/4P3/8/PPP2PPP/2K5", "Checkmate."),
];
