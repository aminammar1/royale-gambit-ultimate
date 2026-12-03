import { defaultPieces, type PieceRenderObject } from "react-chessboard";
import type { PieceSet } from "../../db/settings";

// The bundled sets, by file: src/assets/pieces/<set>/<colour><piece>.svg or .png (credits there).
const files = import.meta.glob<string>("../../assets/pieces/*/*.{svg,png}", { eager: true, import: "default" });
const fileOf = (set: string, name: string) =>
  files[`../../assets/pieces/${set}/${name}.svg`] ?? files[`../../assets/pieces/${set}/${name}.png`];

const NAMES = ["wK", "wQ", "wR", "wB", "wN", "wP", "bK", "bQ", "bR", "bB", "bN", "bP"] as const;

/**
 * react-chessboard's own pieces (cburnett, "Lichess") with the theme's outline: on Newspaper a paper
 * line around every piece, so a black piece reads on a black square.
 */
const cburnett: PieceRenderObject = Object.fromEntries(
  Object.entries(defaultPieces).map(([name, render]) => [
    name,
    (props?: Parameters<typeof render>[0]) =>
      render({ ...props, svgStyle: { ...props?.svgStyle, filter: "var(--board-piece-filter)" } }),
  ]),
);

function imageSet(set: Exclude<PieceSet, "cburnett">): PieceRenderObject {
  return Object.fromEntries(
    NAMES.map((name) => {
      const src = fileOf(set, name);
      // 3D renders stand a little taller than their square, rising over the one behind, as
      // 3D sets do on chess sites; flat sets fill their square.
      const style: React.CSSProperties = set.startsWith("staunton-")
        ? { width: "100%", height: "100%", transform: "scale(1.08)", transformOrigin: "50% 96%" }
        : { width: "100%", height: "100%" };
      // Classic, the default, takes the theme's outline as react-chessboard's set does.
      if (set === "classic") style.filter = "var(--board-piece-filter)";
      return [
        name,
        (props?: { svgStyle?: React.CSSProperties }) => (
          <img src={src} alt="" draggable={false} style={{ ...style, ...props?.svgStyle }} />
        ),
      ];
    }),
  );
}

const cache = new Map<PieceSet, PieceRenderObject>([["cburnett", cburnett]]);

/** The pieces of `set`, built once. */
export function piecesFor(set: PieceSet): PieceRenderObject {
  let pieces = cache.get(set);
  if (!pieces) {
    pieces = imageSet(set as Exclude<PieceSet, "cburnett">);
    cache.set(set, pieces);
  }
  return pieces;
}

/** A picture of one piece of `set`, for the Board & pieces list. */
export function pieceImage(set: Exclude<PieceSet, "cburnett">, name: (typeof NAMES)[number]): string | undefined {
  return fileOf(set, name);
}
