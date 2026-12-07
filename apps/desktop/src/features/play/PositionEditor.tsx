import { Eraser, Hand } from "@phosphor-icons/react";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { START_FEN, placement } from "../../chess/game";
import { boardFen } from "../../chess/starts";
import { useSettings } from "../../db/settings";
import { ThemedBoard } from "../board/ThemedBoard";
import { squareAt } from "../board/geometry";
import { piecesFor } from "../board/pieces";
import type { Side } from "./clock";

const FILES = "abcdefgh";
const ROLES = ["K", "Q", "R", "B", "N", "P"] as const;
const NAME: Record<(typeof ROLES)[number], string> = {
  K: "king",
  Q: "queen",
  R: "rook",
  B: "bishop",
  N: "knight",
  P: "pawn",
};
/** The hand moves and takes pieces off; a piece from a tray is put down; the eraser empties. */
type Brush = "hand" | "erase" | string;
/** A piece being carried: from a square, or new from a tray. */
type Carry = {
  piece: string;
  from?: string;
  x: number;
  y: number;
  startX: number;
  startY: number;
  moved: boolean;
  cell: number;
};

/**
 * The board editor (Set up), as on chess sites. The hand (the default): a click takes a piece
 * off, a drag moves it, and a drag off the board takes it off. A piece picked from a tray is put
 * down by a click, or dragged onto the board; on a square already holding a piece it replaces it,
 * and on its own kind it empties the square. The rules (two kings, pawns off the edge ranks, the
 * side not to move out of check) are checked by chess.js when the game starts.
 */
