import { useEffect, useRef } from "react";
import type { ReviewClass } from "../../api/review";
import type { Game } from "../../chess/game";
import { ClassStamp } from "../review/ClassStamp";

type Row = { number: number; white?: { ply: number; san: string }; black?: { ply: number; san: string } };

/** The moves as score-sheet rows: "12. Nf3 Nc6". A game that starts with Black to move opens "1. … e5". */
function rows(game: Game): Row[] {
  const [, side, , , , full] = game.startFen.split(" ");
  let number = Number(full) || 1;
  let white = side !== "b";
  const out: Row[] = [];
  game.plies.forEach((p, i) => {
    const ply = i + 1;
    if (white) out.push({ number, white: { ply, san: p.san } });
    else {
      const last = out.at(-1);
      if (last && last.number === number && !last.black) last.black = { ply, san: p.san };
      else out.push({ number, black: { ply, san: p.san } });
      number += 1;
    }
    white = !white;
  });
  return out;
}

/** The score sheet: every move a button that takes the board there; the current move boxed. */
export function ScoreSheet({
  game,
  cursor,
  onGo,
  empty = "No moves yet. Play one on the board, or set up a position below.",
  marks,
  fill = false,
}: {
  /** Takes the height its column leaves (wide windows), instead of a fixed share of the window. */
  fill?: boolean;
  game: Game;
  cursor: number;
  onGo: (ply: number) => void;
  /** What the sheet says before the first move. */
  empty?: string;
  /** A review's class of each move (index 0 is the first), shown as a stamp after it. */
  marks?: readonly (ReviewClass | undefined)[];
}) {
  const current = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // Braces matter: scrollIntoView returns a promise in newer engines, and an effect may only
    // return a clean-up function.
    void current.current?.scrollIntoView({ block: "nearest" });
  }, [cursor]);
  const list = rows(game);

  const cell = (move?: { ply: number; san: string }) =>
    move ? (
      <button
        type="button"
        ref={move.ply === cursor ? current : undefined}
        onClick={() => onGo(move.ply)}
        aria-current={move.ply === cursor ? "step" : undefined}
        className={`numeric w-full rounded-[var(--radius)] border px-2.5 py-1.5 text-left text-[length:var(--text-lg)] ${
          move.ply === cursor ? "border-ink bg-paper-2 text-ink" : "border-transparent text-ink hover:bg-paper-2/60"
        }`}
      >
        <span className="inline-flex items-center gap-1.5">
          {move.san}
          {marks?.[move.ply - 1] ? <ClassStamp cls={marks[move.ply - 1] as ReviewClass} size={14} /> : null}
        </span>
      </button>
    ) : (
      <span className="numeric px-2 py-1 text-ink-2">…</span>
    );

  if (list.length === 0) {
    return <p className="mt-4 font-body text-[length:var(--text-sm)] text-ink-2 italic">{empty}</p>;
  }
  return (
    <ol
      className={`mt-2 overflow-y-auto ${fill ? "max-h-[min(46vh,30rem)] min-[1440px]:max-h-none min-[1440px]:min-h-0 min-[1440px]:flex-1" : "max-h-[min(46vh,30rem)]"}`}
      aria-label="Moves"
    >
      {list.map((r) => (
        <li
          key={`${r.number}-${r.white?.ply ?? r.black?.ply}`}
          className="grid grid-cols-[2.75rem_1fr_1fr] items-center border-b border-rule"
        >
          <span className="numeric pr-1 text-right text-[length:var(--text-md)] text-ink-2">{r.number}.</span>
          {cell(r.white)}
          {cell(r.black)}
        </li>
      ))}
    </ol>
  );
}
