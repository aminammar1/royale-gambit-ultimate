// The champion bots (M10): ten world champions, each as a kid and at his peak, played by the
// app's own Stockfish on the `bot` slot. Ratings and their sources: docs/bots/champions.md.

export type ChampionId =
  "tal" | "fischer" | "karpov" | "kasparov" | "kramnik" | "anand" | "carlsen" | "ding" | "gukesh" | "sindarov";
export type Version = "kid" | "peak";
/** A bot's id as games store it: "fischer-kid". */
export type BotId = `${ChampionId}-${Version}`;

/** The flag a champion played under at a date: a flag-icons code, or "su" (bundled). */
export type FlagCode = "su" | "us" | "ru" | "in" | "no" | "cn" | "uz";

/**
 * How strong the engine plays. Stockfish limits itself by Elo from 1320 up; below that, the
 * lowest skill level with a node limit, and a share of moves played at random, a child's
 * oversights (fitted by matches against UCI_Elo 1320, champions.md).
 */
export type Strength = { elo: number } | { skill: number; nodes: number; random: number };

export type Era = {
  /** "May 1956": the list the rating comes from. */
  when: string;
  elo: number;
  /** A rating estimated from a Soviet category, not published as a number. */
  estimate: boolean;
  /** Where the rating comes from: "FIDE", "USCF", "Soviet first category". */
  source: string;
  /** One line about the champion then. */
  bio: string;
  flag: FlagCode;
  strength: Strength;
  /** How many of his own moves he plays from his book before the engine takes over. */
  bookMoves: number;
};

export type Champion = {
  id: ChampionId;
  name: string;
  /** What he is called as a boy: "Bobby", "Misha". */
  first: string;
  /** World champion number, as the Hall of Champions counts. */
  no: number;
  title: number;
  /** His age on the kid's list. */
  kidAge: number;
  kid: Era;
  peak: Era;
  /**
   * His openings, as he played them: SAN from the start, with White then with Black. A bot
   * follows one whose moves so far match the game, while its book lasts.
   */
  book: { white: readonly string[]; black: readonly string[] };
};

/** Bots below Stockfish's Elo floor: the lowest skill level, and a share of random moves. */
const weak = (nodes: number, random: number): Strength => ({ skill: 0, nodes, random });
const elo = (n: number): Strength => ({ elo: n });

const NAJDORF = "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6";
const RUY_CLOSED = "e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O";
const KID_CLASSICAL = "d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5";
const QGD = "d4 Nf6 c4 e6 Nf3 d5 Nc3 Be7";
const BERLIN = "e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 d4 Nd6 Bxc6 dxc6 dxe5 Nf5 Qxd8+ Kxd8";

