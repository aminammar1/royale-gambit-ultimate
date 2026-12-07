import { colourValue, useSettings, type ArrowStyle } from "../../db/settings";
import { centre } from "./ArrowLayer";
import { elbowOf, type Drawing } from "./drawings";

// Each style: the line's and the head's width, a paper casing round it or none, a dash or none.
const STYLE: Record<ArrowStyle, { width: number; head: number; casing: number; dash?: string }> = {
  // A paper casing round the ink, as arrows are printed on a book's diagrams: it reads on every square.
  printed: { width: 0.16, head: 0.42, casing: 0.1 },
  broad: { width: 0.24, head: 0.5, casing: 0 },
  thin: { width: 0.08, head: 0.3, casing: 0.06 },
  dashed: { width: 0.12, head: 0.38, casing: 0, dash: "0.2 0.12" },
};
const CASING = "var(--board-light)";

function Arrow({ d, flipped, colour, style }: { d: Drawing; flipped: boolean; colour: string; style: ArrowStyle }) {
  const { width, head, casing, dash } = STYLE[style];
  const elbow = elbowOf(d.from, d.to);
  const from = centre(d.from, flipped);
  const to = centre(d.to, flipped);
  const turn = elbow ? centre(elbow, flipped) : undefined;
  // The last leg sets the head's direction; the first leg starts off the piece's centre.
  const last = turn ?? from;
  const lx = to.x - last.x;
  const ly = to.y - last.y;
  const ll = Math.hypot(lx, ly);
  const first = turn ?? to;
  const fx = first.x - from.x;
  const fy = first.y - from.y;
  const fl = Math.hypot(fx, fy);
  if (ll === 0 || fl === 0) return null;
  const ux = lx / ll;
  const uy = ly / ll;
  const ex = to.x - ux * 0.12;
  const ey = to.y - uy * 0.12;
  const bx = ex - ux * head;
  const by = ey - uy * head;
  const px = -uy * head * 0.6;
  const py = ux * head * 0.6;
  const start = `${from.x + (fx / fl) * 0.25},${from.y + (fy / fl) * 0.25}`;
  const shaft = turn ? `${start} ${turn.x},${turn.y} ${bx},${by}` : `${start} ${bx},${by}`;
  const tip = `${ex},${ey} ${bx + px},${by + py} ${bx - px},${by - py}`;
  return (
    <g>
      {casing ? (
        <>
          <polyline
            points={shaft}
            style={{ fill: "none", stroke: CASING, strokeWidth: width + casing, strokeLinejoin: "miter" }}
          />
          <polygon
            points={tip}
            style={{ fill: CASING, stroke: CASING, strokeWidth: casing * 0.8, strokeLinejoin: "miter" }}
          />
        </>
      ) : null}
      <polyline
        points={shaft}
        style={{ fill: "none", stroke: colour, strokeWidth: width, strokeLinejoin: "miter", strokeDasharray: dash }}
      />
      <polygon points={tip} style={{ fill: colour }} />
    </g>
  );
}

/**
 * The player's own arrows (right button), over the pieces, in the colour and style chosen in
 * Board & pieces; a knight's arrow bent like its move. `pending` is the one being drawn, lighter until let go. Marked squares
 * are filled by the board itself.
 */
export function DrawingLayer({
  drawings,
  pending,
  flipped,
}: {
  drawings: readonly Drawing[];
  pending?: Drawing;
  flipped: boolean;
}) {
  const colour = colourValue(useSettings((s) => s.arrowColour));
  const style = useSettings((s) => s.arrowStyle);
  if (drawings.length === 0 && !pending) return null;
  const shape = (d: Drawing) => <Arrow d={d} flipped={flipped} colour={colour} style={style} />;
  return (
    <svg
      aria-hidden
      viewBox="0 0 8 8"
      data-drawings
      className="pointer-events-none absolute inset-0 z-[21] size-full"
      style={{ overflow: "visible", transform: "translateZ(0)", isolation: "isolate" }}
    >
      {drawings.map((d) => (
        <g key={`${d.from}${d.to}`} opacity={0.82}>
          {shape(d)}
        </g>
      ))}
      {pending ? <g opacity={0.5}>{shape(pending)}</g> : null}
    </svg>
  );
}
