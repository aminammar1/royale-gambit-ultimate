import { useEffect } from "react";
import { create } from "zustand";
import { games, type GameSummary, type RatingPool, type Speed } from "../../api";
import { usePlayerCard } from "../../app/player";
import { load } from "../../chess/game";
import { loadOpenings, openingAt, splitName, type OpeningTable } from "../../chess/openings";
import { localGamesDb, type LocalGame } from "../../db/games";
import { useSettings } from "../../db/settings";

// The player's own games, for the Profile and Home pages (Amine, 2026-12-04): games played here
// where a side is the player named like the card, and imported games under the names marked
// "My games" in the Library. Never anyone else's: no master games, no games only studied.

export type Outcome = "win" | "draw" | "loss";
export type Side = "w" | "b";
/** Where a game comes from: played in this app, or imported (as the games service says). */
export type Source = "here" | GameSummary["source"];

export type MyGame = {
  key: string;
  playedAt: number;
  side: Side;
  opponent: string;
  opponentRating?: number;
  /** The player's own rating in the game, when the game gives one. */
  rating?: number;
  outcome: Outcome;
  result: "1-0" | "0-1" | "1/2-1/2";
  eco?: string;
  opening?: string;
  source: Source;
  /** The rating pool: the speed, or Chess960 whatever its clock (rated apart). */
  speed?: RatingPool;
  /** Full moves played. */
  moves: number;
  /** The name the player had in an imported game, as written there. */
  account?: string;
  /** The last move as a score sheet writes it, "26. Re8#", when the moves are at hand (local games). */
  lastMove?: string;
  /** How Analysis opens it: the PGN handed over, or the Library's id. */
  open: { pgn: string } | { id: string };
  /** Both accuracies of the review the account filed on an imported game (games service). */
  review?: { white: number | null; black: number | null };
};

export type Tally = { wins: number; draws: number; losses: number };

const same = (a: string | null | undefined, b: string) => !!a && a.trim().toLowerCase() === b.trim().toLowerCase();

export function outcomeOf(result: MyGame["result"], side: Side): Outcome {
  if (result === "1/2-1/2") return "draw";
  return (result === "1-0") === (side === "w") ? "win" : "loss";
}

/** "26. Re8#" for the last of `sans`. */
export const moveLabel = (sans: readonly string[]): string | undefined => {
  const n = sans.length;
  if (n === 0) return undefined;
  return `${Math.ceil(n / 2)}.${n % 2 === 0 ? ".." : ""} ${sans[n - 1]}`;
};

/**
 * The speed of a time control ("600+5"), as the games service reads it: base plus 40
 * increments, bullet under 3 minutes, blitz under 8, rapid under 25. Untimed ("-") has none.
 */
export function speedOf(timeControl: string): Speed | undefined {
  const m = /^(\d+)\+(\d+)$/.exec(timeControl);
  if (!m) return undefined;
  const seconds = Number(m[1]) + 40 * Number(m[2]);
  return seconds < 180 ? "bullet" : seconds < 480 ? "blitz" : seconds < 1500 ? "rapid" : "classical";
}

const elo = (value: string | undefined) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

/** A game played here, if `me` sat at one side of it. */
export function fromLocal(g: LocalGame, me: string, table?: OpeningTable): MyGame | undefined {
  const side: Side | undefined = same(g.white, me) ? "w" : same(g.black, me) ? "b" : undefined;
  if (!side) return undefined;
  const read = load(g.pgn);
  const game = read.ok ? read.game : undefined;
  const opening = game && table && game.variant !== "chess960" ? openingAt(game, game.plies.length, table) : undefined;
  return {
    key: `local:${g.id}`,
    playedAt: g.playedAt,
    side,
    opponent: (side === "w" ? g.black : g.white) ?? "Guest",
    opponentRating: elo(game?.headers[side === "w" ? "BlackElo" : "WhiteElo"]),
    rating: elo(game?.headers[side === "w" ? "WhiteElo" : "BlackElo"]),
    outcome: outcomeOf(g.result, side),
    result: g.result,
    eco: opening?.eco,
    opening: opening?.name,
    source: "here",
    speed: game?.variant === "chess960" ? "chess960" : speedOf(g.timeControl),
    moves: game ? Math.ceil(game.plies.length / 2) : 0,
    lastMove: game ? moveLabel(game.plies.map((p) => p.san)) : undefined,
    open: { pgn: g.pgn },
  };
}

/** An imported game, if one of `names` played it. Unfinished games do not count. */
export function fromImported(s: GameSummary, names: readonly string[]): MyGame | undefined {
  if (s.result === "*") return undefined;
  const side: Side | undefined = names.some((n) => same(s.white, n))
    ? "w"
    : names.some((n) => same(s.black, n))
      ? "b"
      : undefined;
  if (!side) return undefined;
  const at = Date.parse(s.played_at ?? s.created_at);
  return {
    key: `import:${s.id}`,
    playedAt: Number.isFinite(at) ? at : 0,
    side,
    opponent: side === "w" ? s.black : s.white,
    opponentRating: (side === "w" ? s.black_elo : s.white_elo) ?? undefined,
    rating: (side === "w" ? s.white_elo : s.black_elo) ?? undefined,
    outcome: outcomeOf(s.result, side),
    result: s.result,
    // A Chess960 game has no standard opening.
    eco: s.variant === "chess960" ? undefined : (s.eco ?? undefined),
    opening: s.variant === "chess960" ? undefined : (s.opening ?? undefined),
    source: s.source,
    speed: s.variant === "chess960" ? "chess960" : (s.speed ?? undefined),
    moves: Math.ceil(s.ply_count / 2),
    account: side === "w" ? s.white : s.black,
    open: { id: s.id },
    review: s.review ? { white: s.review.white_accuracy, black: s.review.black_accuracy } : undefined,
  };
}

