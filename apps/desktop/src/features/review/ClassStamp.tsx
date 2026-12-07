import { ArrowRight, BookOpen, Check, Star, ThumbsUp, X } from "lucide-react";
import type { ReviewClass } from "../../api/review";
import { CLASS_NAMES, isError } from "./reviewState";

const SIGNS: Partial<Record<ReviewClass, string>> = {
  brilliant: "!!",
  great: "!",
  inaccuracy: "?!",
  mistake: "?",
  blunder: "??",
};
const ICONS = { best: Star, excellent: ThumbsUp, good: Check, book: BookOpen, forced: ArrowRight, miss: X } as const;

/**
 * A review class as a small ink stamp (DESIGN.md, redrawn from assets/reviews/): a square with
 * a 1.5px rule and its sign. The good finds are filled ink; mistakes are red with their sign.
 */
export function ClassStamp({ cls, size = 18 }: { cls: ReviewClass; size?: number }) {
  const tone = isError(cls)
    ? "border-accent text-accent bg-paper"
    : cls === "brilliant" || cls === "great"
      ? "border-ink bg-ink text-paper"
      : "border-ink text-ink bg-paper";
  const Icon = cls in ICONS ? ICONS[cls as keyof typeof ICONS] : undefined;
  return (
    <span
      role="img"
      aria-label={CLASS_NAMES[cls]}
      title={CLASS_NAMES[cls]}
      style={{ width: size, height: size, fontSize: size * 0.58 }}
      className={`inline-flex shrink-0 items-center justify-center rounded-[2px] border-[1.5px] font-mono leading-none font-bold ${tone}`}
    >
      {Icon ? <Icon aria-hidden size={size * 0.62} strokeWidth={2.25} /> : SIGNS[cls]}
    </span>
  );
}
