import type { Side } from "../profile/myGames";
import type { Accuracies } from "./useAccuracies";

const shown = (n: number | null) => n?.toFixed(1) ?? "—";

/**
 * A reviewed game's accuracies in a list row, on one line as the row's other cells: White, then
 * Black, the player's own in bold, each in a fixed width so the rows line up.
 */
export function AccuracyPair({ accuracies, side }: { accuracies: Accuracies; side: Side }) {
  const one = (s: Side, n: number | null) => (
    <span className={`inline-block w-[5ch] text-right ${s === side ? "font-semibold text-ink" : "text-ink-2"}`}>
      {shown(n)}
    </span>
  );
  return (
    <span
      className="numeric inline-flex items-baseline gap-1 text-[length:var(--text-sm)] whitespace-nowrap"
      title={`Accuracy: White ${shown(accuracies.white)}, Black ${shown(accuracies.black)}. Open the review`}
    >
      <span className="sr-only">Accuracy, White then Black: </span>
      {one("w", accuracies.white)}
      <span aria-hidden className="text-ink-2">
        ·
      </span>
      {one("b", accuracies.black)}
    </span>
  );
}
