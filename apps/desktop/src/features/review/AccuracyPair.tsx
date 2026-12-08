import type { Side } from "../profile/myGames";
import type { Accuracies } from "./useAccuracies";

const shown = (n: number | null) => n?.toFixed(1) ?? "—";

/** A reviewed game's accuracies in a list row: White over Black, the player's own in bold. */
export function AccuracyPair({ accuracies, side }: { accuracies: Accuracies; side: Side }) {
  const row = (s: Side, n: number | null) => (
    <span className={`block leading-tight ${s === side ? "font-semibold text-ink" : "text-ink-2"}`}>{shown(n)}</span>
  );
  return (
    <span
      className="numeric inline-block text-right text-[length:var(--text-sm)] whitespace-nowrap"
      title={`Accuracy: White ${shown(accuracies.white)}, Black ${shown(accuracies.black)}. Open the review`}
    >
      <span className="sr-only">Accuracy, White then Black: </span>
      {row("w", accuracies.white)}
      {row("b", accuracies.black)}
    </span>
  );
}
