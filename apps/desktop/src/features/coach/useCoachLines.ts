import { useEffect, useState } from "react";
import { review as reviews } from "../../api";
import type { Review, ReviewCoach } from "../../api/review";
import { usePlayerCard } from "../../app/player";
import { useSettings } from "../../db/settings";

/** The side the player had in the review's game: their card's name or one of their own names. */
export function playerSide(review: Pick<Review, "white" | "black">, names: readonly string[]): "w" | "b" | undefined {
  const mine = new Set(names.map((n) => n.toLowerCase()));
  const w = mine.has(review.white.toLowerCase());
  const b = mine.has(review.black.toLowerCase());
  return w === b ? undefined : w ? "w" : "b";
}

/**
 * The coach's lines for a finished server review, asked once per review, name and piece. None
 * for a review made on this computer (offline), with the coach off, or before it has a name;
 * a failure leaves the page as it is without the coach, with no error.
 */
export function useCoachLines(review: Review | undefined, local: boolean): ReviewCoach | undefined {
  const on = useSettings((s) => s.coachOn);
  const name = useSettings((s) => s.coachName);
  const piece = useSettings((s) => s.coachPiece);
  const myNames = useSettings((s) => s.myNames);
  const card = usePlayerCard()?.username;
  const [got, setGot] = useState<{ ask: string; coach: ReviewCoach }>();

  const done = review?.status === "done" && !local;
  const side = review ? playerSide(review, card ? [card, ...myNames] : myNames) : undefined;
  const ask = done && on && name ? `${review.id}|${name}|${piece}|${side ?? ""}` : undefined;

  useEffect(() => {
    if (!ask || !review || !name) return;
    let live = true;
    reviews
      .coach(review.id, name, piece, side)
      .then((coach) => live && setGot({ ask, coach }))
      .catch((error: unknown) => console.warn("the coach's lines did not come", error));
    return () => {
      live = false;
    };
    // `ask` stands for the review, the name, the piece and the side.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask]);

  return ask && got?.ask === ask ? got.coach : undefined;
}
