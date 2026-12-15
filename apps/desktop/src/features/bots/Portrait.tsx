import { useEdition } from "../../app/edition";
import sovietFlag from "../../assets/flags/su.svg";
import { Flag } from "../../ui/Flag";
import { FLAG_NAMES, championOf, type ChampionId, type FlagCode } from "./roster";

// Engraved by scripts/engrave.py from the champion photos (assets/wc-pictures, CREDITS.md).
const ART = import.meta.glob<string>("../../assets/bots/*.png", { eager: true, import: "default" });
const art = (id: ChampionId) => ART[`../../assets/bots/${id}.png`];

/**
 * A champion engraved in ink. By day it prints on the page's paper; at night on its own paper
 * plate, shaded like the board: inverted, an engraving would read as a negative.
 * `face` zooms past the faded edge onto the face, for thumbnails; `whole` shows all of it, in a
 * frame wider than tall.
 */
export function Portrait({
  id,
  face = false,
  whole = false,
  className = "",
}: {
  id: ChampionId;
  face?: boolean;
  whole?: boolean;
  className?: string;
}) {
  const night = useEdition() === "night";
  return (
    <span
      className={`relative block overflow-hidden ${night ? "bg-[var(--board-light)] brightness-[0.86]" : "bg-paper"} ${className}`}
    >
      <img
        src={art(id)}
        alt={`${championOf(id).name}, engraved in ink`}
        draggable={false}
        className={`size-full object-[50%_42%] ${whole ? "object-contain" : "object-cover"} ${face ? "scale-[1.35]" : ""}`}
      />
    </span>
  );
}

/** The flag a champion played under at the time, sized by the font size (1.33em by 1em). */
export function ChampionFlag({ code, className = "" }: { code: FlagCode; className?: string }) {
  if (code !== "su") return <Flag code={code} className={className} />;
  return (
    <img
      src={sovietFlag}
      alt=""
      aria-hidden
      title={FLAG_NAMES.su}
      className={`inline-block h-[1em] w-[1.333em] shrink-0 object-cover outline outline-1 -outline-offset-1 outline-ink/15 ${className}`}
    />
  );
}
