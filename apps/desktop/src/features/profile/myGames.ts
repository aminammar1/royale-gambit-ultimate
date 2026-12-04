import { useEffect, useState } from "react";
import { games, type GameSummary, type PlayerStats } from "../../api";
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

export type MyGame = {
  key: string;
  playedAt: number;
  side: Side;
  opponent: string;
  opponentRating?: number;
  outcome: Outcome;
  result: "1-0" | "0-1" | "1/2-1/2";
  eco?: string;
  opening?: string;
  /** The last move as a score sheet writes it, "26. Re8#", when the moves are at hand (local games). */
  lastMove?: string;
  /** How Analysis opens it: the PGN handed over, or the Library's id. */
  open: { pgn: string } | { id: string };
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

/** A game played here, if `me` sat at one side of it. */
export function fromLocal(g: LocalGame, me: string, table?: OpeningTable): MyGame | undefined {
  const side: Side | undefined = same(g.white, me) ? "w" : same(g.black, me) ? "b" : undefined;
  if (!side) return undefined;
  const read = load(g.pgn);
  const game = read.ok ? read.game : undefined;
  const opening = game && table && game.variant !== "chess960" ? openingAt(game, game.plies.length, table) : undefined;
  const elo = Number(game?.headers[side === "w" ? "BlackElo" : "WhiteElo"]);
  return {
    key: `local:${g.id}`,
    playedAt: g.playedAt,
    side,
    opponent: (side === "w" ? g.black : g.white) ?? "Guest",
    opponentRating: Number.isFinite(elo) && elo > 0 ? elo : undefined,
    outcome: outcomeOf(g.result, side),
    result: g.result,
    eco: opening?.eco,
    opening: opening?.name,
    lastMove: game ? moveLabel(game.plies.map((p) => p.san)) : undefined,
    open: { pgn: g.pgn },
  };
}

/** An imported game, if one of `names` played it. Chess960 and unfinished games do not count. */
export function fromImported(s: GameSummary, names: readonly string[]): MyGame | undefined {
  if (s.variant !== "standard" || s.result === "*") return undefined;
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
    outcome: outcomeOf(s.result, side),
    result: s.result,
    eco: s.eco ?? undefined,
    opening: s.opening ?? undefined,
    open: { id: s.id },
  };
}

export function tally(list: readonly MyGame[]): Tally {
  const t = { wins: 0, draws: 0, losses: 0 };
  for (const g of list) t[g.outcome === "win" ? "wins" : g.outcome === "draw" ? "draws" : "losses"] += 1;
  return t;
}

/** Imported totals: every game of the names, not only the newest listed. */
export function importedTally(stats: readonly PlayerStats[]): Tally {
  const t = { wins: 0, draws: 0, losses: 0 };
  for (const s of stats)
    for (const r of [s.as_white, s.as_black]) {
      t.wins += r.wins;
      t.draws += r.draws;
      t.losses += r.losses;
    }
  return t;
}

/** The opening played most, by family and side ("Ruy Lopez", White), local games and imports together. */
export function favouriteOpening(
  local: readonly MyGame[],
  stats: readonly PlayerStats[],
): { family: string; side: Side } | undefined {
  const counts = new Map<string, number>();
  const add = (name: string | null | undefined, side: Side, n: number) => {
    if (!name) return;
    const key = `${side}|${splitName(name).family}`;
    counts.set(key, (counts.get(key) ?? 0) + n);
  };
  for (const g of local) add(g.opening, g.side, 1);
  for (const s of stats) {
    for (const o of s.openings_white) add(o.opening, "w", o.games);
    for (const o of s.openings_black) add(o.opening, "b", o.games);
  }
  let best: [string, number] | undefined;
  for (const entry of counts) if (!best || entry[1] > best[1]) best = entry;
  if (!best) return undefined;
  const [side, family] = best[0].split("|") as [Side, string];
  return { family, side };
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
  /** Newest first: every local game and the newest imports of each name. */
  list: MyGame[];
  totals: Tally;
  favourite?: { family: string; side: Side };
  /** Some names are marked but their imports could not be read (offline, or signed out). */
  importsMissing: boolean;
};

const IMPORTS_PER_NAME = 100;

/** The player's own games: local ones under the card's name, imports under their "My games" names. */
export function useMyGames(): MyGames {
  const me = usePlayerCard()?.username;
  const names = useSettings((s) => s.myNames);
  const key = `${me ?? ""}|${names.join("|")}`;
  const [state, setState] = useState<MyGames & { key?: string }>({
    loading: true,
    list: [],
    totals: { wins: 0, draws: 0, losses: 0 },
    importsMissing: false,
  });

  useEffect(() => {
    let live = true;
    void (async () => {
      const [table, stored] = await Promise.all([
        loadOpenings().catch(() => undefined),
        me ? localGamesDb.listOf(me).catch(() => []) : Promise.resolve([]),
      ]);
      const local = stored.flatMap((g) => fromLocal(g, me ?? "", table) ?? []);
      const reads = await Promise.allSettled(
        names.map(async (n) => {
          const [page, stats] = await Promise.all([
            games.search({ player: n, limit: IMPORTS_PER_NAME }),
            games.stats(n),
          ]);
          return { items: page.items, stats };
        }),
      );
      const ok = reads.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
      const stats = ok.map((r) => r.stats);
      // One game between two of the player's own names is still one game.
      const imported = [...new Map(ok.flatMap((r) => r.items).map((s) => [s.id, s])).values()].flatMap(
        (s) => fromImported(s, names) ?? [],
      );
      const own = tally(local);
      const away = importedTally(stats);
      if (!live) return;
      setState({
        key,
        loading: false,
        list: [...local, ...imported].sort((a, b) => b.playedAt - a.playedAt),
        totals: { wins: own.wins + away.wins, draws: own.draws + away.draws, losses: own.losses + away.losses },
        favourite: favouriteOpening(local, stats),
        importsMissing: ok.length < names.length,
      });
    })();
    return () => {
      live = false;
    };
    // `key` stands for `me` and `names`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return state.key === key ? state : { ...state, loading: true };
}
