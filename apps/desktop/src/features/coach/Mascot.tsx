import { useReducedMotion } from "motion/react";
import { useEdition } from "../../app/edition";
import { ANIMALS, PIECE_NAMES, type CoachAccessory, type CoachMood, type CoachPiece, type CoachTint } from "./coach";

// The coach's mascot, drawn in the paper's ink with one fill colour (the canvas's Mascot board).
// Lines and paper come from the edition's tokens; the eyes keep Day's paper and ink in both
// editions, so Night never turns them inside out.

const TINTS: Record<CoachTint, string> = {
  paper: "var(--paper-2)",
  // Board themes' square colours (BOARD_THEME_COLOURS), softened where a light square was too pale.
  wood: "#e2c9a1",
  olive: "#a9ae8e",
  ocean: "#9fb6ca",
  gold: "#d9be8c",
  sakura: "#efc3ce",
  arcade: "#c5b6e6",
};
const EYE = "#fbf8f1";
const PUPIL = "#1b1a17";

/** Eye line and mouth line of each animal, in the 120-unit box. */
const FACE: Record<CoachPiece, [number, number]> = {
  king: [46, 62],
  queen: [47, 61],
  rook: [45, 65],
  bishop: [44, 68],
  knight: [42, 69],
  pawn: [47, 62],
};

/** Tails at the lower right, clear of the gesturing hand: the line, and a tuft when there is one. */
const TAILS: Record<CoachPiece, [string, string]> = {
  king: ["M85 100 Q104 102 103 86", "M103 86 q-5 -6 0 -10 q5 4 0 10 Z"],
  queen: ["M85 101 Q110 100 104 80 Q101 72 107 70", ""],
  rook: ["", "M84 101 a5 5 0 1 0 10 0 a5 5 0 1 0 -10 0 Z"],
  bishop: ["M86 100 Q98 104 99 94", "M99 94 l-3 -5 l4 1 l2 -4 l1 5 Z"],
  knight: ["M85 98 Q98 96 100 104", "M86 96 Q102 88 106 106 Q98 100 92 104 Z"],
  pawn: ["M86 104 Q108 110 106 94 Q104 82 113 80", ""],
};

const EYES_X = [50, 70] as const;

function mane(): string {
  const n = 14;
  const pt = (r: number, t: number) => `${(60 + r * Math.cos(t)).toFixed(1)} ${(50 + r * Math.sin(t)).toFixed(1)}`;
  let d = `M${pt(28, 0)}`;
  for (let i = 0; i < n; i++) {
    const t0 = (i / n) * 2 * Math.PI;
    const t1 = ((i + 1) / n) * 2 * Math.PI;
    d += ` Q${pt(38, (t0 + t1) / 2)} ${pt(28, t1)}`;
  }
  return `${d} Z`;
}
const MANE = mane();