export const ROSTER: readonly Champion[] = [
  {
    id: "tal",
    name: "Mikhail Tal",
    first: "Misha",
    no: 8,
    title: 1960,
    kidAge: 13,
    kid: {
      when: "1950",
      elo: 1800,
      estimate: true,
      source: "Soviet first category",
      bio: "Thirteen, at the Riga Pioneers’ Palace. A year of lessons with Koblents and he reached the first category.",
      flag: "su",
      strength: elo(1800),
      bookMoves: 3,
    },
    peak: {
      when: "Jan 1980",
      elo: 2705,
      estimate: false,
      source: "FIDE",
      bio: "Twenty years after he took the title from Botvinnik, second in the world.",
      flag: "su",
      strength: elo(2705),
      bookMoves: 8,
    },
    book: {
      white: [`${NAJDORF} Bg5 e6 f4`, RUY_CLOSED],
      black: [NAJDORF, "d4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6 e4 g6"],
    },
  },
  {
    id: "fischer",
    name: "Bobby Fischer",
    first: "Bobby",
    no: 11,
    title: 1972,
    kidAge: 13,
    kid: {
      when: "May 1956",
      elo: 1726,
      estimate: false,
      source: "USCF",
      bio: "Thirteen, on his first national list. That autumn he beat Donald Byrne in the Game of the Century.",
      flag: "us",
      strength: elo(1726),
      bookMoves: 5,
    },
    peak: {
      when: "Jul 1972",
      elo: 2785,
      estimate: false,
      source: "FIDE",
      bio: "The summer he played Spassky in Reykjavik for the title.",
      flag: "us",
      strength: elo(2785),
      bookMoves: 10,
    },
    book: {
      white: [`${NAJDORF} Bc4 e6 Bb3`, "e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O"],
      black: [NAJDORF, KID_CLASSICAL, "d4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7"],
    },
  },
  {
    id: "karpov",
    name: "Anatoly Karpov",
    first: "Tolya",
    no: 12,
    title: 1975,
    kidAge: 11,
    kid: {
      when: "1962",
      elo: 2100,
      estimate: true,
      source: "Soviet candidate master",
      bio: "Eleven, in Zlatoust: a candidate master, soon a pupil at Botvinnik’s school.",
      flag: "su",
      strength: elo(2100),
      bookMoves: 4,
    },
    peak: {
      when: "Jul 1994",
      elo: 2780,
      estimate: false,
      source: "FIDE",
      bio: "The year of his Linares: 11 out of 13, two and a half points clear of Kasparov.",
      flag: "ru",
      strength: elo(2780),
      bookMoves: 10,
    },
    book: {
      white: [`${RUY_CLOSED} h3`, "d4 Nf6 c4 e6 Nf3 b6 g3 Ba6 b3"],
      black: ["e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nd7 Nf3 Ngf6", "d4 Nf6 c4 e6 Nf3 b6 g3 Bb7 Bg2 Be7"],
    },
  },
  {
    id: "kasparov",
    name: "Garry Kasparov",
    first: "Garry",
    no: 13,
    title: 1985,
    kidAge: 16,
    kid: {
      when: "Jul 1979",
      elo: 2545,
      estimate: false,
      source: "FIDE",
      bio: "Sixteen, on his first FIDE list, after winning Banja Luka unrated.",
      flag: "su",
      strength: elo(2545),
      bookMoves: 6,
    },
    peak: {
      when: "Jul 1999",
      elo: 2851,
      estimate: false,
      source: "FIDE",
      bio: "The highest rating ever, until Carlsen passed it in 2013.",
      flag: "ru",
      strength: elo(2851),
      bookMoves: 10,
    },
    book: {
      white: ["d4 Nf6 c4 e6 Nf3 b6 a3 Bb7 Nc3 d5", `${NAJDORF} Be3 e5 Nb3`],
      black: [`${NAJDORF} Be3 e5`, KID_CLASSICAL, "d4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7"],
    },
  },
  {
    id: "kramnik",
    name: "Vladimir Kramnik",
    first: "Volodya",
    no: 14,
    title: 2000,
    kidAge: 14,
    kid: {
      when: "Jul 1989",
      elo: 2490,
      estimate: false,
      source: "FIDE",
      bio: "Fourteen, on his first FIDE list: the boy from Tuapse at Botvinnik’s school.",
      flag: "su",
      strength: elo(2490),
      bookMoves: 6,
    },
    peak: {
      when: "Oct 2016",
      elo: 2817,
      estimate: false,
      source: "FIDE",
      bio: "Sixteen years after his Berlin Wall took the title from Kasparov.",
      flag: "ru",
      strength: elo(2817),
      bookMoves: 10,
    },
    book: {
      white: ["Nf3 Nf6 c4 e6 Nc3 d5 d4 Be7 Bf4 O-O e3", "d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7"],
      black: [BERLIN, "d4 d5 c4 c6 Nf3 Nf6 Nc3 e6"],
    },
  },
  {
    id: "anand",
    name: "Viswanathan Anand",
    first: "Vishy",
    no: 15,
    title: 2007,
    kidAge: 14,
    kid: {
      when: "Jan 1984",
      elo: 2285,
      estimate: false,
      source: "FIDE",
      bio: "Fourteen, on his first FIDE list, the season he won the national sub-junior with 9 out of 9.",
      flag: "in",
      strength: elo(2285),
      bookMoves: 5,
    },
    peak: {
      when: "Mar 2011",
      elo: 2817,
      estimate: false,
      source: "FIDE",
      bio: "The reigning world champion, at his highest.",
      flag: "in",
      strength: elo(2817),
      bookMoves: 10,
    },
    book: {
      white: [RUY_CLOSED, "d4 d5 c4 c6 Nf3 Nf6 Nc3 e6 Bg5 h6"],
      black: [NAJDORF, "d4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5"],
    },
  },
  {
    id: "carlsen",
    name: "Magnus Carlsen",
    first: "Magnus",
    no: 16,
    title: 2013,
    kidAge: 9,
    kid: {
      when: "Jun 2000",
      elo: 904,
      estimate: false,
      source: "Norwegian rating",
      bio: "Nine, at the Peer Gynt Open. Within the year his rating went from 904 to 1907.",
      flag: "no",
      strength: weak(400, 0.12),
      bookMoves: 2,
    },
    peak: {
      when: "May 2014",
      elo: 2882,
      estimate: false,
      source: "FIDE",
      bio: "The highest rating on any FIDE list.",
      flag: "no",
      strength: elo(2882),
      bookMoves: 10,
    },
    book: {
      white: ["e4 e5 Nf3 Nc6 Bb5 Nf6 d3 Bc5 c3", "d4 Nf6 c4 e6 Nf3 d5 Nc3 Be7 Bf4", "Nf3 Nf6 g3 d5 Bg2 c6 O-O"],
      black: ["e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 Ndb5 d6", BERLIN, QGD],
    },
  },
  {
    id: "ding",
    name: "Ding Liren",
    first: "Liren",
    no: 17,
    title: 2023,
    kidAge: 11,
    kid: {
      when: "Jan 2004",
      elo: 2230,
      estimate: false,
      source: "FIDE",
      bio: "Eleven, on his first FIDE list; that year he tied first at the World Under-12.",
      flag: "cn",
      strength: elo(2230),
      bookMoves: 5,
    },
    peak: {
      when: "Nov 2018",
      elo: 2816,
      estimate: false,
      source: "FIDE",
      bio: "In the middle of a hundred classical games unbeaten.",
      flag: "cn",
      strength: elo(2816),
      bookMoves: 10,
    },
    book: {
      white: [`${QGD} Bf4 O-O e3`, "Nf3 d5 g3 Nf6 Bg2 c6 O-O"],
      black: ["e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7", QGD],
    },
  },
  {
    id: "gukesh",
    name: "Gukesh D",
    first: "Gukesh",
    no: 18,
    title: 2024,
    kidAge: 7,
    kid: {
      when: "Aug 2013",
      elo: 1291,
      estimate: false,
      source: "FIDE",
      bio: "Seven, on his first FIDE list, three months before Anand and Carlsen played for the title in his city.",
      flag: "in",
      strength: weak(3000, 0),
      bookMoves: 2,
    },
    peak: {
      when: "Oct 2024",
      elo: 2794,
      estimate: false,
      source: "FIDE",
      bio: "Two months before he became the youngest undisputed champion.",
      flag: "in",
      strength: elo(2794),
      bookMoves: 10,
    },
    book: {
      white: [RUY_CLOSED, "d4 Nf6 c4 e6 Nf3 d5 Nc3 Be7 Bf4"],
      black: ["e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7", QGD],
    },
  },
  {
    id: "sindarov",
    name: "Javokhir Sindarov",
    first: "Javokhir",
    no: 19,
    title: 2026,
    kidAge: 7,
    kid: {
      when: "Sep 2013",
      elo: 1896,
      estimate: false,
      source: "FIDE",
      bio: "Seven, on his first FIDE list, three years after his grandfather taught him the game.",
      flag: "uz",
      strength: elo(1896),
      bookMoves: 3,
    },
    peak: {
      when: "Oct 2026",
      elo: 2782,
      estimate: false,
      source: "FIDE",
      bio: "The year he became world champion.",
      flag: "uz",
      strength: elo(2782),
      bookMoves: 10,
    },
    book: {
      white: ["d4 Nf6 c4 e6 Nf3 d5 Nc3 Be7", "e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O"],
      black: [NAJDORF, "d4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7"],
    },
  },
];

export const FLAG_NAMES: Record<FlagCode, string> = {
  su: "Soviet Union",
  us: "United States",
  ru: "Russia",
  in: "India",
  no: "Norway",
  cn: "China",
  uz: "Uzbekistan",
};

export type Bot = Champion & { version: Version; at: Era; botId: BotId };

export function championOf(id: ChampionId): Champion {
  const c = ROSTER.find((x) => x.id === id);
  if (!c) throw new Error(`no champion ${id}`);
  return c;
}

export function botOf(id: BotId): Bot {
  const [champion, version] = id.split("-") as [ChampionId, Version];
  const c = championOf(champion);
  return { ...c, version, at: c[version], botId: id };
}

export const isBotId = (id: string): id is BotId =>
  /^[a-z]+-(kid|peak)$/.test(id) && ROSTER.some((c) => id.startsWith(`${c.id}-`));

/** "Bobby Fischer, 13" for the kid, "Bobby Fischer" at his peak. */
export const botName = (b: Bot) => (b.version === "kid" ? `${b.name}, ${b.kidAge}` : b.name);

/** "~1800" for an estimate. */
export const botRating = (v: Era) => `${v.estimate ? "~" : ""}${v.elo}`;
