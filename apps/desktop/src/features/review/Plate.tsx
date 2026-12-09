/**
 * A player's plate above or below the board: their colour, name and rating, and their accuracy
 * printed as a score box (paper for White, ink for Black), as the report prints it. Review and
 * Analysis (live accuracy) both use it.
 */
/** An accuracy box in the edition's own paper and ink: White's always the light one, Black's the dark. */
export const sideColors = (color: "w" | "b") =>
  color === "w"
    ? "border-ink bg-paper text-ink [[data-edition=night]_&]:bg-ink [[data-edition=night]_&]:text-paper"
    : "border-ink bg-ink text-paper [[data-edition=night]_&]:bg-paper [[data-edition=night]_&]:text-ink";

export function Plate({
  name,
  elo,
  accuracy,
  gameRating,
  color,
}: {
  name: string;
  elo?: number | string | null;
  accuracy?: number | null;
  gameRating?: number | null;
  color: "w" | "b";
}) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 py-1.5">
      <span className="flex min-w-0 items-center gap-2 font-body text-[length:var(--text-md)] font-semibold text-ink">
        <span
          aria-hidden
          className={`size-3.5 shrink-0 rounded-[2px] border border-ink-2 ${color === "w" ? "bg-[var(--board-light)]" : "bg-[var(--board-dark)]"}`}
        />
        <span className="truncate">{name}</span>
        {elo ? <span className="numeric font-normal text-ink-2">({elo})</span> : null}
      </span>
      {accuracy !== null && accuracy !== undefined ? (
        <span className="flex shrink-0 items-center gap-2.5">
          {gameRating ? (
            <span
              className="numeric text-[length:var(--text-sm)] text-ink-2"
              title="Game rating: how strongly they played"
            >
              plays like {gameRating}
            </span>
          ) : null}
          <span
            aria-label={`Accuracy ${accuracy.toFixed(1)}`}
            className={`numeric min-w-16 rounded-[var(--radius)] border px-2 py-0.5 text-center text-[length:var(--text-lg)] font-bold ${sideColors(color)}`}
          >
            {accuracy.toFixed(1)}
          </span>
        </span>
      ) : null}
    </div>
  );
}