function Head({ piece, tint }: { piece: CoachPiece; tint: string }) {
  const paper = "var(--paper)";
  const rule = "var(--rule)";
  switch (piece) {
    case "king":
      return (
        <>
          <path d={MANE} fill={tint} />
          <circle cx="41" cy="33" r="6" fill={paper} />
          <circle cx="79" cy="33" r="6" fill={paper} />
          <circle cx="60" cy="51" r="22" fill={paper} />
          <path d="M44 22 L44 8 L52 14 L60 5 L68 14 L76 8 L76 22 Q60 18 44 22 Z" fill={tint} />
          <circle cx="60" cy="13" r="2" fill="var(--ink)" stroke="none" />
          <path d="M56 54 L64 54 L60 58.5 Z" fill="var(--ink)" strokeWidth="1.6" />
        </>
      );
    case "queen":
      return (
        <>
          <path d="M37 44 L39 17 L56 30 Z M83 44 L81 17 L64 30 Z" fill={paper} />
          <path d="M42 35 L42 23 L50 30 M78 35 L78 23 L70 30" fill="none" stroke={rule} strokeWidth="1.6" />
          <ellipse cx="60" cy="51" rx="25" ry="22" fill={paper} />
          <path d="M49 30 L50 19 L55 25 L60 16 L65 25 L70 19 L71 30 Q60 27 49 30 Z" fill={tint} />
          <circle cx="50" cy="18" r="2" fill={tint} />
          <circle cx="60" cy="15" r="2" fill={tint} />
          <circle cx="70" cy="18" r="2" fill={tint} />
          <path d="M57 55 L63 55 L60 58 Z" fill="var(--ink)" strokeWidth="1.4" />
        </>
      );
    case "rook":
      return (
        <>
          <circle cx="38" cy="31" r="9" fill={paper} />
          <circle cx="82" cy="31" r="9" fill={paper} />
          <circle cx="38" cy="31" r="4" fill={tint} stroke="none" />
          <circle cx="82" cy="31" r="4" fill={tint} stroke="none" />
          <circle cx="60" cy="50" r="25" fill={paper} />
          <path d="M45 29 V13 H52 V18 H57 V13 H63 V18 H68 V13 H75 V29 Q60 25 45 29 Z" fill={tint} />
          <ellipse cx="60" cy="62" rx="12" ry="9" fill={tint} />
          <ellipse cx="60" cy="57.5" rx="4.2" ry="3" fill="var(--ink)" stroke="none" />
        </>
      );
    case "bishop":
      return (
        <>
          <ellipse cx="34" cy="51" rx="13" ry="18" fill={tint} />
          <ellipse cx="86" cy="51" rx="13" ry="18" fill={tint} />
          <circle cx="60" cy="50" r="23" fill={paper} />
          <path d="M47 31 Q50 12 60 6 Q70 12 73 31 Q60 27 47 31 Z" fill={tint} />
          <path d="M66 13 L59 24" fill="none" strokeWidth="2" />
          <circle cx="60" cy="5" r="2.6" fill={tint} />
          <path
            d="M55 50 C55 58 57 63 63 63 C70 63 74 60 77 55 C79 52 76 49.5 74 52.5 C72 56 69 58 65 57 C63 56 64.5 53 65 50 Z"
            fill={paper}
          />
          <path d="M57 55 h5 M58 59 h6" fill="none" stroke={rule} strokeWidth="1.2" />
        </>
      );
    case "knight":
      return (
        <>
          <path d="M43 30 L38 6 L54 23 Z M77 30 L82 6 L66 23 Z" fill={paper} />
          <path d="M43 24 L41 13 L49 22 M77 24 L79 13 L71 22" fill="none" stroke={rule} strokeWidth="1.6" />
          <ellipse cx="60" cy="48" rx="23" ry="25" fill={paper} />
          <path d="M50 26 Q50 14 58 20 Q61 9 67 18 Q73 14 71 27 Q60 21 50 26 Z" fill={tint} />
          <ellipse cx="60" cy="64" rx="16" ry="11" fill={tint} />
          <ellipse cx="54" cy="61" rx="1.8" ry="2.4" fill="var(--ink)" stroke="none" />
          <ellipse cx="66" cy="61" rx="1.8" ry="2.4" fill="var(--ink)" stroke="none" />
        </>
      );
    case "pawn":
      return (
        <>
          <circle cx="37" cy="31" r="13" fill={paper} />
          <circle cx="83" cy="31" r="13" fill={paper} />
          <circle cx="37" cy="31" r="7" fill={tint} stroke="none" />
          <circle cx="83" cy="31" r="7" fill={tint} stroke="none" />
          <circle cx="60" cy="51" r="22" fill={paper} />
          <path d="M54 31 Q60 27 66 31 L64 27 L56 27 Z" fill={tint} />
          <circle cx="60" cy="22" r="5.5" fill={tint} />
          <circle cx="60" cy="56" r="2.6" fill="var(--ink)" stroke="none" />
        </>
      );
  }
}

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
  const moving = !still && !reduce;
  const [ey, my] = FACE[piece];
  const happy = mood === "happy";
  const worried = mood === "worried";
  const talking = mood === "talk";
  const fill = TINTS[tint];
  const lookX = talking ? 1.6 : worried ? -1 : 1;
  const lookY = worried ? -1.5 : 1;
  const brow = (x: number, i: number) => {
    if (worried)
      return i === 0 ? `M${x - 5} ${ey - 10} L${x + 5} ${ey - 14}` : `M${x - 5} ${ey - 14} L${x + 5} ${ey - 10}`;
    const lift = happy ? 14 : talking ? 13 : 11;
    return `M${x - 5} ${ey - lift + 1} Q${x} ${ey - lift - 2} ${x + 5} ${ey - lift + 1}`;
  };
  const arm = happy
    ? { d: "M79 76 Q95 72 98 60", x: 98, y: 56, extra: "M98 50 L98 45" }
    : worried
      ? { d: "M79 76 Q99 68 93 50", x: 92, y: 47, extra: "" }
      : talking
        ? { d: "M79 77 Q95 78 103 71", x: 106, y: 69, extra: "M110 67 l5 -3" }
        : { d: "M79 76 Q89 84 89 93", x: 89, y: 97, extra: "" };
  const whiskers = piece === "king" || piece === "queen" || piece === "pawn";
  const cheeks = piece === "rook" || piece === "bishop";
  const [tail, tuft] = TAILS[piece];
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
      // Night prints it in Day's ink on a shaded paper plate: drawn in Night's tokens it read as a negative.
      className={`block shrink-0 ${night ? "print-day bg-[var(--board-light)] brightness-[0.86] p-[4%]" : "overflow-visible"}`}
    >
      <g stroke="var(--ink)" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round">
        {moving ? (
          <animateTransform
            attributeName="transform"
            type="translate"
            values="0 0;0 -1.5;0 0"
            dur="3.4s"
            repeatCount="indefinite"
          />
        ) : null}
        <path d="M26 104 Q26 96 36 96 L84 96 Q94 96 94 104 Q94 111 86 111 L34 111 Q26 111 26 104 Z" fill={fill} />
        <path d="M34 99 C30 83 36 71 44 66 L76 66 C84 71 90 83 86 99 Z" fill={fill} />
        <path d="M44 84 Q60 90 76 84" fill="none" stroke="var(--rule)" strokeWidth="1.4" />
        {tail ? <path d={tail} fill="none" strokeWidth="2.6" /> : null}
        {tuft ? <path d={tuft} fill={fill} /> : null}
        <Head piece={piece} tint={fill} />
        {whiskers ? (
          <path
            d={`M46 ${my - 4} L33 ${my - 7} M46 ${my - 1} L33 ${my} M74 ${my - 4} L87 ${my - 7} M74 ${my - 1} L87 ${my}`}
            fill="none"
            strokeWidth="1.3"
          />
        ) : null}
        {cheeks ? (
          <path
            d={`M39 ${ey + 9} l3 -2 M42.5 ${ey + 10} l3 -2 M46 ${ey + 11} l3 -2 M71 ${ey + 11} l3 -2 M74.5 ${ey + 10} l3 -2 M78 ${ey + 9} l3 -2`}
            fill="none"
            stroke="var(--rule)"
            strokeWidth="1.4"
          />
        ) : null}

        {happy ? (
          <path
            d={EYES_X.map((x) => `M${x - 6} ${ey + 2} Q${x} ${ey - 7} ${x + 6} ${ey + 2}`).join(" ")}
            fill="none"
            strokeWidth="2.6"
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
              {EYES_X.map((x) => (
                <g key={x}>
                  <ellipse cx={x} cy={ey} rx="6" ry="7" fill={EYE} strokeWidth="2" />
                  <circle cx={x + lookX} cy={ey + lookY} r={worried ? 2.4 : 3.2} fill={PUPIL} stroke="none" />
                  <circle cx={x + lookX + 1.2} cy={ey + lookY - 1.3} r="1.1" fill={EYE} stroke="none" />
                </g>
              ))}
            </g>
            {moving ? (
              <path
                d={EYES_X.map((x) => `M${x - 6} ${ey} Q${x} ${ey + 3} ${x + 6} ${ey}`).join(" ")}
                fill="none"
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
        <path d={EYES_X.map(brow).join(" ")} fill="none" strokeWidth="2.4" />

        {talking ? (
          <ellipse cx="60" cy={my + 1} rx="5" ry="4.5" fill="var(--ink)" stroke="none">
            {moving ? (
              <animate attributeName="ry" values="4.5;1.6" dur="0.36s" calcMode="discrete" repeatCount="indefinite" />
            ) : null}
          </ellipse>
        ) : null}
        {mood === "idle" ? <path d={`M53 ${my} Q60 ${my + 6} 67 ${my}`} fill="none" /> : null}
        {happy ? (
          <>
            <path d={`M51 ${my - 1} Q60 ${my + 13} 69 ${my - 1} Z`} fill="var(--ink)" />
            <ellipse cx="60" cy={my + 6} rx="4" ry="2.2" fill={fill} stroke="none" />
            <path d="M99 20 v9 M94.5 24.5 h9 M104 34 v5 M101.5 36.5 h5" fill="none" strokeWidth="1.6" />
          </>
        ) : null}
        {worried ? (
          <>
            <path d={`M52 ${my - 2} h16 v6 h-16 Z`} fill={EYE} strokeWidth="2" />
            <path d={`M57 ${my - 2} v6 M63 ${my - 2} v6 M52 ${my + 1} h16`} fill="none" strokeWidth="1.4" />
            <path d="M95 28 Q99 36 95 39 Q91 36 95 28 Z" fill={EYE} strokeWidth="1.6" />
          </>
        ) : null}

        {accessory === "glasses" ? (
          <path
            d={`M41 ${ey} a9 9 0 1 0 18 0 a9 9 0 1 0 -18 0 M61 ${ey} a9 9 0 1 0 18 0 a9 9 0 1 0 -18 0 M59 ${ey} Q60 ${ey - 2} 61 ${ey} M41 ${ey - 1} L35 ${ey - 3} M79 ${ey - 1} L85 ${ey - 3}`}
            fill="none"
            strokeWidth="2.2"
          />
        ) : null}
        {accessory === "monocle" ? (
          <path
            d={`M61 ${ey} a9 9 0 1 0 18 0 a9 9 0 1 0 -18 0 M79 ${ey + 2} Q87 ${ey + 16} 81 ${ey + 27}`}
            fill="none"
            strokeWidth="1.8"
          />
        ) : null}
        {accessory === "headphones" ? (
          <>
            <path d={`M30 ${ey + 4} C30 ${ey - 36} 90 ${ey - 36} 90 ${ey + 4}`} fill="none" strokeWidth="3.2" />
            <rect x="25" y={ey - 4} width="9" height="15" rx="3" fill="var(--ink)" />
            <rect x="86" y={ey - 4} width="9" height="15" rx="3" fill="var(--ink)" />
          </>
        ) : null}
        {accessory === "scarf" ? (
          <>
            <path d="M42 66 Q60 75 78 66 L79 73 Q60 82 41 73 Z" fill="var(--ink)" />
            <path d="M68 74 L73 90 L64 88 Z" fill="var(--ink)" />
            <path
              d="M48 70 l2 5 M56 72 l1 5 M64 72 l-1 5 M72 70 l-2 5"
              fill="none"
              stroke="var(--paper)"
              strokeWidth="1.4"
            />
          </>
        ) : null}
        {accessory === "bowtie" ? (
          <>
            <path d="M60 72 L49 65 L49 79 Z M60 72 L71 65 L71 79 Z" fill="var(--ink)" />
            <circle cx="60" cy="72" r="3" fill="var(--paper)" />
          </>
        ) : null}

        <path d="M41 76 Q31 84 31 93" fill="none" strokeWidth="3" />
        <path d={arm.d} fill="none" strokeWidth="3" />
        <circle cx="31" cy="97" r="5" fill={fill} />
        <circle cx={arm.x} cy={arm.y} r="5" fill={fill} />
        {arm.extra ? <path d={arm.extra} fill="none" strokeWidth="3" /> : null}
      </g>
    </svg>
  );
}
