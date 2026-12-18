import { useId, type KeyboardEvent } from "react";
import {
  ANIMALS,
  COACH_PIECES,
  MAX_COACH_NAME,
  PIECE_NAMES,
  SUGGESTED_NAMES,
  coachNameProblem,
  type CoachPiece,
  type CoachTint,
  type CoachAccessory,
} from "./coach";
import { Mascot } from "./Mascot";

type Props = {
  piece: CoachPiece;
  name: string;
  onPiece: (piece: CoachPiece) => void;
  onName: (name: string) => void;
  /** Enter in the name field. */
  onSubmit?: () => void;
  tint?: CoachTint;
  accessory?: CoachAccessory;
  /** Tile size in pixels. */
  size?: number;
  /** The headings over the two parts; none on Game Review's bubble. */
  headings?: boolean;
};

/** Six mascots to pick from (arrow keys move the pick), then its name with three suggestions. */
export function CoachPicker({
  piece,
  name,
  onPiece,
  onName,
  onSubmit,
  tint,
  accessory,
  size = 56,
  headings = true,
}: Props) {
  const id = useId();
  const problem = name.length > 0 ? coachNameProblem(name) : undefined;

  const onKey = (event: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = COACH_PIECES[(COACH_PIECES.indexOf(piece) + step + COACH_PIECES.length) % COACH_PIECES.length];
    onPiece(next);
    document.getElementById(`${id}-${next}`)?.focus();
  };

  return (
    <div>
      {headings ? (
        <h3 id={`${id}-pieces`} className="label text-ink">
          Piece
        </h3>
      ) : null}
      <div
        role="radiogroup"
        aria-label={headings ? undefined : "Your coach"}
        aria-labelledby={headings ? `${id}-pieces` : undefined}
        onKeyDown={onKey}
        className="mt-2 grid grid-cols-6 gap-1.5 max-[639px]:grid-cols-3"
      >
        {COACH_PIECES.map((p) => {
          const on = p === piece;
          return (
            <button
              key={p}
              id={`${id}-${p}`}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on ? 0 : -1}
              title={`The ${PIECE_NAMES[p]}: a ${ANIMALS[p]}`}
              onClick={() => onPiece(p)}
              className={`label flex flex-col items-center gap-1 rounded-[var(--radius)] px-0.5 pt-1.5 pb-1 text-[0.625rem] text-ink ${
                on ? "border-2 border-ink bg-paper-2" : "border border-rule hover:border-ink-2 hover:bg-paper-2"
              }`}
            >
              <Mascot piece={p} size={size} still tint={tint} accessory={accessory} label="" />
              {PIECE_NAMES[p]}
            </button>
          );
        })}
      </div>

      {headings ? (
        <h3 className="label mt-5 text-ink">
          <label htmlFor={`${id}-name`}>Its name</label>
        </h3>
      ) : null}
      <div className={`flex flex-wrap items-center gap-2 ${headings ? "mt-2" : "mt-3"}`}>
        <input
          id={`${id}-name`}
          aria-label={headings ? undefined : "Its name"}
          className="h-10 w-48 rounded-[var(--radius)] border border-ink-2 bg-paper px-3 font-body text-[length:var(--text-md)] text-ink placeholder:text-ink-2 hover:border-ink"
          maxLength={MAX_COACH_NAME}
          spellCheck={false}
          autoComplete="off"
          placeholder={SUGGESTED_NAMES[piece][0]}
          value={name}
          aria-invalid={Boolean(problem)}
          aria-describedby={`${id}-rule`}
          onChange={(e) => onName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") onSubmit?.();
          }}
        />
        {SUGGESTED_NAMES[piece].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => onName(n)}
            className="h-9 rounded-[var(--radius)] border border-ink-2 px-2.5 font-body text-[length:var(--text-sm)] text-ink hover:border-ink"
          >
            {n}
          </button>
        ))}
      </div>
      <p id={`${id}-rule`} className="mt-2 font-body text-[length:var(--text-sm)] text-ink-2">
        {problem ? (
          <span role="alert" className="text-accent">
            <span aria-hidden>✗ </span>
            {problem}
          </span>
        ) : (
          `Up to ${MAX_COACH_NAME} letters. It signs its comments on Game Review.`
        )}
      </p>
    </div>
  );
}
