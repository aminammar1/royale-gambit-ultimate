import {
  Alien,
  Bird,
  Bug,
  Butterfly,
  Cat,
  Cow,
  Crown,
  Dog,
  Feather,
  Fire,
  Fish,
  Ghost,
  Horse,
  Moon,
  Mountains,
  Rabbit,
  Robot,
  Rocket,
  Smiley,
  SmileyWink,
  Star,
  Sun,
  Sunglasses,
  type Icon,
} from "@phosphor-icons/react";
import { useSettings } from "../../db/settings";
import { piecesFor } from "../board/pieces";

/** The pictures a player can take: the six pieces, then drawn faces and animals. */
const PIECES = ["K", "Q", "R", "B", "N", "P"] as const;
const PIECE_NAMES: Record<(typeof PIECES)[number], string> = {
  K: "King",
  Q: "Queen",
  R: "Rook",
  B: "Bishop",
  N: "Knight",
  P: "Pawn",
};
const ICONS: Record<string, [string, Icon]> = {
  smile: ["Smile", Smiley],
  wink: ["Wink", SmileyWink],
  glasses: ["Sunglasses", Sunglasses],
  crown: ["Crown", Crown],
  ghost: ["Ghost", Ghost],
  alien: ["Alien", Alien],
  bot: ["Robot", Robot],
  cat: ["Cat", Cat],
  dog: ["Dog", Dog],
  rabbit: ["Rabbit", Rabbit],
  horse: ["Horse", Horse],
  cow: ["Cow", Cow],
  bird: ["Bird", Bird],
  fish: ["Fish", Fish],
  butterfly: ["Butterfly", Butterfly],
  bug: ["Bug", Bug],
  feather: ["Feather", Feather],
  flame: ["Flame", Fire],
  rocket: ["Rocket", Rocket],
  star: ["Star", Star],
  sun: ["Sun", Sun],
  moon: ["Moon", Moon],
  mountain: ["Mountains", Mountains],
};

/** Every picture by its stored name (`local_players.avatar`), with what it shows. */
export const AVATARS: { id: string; name: string }[] = [
  ...PIECES.map((p) => ({ id: `piece-${p.toLowerCase()}`, name: PIECE_NAMES[p] })),
  ...Object.entries(ICONS).map(([id, [name]]) => ({ id, name })),
];

/** "Zoé Martin" → "ZM", "amine" → "A". */
export const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("") || "?";

/** What a picture draws, filling its box. */
function Picture({ id, name }: { id?: string; name: string }) {
  const pieces = piecesFor(useSettings((s) => s.pieces));
  const piece = id?.startsWith("piece-") ? pieces[`w${id.slice(6).toUpperCase()}`] : undefined;
  if (piece) return <span className="block size-[82%]">{piece()}</span>;
  const icon = id ? ICONS[id] : undefined;
  if (icon) {
    const Icon = icon[1];
    return <Icon aria-hidden className="size-[62%]" weight="fill" />;
  }
  return (
    <span className="font-masthead text-[length:var(--avatar-text)] leading-none font-bold">{initials(name)}</span>
  );
}

/** A player's picture: a square box with their picture, or their initials until they pick one. */
export function Avatar({ name, avatar, size = 40 }: { name: string; avatar?: string | null; size?: number }) {
  return (
    <span
      aria-hidden
      data-avatar={avatar ?? "initials"}
      className="flex shrink-0 items-center justify-center rounded-[var(--radius)] border border-ink-2 bg-paper-2 text-ink"
      style={{ width: size, height: size, ["--avatar-text" as string]: `${Math.round(size * 0.4)}px` }}
    >
      <Picture id={avatar ?? undefined} name={name} />
    </span>
  );
}

/** The set to pick from; "Initials" takes the picture away. */
export function AvatarPicker({
  name,
  value,
  onPick,
}: {
  name: string;
  value?: string | null;
  onPick: (avatar: string | null) => void;
}) {
  // Thirty pictures: six to a row, ten in a wide form, so every row is full whatever the width.
  const cell = (on: boolean) =>
    `flex aspect-square w-full max-w-12 items-center justify-center justify-self-center rounded-[var(--radius)] border-2 p-px transition-colors duration-150 ${
      on ? "border-ink" : "border-transparent hover:border-ink-2"
    }`;
  return (
    <div className="@container">
      <div role="radiogroup" aria-label="Picture" className="grid grid-cols-6 gap-1.5 @min-[34rem]:grid-cols-10">
        <button
          type="button"
          role="radio"
          aria-checked={!value}
          aria-label="Initials"
          onClick={() => onPick(null)}
          className={cell(!value)}
        >
          <Avatar name={name || "?"} size={34} />
        </button>
        {AVATARS.map((a) => (
          <button
            key={a.id}
            type="button"
            role="radio"
            aria-checked={value === a.id}
            aria-label={a.name}
            title={a.name}
            onClick={() => onPick(a.id)}
            className={cell(value === a.id)}
          >
            <Avatar name={name} avatar={a.id} size={34} />
          </button>
        ))}
      </div>
    </div>
  );
}
