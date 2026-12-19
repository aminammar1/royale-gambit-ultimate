import { squares } from "@/lib/board";

/** A printed diagram in the app's Classic pieces, the last move's squares lit. */
export function Board({ placement, move, size, label }: { placement: string; move: string; size: number; label: string }) {
  return (
    <div className="board" role="img" aria-label={label} style={{ width: size }}>
      {squares(placement, move).map((s) => (
        <div key={s.name} className="sq" data-light={s.light || undefined} data-moved={s.moved ?? undefined}>
          {s.piece && (
            <img src={`/pieces/${s.piece === s.piece.toUpperCase() ? "w" : "b"}${s.piece.toUpperCase()}.png`} alt="" />
          )}
        </div>
      ))}
    </div>
  );
}
