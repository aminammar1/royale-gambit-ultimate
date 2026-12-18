import { useId } from "react";
import { useReducedMotion } from "motion/react";
import { useEdition } from "../../app/edition";
import { ANIMALS, PIECE_NAMES, type CoachAccessory, type CoachMood, type CoachPiece, type CoachTint } from "./coach";

// The coach's mascot: a soft, rounded animal lit from the upper left, like the avatars of chat and
// assistant apps (ADR-10 amended 2026-12-18: the mascot is the one illustration with shading).
// Each animal has its own fur; the colour choice dresses its piece hat and its jumper. The colours
// are the animals' own, so Night prints them as they are, a touch dimmer, with no plate.

type Animal = {
  /** Fur, ear and muzzle colours. */
  fur: string;
  inner: string;
  muzzle: string;
  nose: string;
  /** The jumper and the piece hat when the colour is Natural. */
  outfit: string;
  /** Eye line and mouth line, in the 120-unit box. */
  ey: number;
  my: number;
};

const ANIMAL: Record<CoachPiece, Animal> = {
  king: { fur: "#efb45c", inner: "#c9732f", muzzle: "#fdebd0", nose: "#7a4430", outfit: "#f2c14e", ey: 51, my: 66 },
  queen: { fur: "#b9b7c6", inner: "#f3b3c1", muzzle: "#f6f2f2", nose: "#e48aa0", outfit: "#e58fae", ey: 51, my: 65 },
  rook: { fur: "#a8744f", inner: "#e2bd94", muzzle: "#ecd3b1", nose: "#3f2a20", outfit: "#8f9bab", ey: 50, my: 67 },
  bishop: { fur: "#a7b3c6", inner: "#f0c3cc", muzzle: "#c3ccda", nose: "#5b6576", outfit: "#9d86c8", ey: 49, my: 64 },
  knight: { fur: "#cb8d5b", inner: "#6e432a", muzzle: "#f1d4b6", nose: "#6b4331", outfit: "#6f9bd1", ey: 48, my: 69 },
  pawn: { fur: "#c8c2bc", inner: "#f2b2bf", muzzle: "#f4efeb", nose: "#e8889c", outfit: "#86c4a0", ey: 52, my: 65 },
};

/** The colour choice: Natural is each animal's own; the others are the board themes' squares. */
const TINTS: Record<Exclude<CoachTint, "paper">, string> = {
  wood: "#d9b27c",
  olive: "#98a079",
  ocean: "#7fa0bf",
  gold: "#d8b061",
  sakura: "#eaa7b8",
  arcade: "#ab98dc",
};

/** The colour that dresses the mascot (Settings › Coach shows it as the swatch). */
export const outfitOf = (piece: CoachPiece, tint: CoachTint): string =>
  tint === "paper" ? ANIMAL[piece].outfit : TINTS[tint];

const INK = "#2a2420";
const WHITE = "#ffffff";