export function PositionEditor({
  board,
  turn,
  onChange,
}: {
  board: string;
  turn: Side;
  onChange: (board: string, turn: Side) => void;
}) {
  const set = useSettings((s) => s.pieces);
  const pieces = piecesFor(set);
  const [brush, setBrush] = useState<Brush>("hand");
  const fen = `${board} ${turn} - - 0 1`;
  const placed = placement(fen);
  const boardRef = useRef<HTMLDivElement>(null);
  const [carry, setCarry] = useState<Carry>();
  const carrying = useRef<Carry | undefined>(undefined);
  // The click that ends a drag is not a click on the square.
  const dropped = useRef(false);
  const carryTo = (c: Carry | undefined) => {
    carrying.current = c;
    setCarry(c);
  };

  /** `piece` put on `square`, or nothing put down. Any pieces, kings too: a game needs one king a side. */
  const put = (rest: typeof placed, square: string | undefined, piece: string) => {
    const next = square ? [...rest.filter((p) => p.square !== square), { square, piece }] : rest;
    onChange(boardFen(next), turn);
  };

  const press = (square: string) => {
    if (dropped.current) {
      dropped.current = false;
      return;
    }
    const here = placed.find((p) => p.square === square);
    const rest = placed.filter((p) => p.square !== square);
    if (brush === "hand" || brush === "erase" || here?.piece === brush) {
      if (here) onChange(boardFen(rest), turn);
      return;
    }
    put(placed, square, brush);
  };

  const pick = (event: ReactPointerEvent, piece: string, from?: string) => {
    if (event.button !== 0) return;
    dropped.current = false;
    const at = { x: event.clientX, y: event.clientY };
    const cell = (boardRef.current?.getBoundingClientRect().width ?? 0) / 8;
    carryTo({ piece, from, ...at, startX: at.x, startY: at.y, moved: false, cell });
  };
  const isCarrying = carry !== undefined;
  useEffect(() => {
    if (!isCarrying) return;
    const move = (event: PointerEvent) => {
      const c = carrying.current;
      if (!c) return;
      const moved = c.moved || Math.hypot(event.clientX - c.startX, event.clientY - c.startY) > 4;
      carryTo({ ...c, x: event.clientX, y: event.clientY, moved });
    };
    const up = (event: PointerEvent) => {
      const c = carrying.current;
      carryTo(undefined);
      if (!c?.moved) return; // a click: the square's or the tray's own
      dropped.current = true;
      // A drop on a tray clicks no square: forget it once the click would have come.
      window.setTimeout(() => (dropped.current = false), 0);
      const rect = boardRef.current?.getBoundingClientRect();
      const square = rect
        ? squareAt(event.clientX - rect.left, event.clientY - rect.top, rect.width, "white")
        : undefined;
      if (c.from && square === c.from) return;
      put(
        placed.filter((p) => p.square !== c.from),
        square,
        c.piece,
      );
    };
    const cancel = () => carryTo(undefined);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
    };
    // The board cannot change while a piece is carried; `put` and `placed` are read as it began.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isCarrying]);

  // A piece carried off its square leaves it while it is in the hand.
  const shown =
    carry?.moved && carry.from ? `${boardFen(placed.filter((p) => p.square !== carry.from))} ${turn} - - 0 1` : fen;

  const tool = (name: "hand" | "erase") => (
    <button
      type="button"
      aria-label={name === "hand" ? "Move pieces" : "Eraser"}
      title={name === "hand" ? "Click a piece to take it off, drag it to move it" : "Click a square to empty it"}
      aria-pressed={brush === name}
      onClick={() => setBrush(name)}
      className={`flex aspect-square items-center justify-center border text-ink transition-colors duration-150 ${
        brush === name ? "border-ink bg-paper-2" : "border-transparent hover:border-ink-2"
      }`}
    >
      {name === "hand" ? (
        <Hand aria-hidden className="size-[45%]" weight="fill" />
      ) : (
        <Eraser aria-hidden className="size-[45%]" weight="fill" />
      )}
    </button>
  );

  // Eight cells, as wide as the board's files: the trays grow and shrink with it.
  const tray = (color: "w" | "b") => (
    <div
      role="toolbar"
      aria-label={color === "w" ? "White pieces" : "Black pieces"}
      className="grid touch-none grid-cols-8 py-1"
    >
      {tool("hand")}
      {ROLES.map((r) => {
        const piece = `${color}${r}`;
        const render = pieces[piece];
        return (
          <button
            key={piece}
            type="button"
            aria-label={`${color === "w" ? "White" : "Black"} ${NAME[r]}`}
            aria-pressed={brush === piece}
            onClick={() => setBrush(piece)}
            onPointerDown={(e) => pick(e, piece)}
            className={`aspect-square cursor-grab border p-[8%] transition-colors duration-150 ${
              brush === piece ? "border-ink bg-paper-2" : "border-transparent hover:border-ink-2"
            }`}
          >
            {render ? render() : null}
          </button>
        );
      })}
      {tool("erase")}
    </div>
  );

  return (
    <div>
      {tray("b")}
      <div className="relative" ref={boardRef}>
        <ThemedBoard
          fen={shown}
          orientation="white"
          onMove={() => false}
          interactive={false}
          label="Board being set up"
        />
        <div className="absolute inset-0 grid grid-cols-8 grid-rows-8" role="grid" aria-label="Squares">
          {Array.from({ length: 64 }, (_, i) => {
            const square = `${FILES[i % 8]}${8 - Math.floor(i / 8)}`;
            return (
              <button
                key={square}
                type="button"
                aria-label={square}
                onClick={() => press(square)}
                onPointerDown={(e) => {
                  const here = placed.find((p) => p.square === square);
                  if (here) pick(e, here.piece, square);
                }}
                className={`touch-none hover:outline hover:outline-2 hover:-outline-offset-2 hover:outline-[var(--board-arrow)] ${
                  carry?.moved
                    ? "cursor-grabbing"
                    : placed.some((p) => p.square === square)
                      ? "cursor-grab"
                      : "cursor-pointer"
                }`}
              />
            );
          })}
        </div>
      </div>
      {tray("w")}
      {carry?.moved && carry.cell > 0 ? (
        <div
          aria-hidden
          className="pointer-events-none fixed z-50"
          style={{
            left: carry.x - carry.cell / 2,
            top: carry.y - carry.cell / 2,
            width: carry.cell,
            height: carry.cell,
          }}
        >
          {pieces[carry.piece]?.()}
        </div>
      ) : null}
      <div className="flex items-center gap-x-2 pb-1">
        <span id="to-move" className="label text-[length:var(--text-xs)] text-ink-2">
          To move
        </span>
        <div role="radiogroup" aria-labelledby="to-move" className="flex">
          {(["w", "b"] as const).map((side, i) => (
            <button
              key={side}
              type="button"
              role="radio"
              aria-checked={turn === side}
              onClick={() => onChange(board, side)}
              className={`label border px-2.5 py-1 text-[length:var(--text-xs)] ${i > 0 ? "-ml-px" : ""} ${
                turn === side ? "relative border-ink bg-ink text-paper" : "border-ink-2 text-ink hover:border-ink"
              }`}
            >
              {side === "w" ? "White" : "Black"}
            </button>
          ))}
        </div>
        <span className="ml-auto flex">
          {(
            [
              ["Usual start", () => onChange(START_FEN.split(" ")[0], "w")],
              ["Clear", () => onChange("8/8/8/8/8/8/8/8", turn)],
            ] as const
          ).map(([name, act]) => (
            <button
              key={name}
              type="button"
              onClick={act}
              className="label px-1.5 py-1 text-[length:var(--text-xs)] whitespace-nowrap text-ink underline-offset-4 hover:underline"
            >
              {name}
            </button>
          ))}
        </span>
      </div>
    </div>
  );
}
