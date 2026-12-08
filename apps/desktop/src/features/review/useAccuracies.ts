import { useEffect, useState } from "react";
import { review } from "../../api";
import { useSession } from "../../api/auth/session";
import { gameKey } from "../../api/review";
import { load } from "../../chess/game";
import { useSettings, type Reviewed } from "../../db/settings";
import type { MyGame } from "../profile/myGames";
import { pgnOf } from "./bulkReview";

export type Accuracies = { white: number | null; black: number | null };

/** Library games whose review was asked to be filed on the account this run. */
const refiled = new Set<string>();

/**
 * A Library game reviewed on this computer before reviews named their game is filed on the
 * account: asking for the review again with the game's id makes the service name it
 * (review.completed), so it shows on every computer. Nothing is reviewed again.
 */
async function refile(id: string): Promise<void> {
  refiled.add(id);
  try {
    const pgn = await pgnOf({ open: { id } } as MyGame);
    if (pgn) await review.create(pgn, id);
  } catch {
    refiled.delete(id); // offline: tried again on the next visit
  }
}

/** The key a game's review is remembered under (db/settings.ts `Reviewed`), from its moves. */
async function keyOf(pgn: string): Promise<string | undefined> {
  const result = load(pgn);
  if (!result.ok || result.game.plies.length === 0) return undefined;
  return gameKey(
    result.game.startFen,
    result.game.plies.map((p) => p.uci),
  );
}

/**
 * Both sides' accuracy for the games of `list` that were reviewed, by the list's own key, so a
 * list of games can show them where it shows its Review button. Reviews finished on this
 * computer are remembered (any game, an import too, a guest's too); an imported game carries the
 * review its account filed on it, from any computer; signed in, the server also answers for the
 * games whose moves are at hand.
 */
export function useAccuracies(list: readonly MyGame[]): ReadonlyMap<string, Accuracies> {
  const signedIn = useSession((s) => s.status === "signedIn");
  const reviewed = useSettings((s) => s.reviewed);
  const [byMoves, setByMoves] = useState<ReadonlyMap<string, string>>(new Map()); // list key → game key
  const [fromServer, setFromServer] = useState<ReadonlyMap<string, Accuracies>>(new Map()); // by game key
  const pgns = list.flatMap((g) => ("pgn" in g.open ? [[g.key, g.open.pgn] as const] : [])).slice(0, 100);
  const signature = pgns.map(([key]) => key).join("|");

  useEffect(() => {
    let live = true;
    void (async () => {
      const keys = new Map<string, string>();
      for (const [key, pgn] of pgns) {
        const k = await keyOf(pgn);
        if (k) keys.set(key, k);
      }
      if (!live) return;
      setByMoves(keys);
      if (!signedIn || keys.size === 0) return;
      try {
        const found = await review.summaries([...keys.values()]);
        if (live)
          setFromServer(new Map(found.map((r) => [r.key, { white: r.white.accuracy, black: r.black.accuracy }])));
      } catch {
        // Offline: the games reviewed here still show.
      }
    })();
    return () => {
      live = false;
    };
    // `signature` stands for the games' keys.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, signedIn]);

  useEffect(() => {
    if (!signedIn) return;
    for (const g of list)
      if ("id" in g.open && !g.review && reviewed[`game:${g.open.id}`] && !refiled.has(g.open.id))
        void refile(g.open.id);
  }, [list, reviewed, signedIn]);

  const out = new Map<string, Accuracies>();
  const shown = (r: Reviewed | Accuracies | undefined) => (r ? { white: r.white, black: r.black } : undefined);
  for (const g of list) {
    const k = byMoves.get(g.key);
    const found =
      shown("id" in g.open ? reviewed[`game:${g.open.id}`] : undefined) ??
      g.review ??
      shown(k ? reviewed[`key:${k}`] : undefined) ??
      shown(k ? fromServer.get(k) : undefined);
    if (found) out.set(g.key, found);
  }
  return out;
}
