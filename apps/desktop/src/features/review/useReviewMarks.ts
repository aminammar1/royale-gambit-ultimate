import { useEffect, useState } from "react";
import { review as reviews } from "../../api";
import { useSession } from "../../api/auth/session";
import { gameKey, type Review, type ReviewClass } from "../../api/review";
import type { Game } from "../../chess/game";
import { useSettings } from "../../db/settings";
import { useReview } from "./reviewStore";

/** How many of the game's first moves are the review's moves. */
const matching = (r: Review, game: Game) => {
  let n = 0;
  while (n < game.plies.length && n < r.plies.length && game.plies[n].uci === r.plies[n].uci) n++;
  return n;
};

/**
 * The review of the game on a board, when there is one (Amine, 2026-12-08: Analysis shows the
 * review's stamps): the one on the Review page, one finished on this computer, or, signed in,
 * one the server has. Moves played past or off the reviewed game have no class. Returns the
 * class of each move, undefined where there is none.
 */
export function useReviewMarks(game: Game): (ReviewClass | undefined)[] {
  const onPage = useReview((s) => s.review);
  const reviewed = useSettings((s) => s.reviewed);
  const signedIn = useSession((s) => s.status === "signedIn");
  const [found, setFound] = useState<Review>();
  const ucis = game.plies.map((p) => p.uci);
  const signature = `${game.startFen} ${ucis.join(" ")}`;

  useEffect(() => {
    if (ucis.length === 0) return;
    let live = true;
    void (async () => {
      const key = await gameKey(game.startFen, ucis);
      if (!live) return;
      if (onPage?.key === key) return setFound(onPage);
      let id = reviewed[`key:${key}`]?.id;
      if (!id && signedIn) id = (await reviews.summaries([key]).catch(() => []))[0]?.id;
      // Not this game's: a move played on from a reviewed game keeps that review's marks.
      if (!id)
        return live && setFound((r) => (r && r.start_fen === game.startFen && matching(r, game) > 0 ? r : undefined));
      const r = await reviews.get(id).catch(() => undefined);
      if (live) setFound(r);
    })();
    return () => {
      live = false;
    };
    // `signature` stands for the game's start and moves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, onPage, reviewed, signedIn]);

  const shown = found && ucis.length > 0 ? found : undefined;
  const n = shown ? matching(shown, game) : 0;
  return game.plies.map((_, i) => (shown && i < n ? shown.plies[i].class : undefined));
}