/** hex mixed toward `to` by t (0 to 1). */
function mix(hex: string, to: string, t: number): string {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const a = p(hex);
  const b = p(to);
  return `#${a
    .map((v, i) =>
      Math.round(v + ((b[i] ?? v) - v) * t)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

/** A ball's shading: lit at the upper left, deeper at the rim. */
function Ball({ id, colour }: { id: string; colour: string }) {
  return (
    <radialGradient id={id} cx="0.38" cy="0.3" r="0.78" fx="0.32" fy="0.24">
      <stop offset="0" stopColor={mix(colour, WHITE, 0.5)} />
      <stop offset="0.5" stopColor={colour} />
      <stop offset="1" stopColor={mix(colour, "#000000", 0.3)} />
    </radialGradient>
  );
}

function mane(): string {
  const n = 16;
  const pt = (r: number, t: number) => `${(60 + r * Math.cos(t)).toFixed(1)} ${(52 + r * Math.sin(t)).toFixed(1)}`;
  let d = `M${pt(30, 0)}`;
  for (let i = 0; i < n; i++) {
    const t0 = (i / n) * 2 * Math.PI;
    const t1 = ((i + 1) / n) * 2 * Math.PI;
    d += ` Q${pt(41, (t0 + t1) / 2)} ${pt(30, t1)}`;
  }
  return `${d} Z`;
}
const MANE = mane();

/** Ears, behind the head. */
function Ears({ piece, f }: { piece: CoachPiece; f: Fills }) {
  switch (piece) {
    case "king":
      return (
        <>
          <path d={MANE} fill={f.inner} />
          <circle cx="38" cy="32" r="8" fill={f.fur} />
          <circle cx="82" cy="32" r="8" fill={f.fur} />
        </>
      );
    case "queen":
      return (
        <>
          <path d="M34 46 Q33 22 40 14 Q50 22 56 30 Z M86 46 Q87 22 80 14 Q70 22 64 30 Z" fill={f.fur} />
          <path d="M39 38 Q39 26 42 21 Q47 26 50 31 Z M81 38 Q81 26 78 21 Q73 26 70 31 Z" fill={f.innerFlat} />
        </>
      );
    case "rook":
      return (
        <>
          <circle cx="37" cy="30" r="10" fill={f.fur} />
          <circle cx="83" cy="30" r="10" fill={f.fur} />
          <circle cx="37" cy="31" r="5" fill={f.innerFlat} />
          <circle cx="83" cy="31" r="5" fill={f.innerFlat} />
        </>
      );
    case "bishop":
      return (
        <>
          <ellipse cx="29" cy="54" rx="16" ry="20" fill={f.fur} />
          <ellipse cx="91" cy="54" rx="16" ry="20" fill={f.fur} />
          <ellipse cx="31" cy="55" rx="9" ry="13" fill={f.innerFlat} />
          <ellipse cx="89" cy="55" rx="9" ry="13" fill={f.innerFlat} />
        </>
      );
    case "knight":
      return (
        <>
          <path d="M40 34 Q36 16 42 10 Q50 18 52 28 Z M80 34 Q84 16 78 10 Q70 18 68 28 Z" fill={f.fur} />
          <path d="M42 28 Q41 19 43 15 Q47 20 48 26 Z M78 28 Q79 19 77 15 Q73 20 72 26 Z" fill={f.innerFlat} />
        </>
      );
    case "pawn":
      return (
        <>
          <circle cx="34" cy="31" r="15" fill={f.fur} />
          <circle cx="86" cy="31" r="15" fill={f.fur} />
          <circle cx="35" cy="32" r="8.5" fill={f.innerFlat} />
          <circle cx="85" cy="32" r="8.5" fill={f.innerFlat} />
        </>
      );
  }
}

/** The face's own shapes over the head: muzzle and nose. */
function Muzzle({ piece, f, a }: { piece: CoachPiece; f: Fills; a: Animal }) {
  const { my } = a;
  switch (piece) {
    case "king":
    case "rook":
      return (
        <>
          <ellipse cx="60" cy={my - 3} rx="13" ry="9.5" fill={f.muzzle} />
          <ellipse cx="60" cy={my - 8} rx="4.4" ry="3.2" fill={a.nose} />
          <ellipse cx="58.6" cy={my - 9} rx="1.4" ry="0.8" fill={WHITE} opacity="0.6" />
        </>
      );
    case "queen":
    case "pawn":
      return (
        <>
          <ellipse cx="55" cy={my - 4} rx="6.5" ry="5" fill={f.muzzle} />
          <ellipse cx="65" cy={my - 4} rx="6.5" ry="5" fill={f.muzzle} />
          <ellipse cx="60" cy={my - 8} rx="3.2" ry="2.4" fill={a.nose} />
          <path
            d={`M48 ${my - 5} L35 ${my - 8} M48 ${my - 2} L35 ${my - 1} M72 ${my - 5} L85 ${my - 8} M72 ${my - 2} L85 ${my - 1}`}
            stroke={mix(a.fur, "#000000", 0.35)}
            strokeWidth="1"
            strokeLinecap="round"
            opacity="0.7"
          />
        </>
      );
    case "bishop":
      // The trunk, curling up at its tip.
      return (
        <path
          d={`M60 ${my - 10} C59 ${my} 60 ${my + 8} 68 ${my + 10} C74 ${my + 11} 77 ${my + 6} 75 ${my + 3}`}
          fill="none"
          stroke={f.furFlat}
          strokeWidth="9"
          strokeLinecap="round"
        />
      );
    case "knight":
      return (
        <>
          <ellipse cx="60" cy={my - 4} rx="15" ry="11" fill={f.muzzle} />
          <ellipse cx="54.5" cy={my - 5} rx="1.8" ry="2.4" fill={a.nose} />
          <ellipse cx="65.5" cy={my - 5} rx="1.8" ry="2.4" fill={a.nose} />
        </>
      );
  }
}

/** The piece each animal wears, in the outfit colour. */
function Hat({ piece, f }: { piece: CoachPiece; f: Fills }) {
  switch (piece) {
    case "king":
      return (
        <>
          <path d="M45 29 L44 11 L52.5 18 L60 8 L67.5 18 L76 11 L75 29 Q60 25 45 29 Z" fill={f.outfit} />
          <circle cx="60" cy="8" r="2.6" fill={f.outfit} />
          <circle cx="60" cy="23" r="2.4" fill="#e0607e" />
        </>
      );
    case "queen":
      return (
        <>
          <path d="M48 30 Q47 22 50 17 L55 23 L60 14 L65 23 L70 17 Q73 22 72 30 Q60 26 48 30 Z" fill={f.outfit} />
          <circle cx="60" cy="13" r="2.4" fill={f.outfit} />
          <circle cx="50" cy="16" r="1.8" fill={f.outfit} />
          <circle cx="70" cy="16" r="1.8" fill={f.outfit} />
        </>
      );
    case "rook":
      return (
        <path
          d="M45 28 V14 Q45 12 47 12 H51 V17 H56 V12 H64 V17 H69 V12 H73 Q75 12 75 14 V28 Q60 24 45 28 Z"
          fill={f.outfit}
        />
      );
    case "bishop":
      return (
        <>
          <path d="M47 30 Q48 14 60 5 Q72 14 73 30 Q60 26 47 30 Z" fill={f.outfit} />
          <path d="M66 12 L58 23" stroke={WHITE} strokeOpacity="0.75" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="60" cy="5" r="2.8" fill={f.outfit} />
        </>
      );
    case "knight":
      // A forelock in the mane's colour, and a plume in the outfit's.
      return (
        <>
          <path d="M48 31 Q48 20 56 22 Q58 12 66 18 Q74 16 72 30 Q60 24 48 31 Z" fill={f.innerFlat} />
          <path d="M60 18 Q55 6 66 2 Q64 10 70 12 Q64 14 60 18 Z" fill={f.outfit} />
        </>
      );
    case "pawn":
      return (
        <>
          <path d="M51 28 Q60 23 69 28 L66 22 L54 22 Z" fill={f.outfit} />
          <circle cx="60" cy="17" r="6.5" fill={f.outfit} />
        </>
      );
  }
}

/** Tails, behind the body at the lower right. */
const TAILS: Record<CoachPiece, string> = {
  king: "M80 104 Q100 106 99 90",
  queen: "M80 106 Q106 104 100 84 Q98 76 103 72",
  rook: "",
  bishop: "M82 104 Q94 108 95 98",
  knight: "M80 102 Q98 98 100 110",
  pawn: "M80 108 Q106 114 104 96 Q102 84 111 80",
};

type Fills = {
  fur: string;
  furFlat: string;
  inner: string;
  innerFlat: string;
  muzzle: string;
  outfit: string;
};

export type MascotProps = {
  piece: CoachPiece;
  mood?: CoachMood;
  tint?: CoachTint;
  accessory?: CoachAccessory;
  /** Width and height in CSS pixels (or any CSS length). */
  size?: number | string;
  /** No breath, blink or moving mouth (small previews); reduced motion stills it anyway. */
  still?: boolean;
  /** Spoken name; empty hides it from assistive tech when a caption says it already. */
  label?: string;
};

/** The coach's mascot: one of six animals in one of four moods. */
export function Mascot({
  piece,
  mood = "idle",
  tint = "paper",
  accessory = "none",
  size = 96,
  still = false,
  label,
}: MascotProps) {
  const night = useEdition() === "night";
  const reduce = useReducedMotion();
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const moving = !still && !reduce;
  const a = ANIMAL[piece];
  const { ey, my } = a;
  const happy = mood === "happy";
  const worried = mood === "worried";
  const talking = mood === "talk";
  const outfit = outfitOf(piece, tint);
  const id = (k: string) => `${uid}-${k}`;
  const f: Fills = {
    fur: `url(#${id("fur")})`,
    furFlat: a.fur,
    inner: `url(#${id("inner")})`,
    innerFlat: a.inner,
    muzzle: `url(#${id("muzzle")})`,
    outfit: `url(#${id("outfit")})`,
  };
  const lookX = talking ? 1 : worried ? -0.8 : 0.4;
  const lookY = worried ? -1 : 0.4;
  const eyesX = [49, 71] as const;
  const paws = happy
    ? ([
        [37, 95],
        [92, 72],
      ] as const)
    : worried
      ? ([
          [50, 84],
          [70, 84],
        ] as const)
      : talking
        ? ([
            [37, 95],
            [89, 88],
          ] as const)
        : ([
            [37, 95],
            [83, 95],
          ] as const);
  const said =
    label ??
    `The ${PIECE_NAMES[piece]} coach, a ${ANIMALS[piece]}, ${happy ? "pleased" : worried ? "worried" : talking ? "talking" : "calm"}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      role={said ? "img" : undefined}
      aria-label={said || undefined}
      aria-hidden={said ? undefined : true}
      className="block shrink-0 overflow-visible"
      // Night: the same colours, a touch dimmer so they do not glare on the dark page.
      style={night ? { filter: "brightness(0.9) saturate(0.92)" } : undefined}
    >
      <defs>
        <Ball id={id("fur")} colour={a.fur} />
        <Ball id={id("inner")} colour={a.inner} />
        <Ball id={id("muzzle")} colour={a.muzzle} />
        <Ball id={id("outfit")} colour={outfit} />
      </defs>
      <g>
        {moving ? (
          <animateTransform
            attributeName="transform"
            type="translate"
            values="0 0;0 -1.5;0 0"
            dur="3.4s"
            repeatCount="indefinite"
          />
        ) : null}
        {TAILS[piece] ? (
          <path d={TAILS[piece]} fill="none" stroke={a.fur} strokeWidth="5" strokeLinecap="round" />
        ) : (
          <circle cx="83" cy="106" r="6" fill={f.fur} />
        )}
        {/* Feet, then the jumper. */}
        <ellipse cx="48" cy="113" rx="9" ry="5.5" fill={f.fur} />
        <ellipse cx="72" cy="113" rx="9" ry="5.5" fill={f.fur} />
        <ellipse cx="60" cy="97" rx="24" ry="17" fill={f.outfit} />
        <path
          d="M44 90 Q60 97 76 90"
          fill="none"
          stroke={WHITE}
          strokeOpacity="0.35"
          strokeWidth="2"
          strokeLinecap="round"
        />

        <Ears piece={piece} f={f} />
        <circle cx="60" cy="52" r="28" fill={f.fur} />
        <Muzzle piece={piece} f={f} a={a} />
        <Hat piece={piece} f={f} />

        {/* Cheeks. */}
        <ellipse cx="41" cy={ey + 11} rx="5" ry="3.2" fill="#f08a9c" opacity="0.4" />
        <ellipse cx="79" cy={ey + 11} rx="5" ry="3.2" fill="#f08a9c" opacity="0.4" />

        {happy ? (
          <path
            d={eyesX.map((x) => `M${x - 5} ${ey + 2} Q${x} ${ey - 5} ${x + 5} ${ey + 2}`).join(" ")}
            fill="none"
            stroke={INK}
            strokeWidth="2.6"
            strokeLinecap="round"
          />
        ) : (
          <>
            <g>
              {moving ? (
                <animate
                  attributeName="opacity"
                  values="1;0;1"
                  keyTimes="0;0.93;0.97"
                  dur="4.6s"
                  calcMode="discrete"
                  repeatCount="indefinite"
                />
              ) : null}
              {eyesX.map((x) => (
                <g key={x}>
                  <ellipse cx={x + lookX} cy={ey + lookY} rx={worried ? 4 : 4.8} ry={worried ? 4.8 : 5.8} fill={INK} />
                  <circle cx={x + lookX + 1.6} cy={ey + lookY - 2} r="1.8" fill={WHITE} />
                  <circle cx={x + lookX - 1.4} cy={ey + lookY + 2} r="0.9" fill={WHITE} opacity="0.8" />
                </g>
              ))}
            </g>
            {moving ? (
              <path
                d={eyesX.map((x) => `M${x - 5} ${ey} Q${x} ${ey + 3} ${x + 5} ${ey}`).join(" ")}
                fill="none"
                stroke={INK}
                strokeWidth="2.2"
                strokeLinecap="round"
                opacity="0"
              >
                <animate
                  attributeName="opacity"
                  values="0;1;0"
                  keyTimes="0;0.93;0.97"
                  dur="4.6s"
                  calcMode="discrete"
                  repeatCount="indefinite"
                />
              </path>
            ) : null}
          </>
        )}
        {worried ? (
          <path
            d={`M${eyesX[0] - 5} ${ey - 9} L${eyesX[0] + 4} ${ey - 12} M${eyesX[1] - 4} ${ey - 12} L${eyesX[1] + 5} ${ey - 9}`}
            fill="none"
            stroke={mix(a.fur, "#000000", 0.5)}
            strokeWidth="2"
            strokeLinecap="round"
          />
        ) : null}

        {talking ? (
          <ellipse cx="60" cy={my + 2} rx="4.5" ry="4" fill="#7a3340">
            {moving ? (
              <animate attributeName="ry" values="4;1.6" dur="0.36s" calcMode="discrete" repeatCount="indefinite" />
            ) : null}
          </ellipse>
        ) : null}
        {mood === "idle" ? (
          <path
            d={`M55 ${my + 1} Q60 ${my + 5} 65 ${my + 1}`}
            fill="none"
            stroke={INK}
            strokeWidth="2"
            strokeLinecap="round"
          />
        ) : null}
        {happy ? (
          <>
            <path d={`M53 ${my} Q60 ${my + 11} 67 ${my} Z`} fill="#7a3340" />
            <ellipse cx="60" cy={my + 5.5} rx="3.6" ry="2" fill="#ef8a9a" />
            <path
              d="M98 22 l1.8 4.2 l4.2 1.8 l-4.2 1.8 l-1.8 4.2 l-1.8 -4.2 l-4.2 -1.8 l4.2 -1.8 Z"
              fill={ANIMAL.king.outfit}
            />
          </>
        ) : null}
        {worried ? (
          <>
            <path
              d={`M55 ${my + 3} Q60 ${my - 1} 65 ${my + 3}`}
              fill="none"
              stroke={INK}
              strokeWidth="2"
              strokeLinecap="round"
            />
            <path d="M92 30 Q97 39 92 42 Q87 39 92 30 Z" fill="#a9d6f2" />
          </>
        ) : null}

        {accessory === "glasses" ? (
          <g fill={WHITE} fillOpacity="0.18" stroke={INK} strokeWidth="2">
            <circle cx={eyesX[0]} cy={ey} r="8.5" />
            <circle cx={eyesX[1]} cy={ey} r="8.5" />
            <path d={`M57.5 ${ey} Q60 ${ey - 2} 62.5 ${ey}`} fill="none" />
          </g>
        ) : null}
        {accessory === "monocle" ? (
          <>
            <circle
              cx={eyesX[1]}
              cy={ey}
              r="8.5"
              fill={WHITE}
              fillOpacity="0.18"
              stroke={ANIMAL.king.outfit}
              strokeWidth="2.2"
            />
            <path
              d={`M${eyesX[1] + 8} ${ey + 3} Q${eyesX[1] + 14} ${ey + 16} ${eyesX[1] + 9} ${ey + 26}`}
              fill="none"
              stroke={ANIMAL.king.outfit}
              strokeWidth="1.2"
            />
          </>
        ) : null}
        {accessory === "headphones" ? (
          <>
            <path
              d={`M29 ${ey + 4} C29 ${ey - 38} 91 ${ey - 38} 91 ${ey + 4}`}
              fill="none"
              stroke="#4a4552"
              strokeWidth="4"
              strokeLinecap="round"
            />
            <rect x="23" y={ey - 5} width="11" height="17" rx="5" fill={f.outfit} />
            <rect x="86" y={ey - 5} width="11" height="17" rx="5" fill={f.outfit} />
          </>
        ) : null}
        {accessory === "scarf" ? (
          <>
            <path d="M40 78 Q60 88 80 78 L81 86 Q60 96 39 86 Z" fill={f.outfit} />
            <path d="M68 87 L73 104 L63 102 Z" fill={f.outfit} />
            <path
              d="M47 82 l1.5 6 M55 84 l0.5 6 M65 84 l-0.5 6 M73 82 l-1.5 6"
              stroke={WHITE}
              strokeOpacity="0.7"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </>
        ) : null}
        {accessory === "bowtie" ? (
          <>
            <path d="M60 83 L48 76 Q46 83 48 90 Z M60 83 L72 76 Q74 83 72 90 Z" fill="#3c4566" />
            <circle cx="60" cy="83" r="3.2" fill="#3c4566" />
            <circle cx="58.8" cy="81.8" r="1" fill={WHITE} opacity="0.5" />
          </>
        ) : null}

        {paws.map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="6.5" fill={f.fur} />
        ))}
      </g>
    </svg>
  );
}
