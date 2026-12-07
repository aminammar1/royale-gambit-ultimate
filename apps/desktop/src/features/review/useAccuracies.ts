import { useEffect, useState } from "react";
import { review } from "../../api";
import { useSession } from "../../api/auth/session";
import { gameKey } from "../../api/review";
import { load } from "../../chess/game";
import type { MyGame } from "../profile/myGames";

export type Accuracies = { white: number | null; black: number | null };

/**
 * Both sides' accuracy for the games of `list` that were reviewed, by the list's own key, so a
 * list of games can show them as Chess.com's does. Only games whose moves are at hand (played
 * here) can be matched: an import is known by its Library id alone. Signed in only: a guest's
 * reviews belong to a guest token that changes when it is renewed.
 */
export function useAccuracies(list: readonly MyGame[]): ReadonlyMap<string, Accuracies> {
  const signedIn = useSession((s) => s.status === "signedIn");
  const [found, setFound] = useState<ReadonlyMap<string, Accuracies>>(new Map());
  const pgns = list.flatMap((g) => ("pgn" in g.open ? [[g.key, g.open.pgn] as const] : [])).slice(0, 100);
  const signature = pgns.map(([key]) => key).join("|");
  useEffect(() => {
    if (!signedIn) return;
    let live = true;
    void (async () => {
      const byGameKey = new Map<string, string>();
      for (const [key, pgn] of pgns) {
        const result = load(pgn);
        if (result.ok && result.game.plies.length > 0)
          byGameKey.set(
            await gameKey(
              result.game.startFen,
              result.game.plies.map((p) => p.uci),
            ),
            key,
          );
      }
      try {
        const reviews = await review.summaries([...byGameKey.keys()]);
        const out = new Map<string, Accuracies>();
        for (const r of reviews) {
          const key = byGameKey.get(r.key);
          if (key) out.set(key, { white: r.white.accuracy, black: r.black.accuracy });
        }
        if (live) setFound(out);
      } catch {
        // Offline or signed out: the list shows its Review buttons, as before.
      }
    })();
    return () => {
      live = false;
    };
    // `signature` stands for the games' keys.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, signedIn]);
  return found;
}
