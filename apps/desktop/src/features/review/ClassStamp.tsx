import { ArrowRight, BookOpen, Check, Star, ThumbsUp, X } from "lucide-react";
import type { ReviewClass } from "../../api/review";
import { CLASS_NAMES, classColour, onClassColour } from "./reviewState";

const SIGNS: Partial<Record<ReviewClass, string>> = {
  brilliant: "!!",
  great: "!",
  inaccuracy: "?!",
  mistake: "?",
  blunder: "??",
};
const ICONS = { best: Star, excellent: ThumbsUp, good: Check, book: BookOpen, forced: ArrowRight, miss: X } as const;

/**
 * A review class as a small stamp (DESIGN.md): a square of the class's colour, radius 2px, with
 * its sign or icon printed on it, so the colour never stands alone.
 */
export function ClassStamp({ cls, size = 18 }: { cls: ReviewClass; size?: number }) {
  const Icon = cls in ICONS ? ICONS[cls as keyof typeof ICONS] : undefined;
  return (
    <span
      role="img"
      aria-label={CLASS_NAMES[cls]}
      title={CLASS_NAMES[cls]}
      style={{
        width: size,
        height: size,
        fontSize: size * 0.56,
        background: classColour(cls),
        color: onClassColour(cls),
      }}
      className="inline-flex shrink-0 items-center justify-center rounded-[2px] font-mono leading-none font-bold"
    >
      {Icon ? <Icon aria-hidden size={size * 0.62} strokeWidth={2.5} /> : SIGNS[cls]}
    </span>
  );
}

/** The class stamp on the corner of the square the move landed on, as chess sites mark it. */
export function SquareStamp({ square, flipped, cls }: { square: string; flipped: boolean; cls: ReviewClass }) {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]) - 1;
  const col = flipped ? 7 - file : file;
  const row = flipped ? rank : 7 - rank;
  return (
    <span
      className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
      style={{ left: `${(col + 1) * 12.5}%`, top: `${row * 12.5}%` }}
    >
      <ClassStamp cls={cls} size={24} />
    </span>
  );
}
