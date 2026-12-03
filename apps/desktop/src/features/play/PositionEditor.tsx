import { Eraser } from "@phosphor-icons/react";
import { useState } from "react";
import { START_FEN, placement } from "../../chess/game";
import { boardFen } from "../../chess/starts";
import { useSettings } from "../../db/settings";
import { Button } from "../../ui/Button";
import { ThemedBoard } from "../board/ThemedBoard";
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
type Brush = string | "erase";

/**
 * The board editor (Set up): pick a piece from the trays, or the eraser, then click squares. A
 * square holding the picked piece already is emptied. The rules (two kings, pawns off the edge
 * ranks, the side not to move out of check) are checked by chess.js when the game starts.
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
  const [brush, setBrush] = useState<Brush>("wQ");
  const fen = `${board} ${turn} - - 0 1`;
  const placed = placement(fen);

  const press = (square: string) => {
    const here = placed.find((p) => p.square === square);
    // A side has one king: placing it moves it (chess.js would hide a second one).
    const rest = placed.filter((p) => p.square !== square && !(brush[1] === "K" && p.piece === brush));
    const next = brush === "erase" || here?.piece === brush ? rest : [...rest, { square, piece: brush }];
    onChange(boardFen(next), turn);
  };

  const tray = (color: "w" | "b") => (
    <div role="toolbar" aria-label={color === "w" ? "White pieces" : "Black pieces"} className="flex gap-1 py-2">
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
            className={`size-11 border p-0.5 transition-colors duration-150 ${
              brush === piece ? "border-ink bg-paper-2" : "border-transparent hover:border-ink-2"
            }`}
          >
            {render ? render() : null}
          </button>
        );
      })}
      {color === "w" ? (
        <button
          type="button"
          aria-label="Eraser"
          aria-pressed={brush === "erase"}
          onClick={() => setBrush("erase")}
          className={`ml-auto flex size-11 items-center justify-center border text-ink transition-colors duration-150 ${
            brush === "erase" ? "border-ink bg-paper-2" : "border-transparent hover:border-ink-2"
          }`}
        >
          <Eraser aria-hidden size={20} weight="fill" />
        </button>
      ) : null}
    </div>
  );

  return (
    <div>
      {tray("b")}
      <div className="relative">
        <ThemedBoard
          fen={fen}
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
                className="cursor-pointer hover:outline hover:outline-2 hover:-outline-offset-2 hover:outline-[var(--board-arrow)]"
              />
            );
          })}
        </div>
      </div>
      {tray("w")}
      <div className="flex flex-wrap items-center gap-2 pb-1">
        <div role="radiogroup" aria-label="Side to move" className="flex">
          {(["w", "b"] as const).map((side, i) => (
            <button
              key={side}
              type="button"
              role="radio"
              aria-checked={turn === side}
              onClick={() => onChange(board, side)}
              className={`label border px-3 py-1.5 text-[length:var(--text-sm)] ${i > 0 ? "-ml-px" : ""} ${
                turn === side ? "relative border-ink bg-ink text-paper" : "border-ink-2 text-ink hover:border-ink"
              }`}
            >
              {side === "w" ? "White" : "Black"} to move
            </button>
          ))}
        </div>
        <span className="ml-auto flex gap-1">
          <Button variant="ghost" className="px-2 py-1" onClick={() => onChange(START_FEN.split(" ")[0], "w")}>
            Usual start
          </Button>
          <Button variant="ghost" className="px-2 py-1" onClick={() => onChange("8/8/8/8/8/8/8/8", turn)}>
            Clear
          </Button>
        </span>
      </div>
    </div>
  );
}