export function tally(list: readonly MyGame[]): Tally {
  const t = { wins: 0, draws: 0, losses: 0 };
  for (const g of list) t[g.outcome === "win" ? "wins" : g.outcome === "draw" ? "draws" : "losses"] += 1;
  return t;
}

/** The opening played most, by family and side ("Ruy Lopez", White). */
export function favouriteOpening(list: readonly MyGame[]): { family: string; side: Side; games: number } | undefined {
  const counts = new Map<string, number>();
  for (const g of list) {
    if (!g.opening) continue;
    const key = `${g.side}|${splitName(g.opening).family}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let best: [string, number] | undefined;
  for (const entry of counts) if (!best || entry[1] > best[1]) best = entry;
  if (!best) return undefined;
  const [side, family] = best[0].split("|") as [Side, string];
  return { family, side, games: best[1] };
}

/** The win against the highest-rated opponent; the newest of equals. */
export function bestWin(list: readonly MyGame[]): MyGame | undefined {
  let best: MyGame | undefined;
  for (const g of list) {
    if (g.outcome !== "win" || g.opponentRating === undefined) continue;
    if (
      !best ||
      g.opponentRating > (best.opponentRating ?? 0) ||
      (g.opponentRating === best.opponentRating && g.playedAt > best.playedAt)
    )
      best = g;
  }
  return best;
}

export type MyGames = {
  loading: boolean;
  /** Newest first: every local game and every import of each name. */
  list: MyGame[];
  totals: Tally;
  favourite?: { family: string; side: Side; games: number };
  /** Some names are marked but their imports could not be read (offline, or signed out). */
  importsMissing: boolean;
};

/** An import holds at most 2,000 games of a name (the games service's ceiling). */
const MOST_PER_NAME = 2000;

/** Every imported game of a name, newest first, a page of 100 at a time. */
async function allOf(name: string): Promise<GameSummary[]> {
  const out: GameSummary[] = [];
  let cursor: string | undefined;
  do {
    const page = await games.search({ player: name, limit: 100, cursor });
    out.push(...page.items);
    cursor = page.next_cursor ?? undefined;
  } while (cursor && out.length < MOST_PER_NAME);
  return out;
}

type Loaded = { base: string; key: string; list: MyGame[]; importsMissing: boolean };

/** One load shared by Home and Profile; `version` moves on when an import brings new games. */
const useLoaded = create<{ loaded?: Loaded; version: number }>(() => ({ version: 0 }));

/** New games came in (an import ended): every page reads them again. */
export const refreshMyGames = () => useLoaded.setState((s) => ({ version: s.version + 1 }));

let loading: number | undefined;
let run = 0;
/** The imports, read once per names and version: up to twenty pages a name. */
let imports: { key: string; read: Promise<{ games: MyGame[]; missing: boolean }> } | undefined;

async function readImports(names: readonly string[]) {
  const reads = await Promise.allSettled(names.map(allOf));
  const ok = reads.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  // One game between two of the player's own names is still one game.
  const games = [...new Map(ok.flat().map((s) => [s.id, s])).values()].flatMap((s) => fromImported(s, names) ?? []);
  return { games, missing: ok.length < names.length };
}

/** Local games are read again each time (one was just played); imports when names or version change. */
async function loadMine(base: string, key: string, me: string | undefined, names: readonly string[]) {
  const mine = ++run;
  loading = mine;
  if (imports?.key !== key) imports = { key, read: readImports(names) };
  const [table, stored, away] = await Promise.all([
    loadOpenings().catch(() => undefined),
    me ? localGamesDb.listOf(me).catch(() => []) : Promise.resolve([]),
    imports.read,
  ]);
  const local = stored.flatMap((g) => fromLocal(g, me ?? "", table) ?? []);
  if (loading !== mine) return;
  loading = undefined;
  useLoaded.setState({
    loaded: {
      base,
      key,
      list: [...local, ...away.games].sort((a, b) => b.playedAt - a.playedAt),
      importsMissing: away.missing,
    },
  });
}

/** The player's own games: local ones under the card's name, imports under their "My games" names. */
export function useMyGames(): MyGames {
  const me = usePlayerCard()?.username;
  const names = useSettings((s) => s.myNames);
  const version = useLoaded((s) => s.version);
  const loaded = useLoaded((s) => s.loaded);
  const base = `${me ?? ""}|${names.join("|")}`;
  const key = `${base}|${version}`;

  useEffect(() => {
    void loadMine(base, key, me, names);
    // `key` stands for `me`, `names` and `version`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // While new games load, the player's own list stays up; another player's never shows.
  const shown = loaded?.base === base ? loaded : undefined;
  const list = shown?.list ?? [];
  return {
    loading: shown?.key !== key,
    list,
    totals: tally(list),
    favourite: favouriteOpening(list),
    importsMissing: shown?.importsMissing ?? false,
  };
}
