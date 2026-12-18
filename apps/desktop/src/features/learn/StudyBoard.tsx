import { useState, type FormEvent, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { playBoardSound, soundFor } from "../../audio/boardSounds";
import {
  fenAt,
  inCheck,
  isPromotion,
  kingSquare,
  legalTargets,
  load,
  moveNumberLabel,
  newGame,
  numberedMoves,
  play,
  sideToMove,
  toPgn,
  type Game,
} from "../../chess/game";
import { useSettings } from "../../db/settings";
import { Button } from "../../ui/Button";
import { landingMs, ThemedBoard, type MoveGesture, type PromotionPiece } from "../board/ThemedBoard";

/** The board's column: as wide as its side allows, never taller than the window leaves room for. */
export const BOARD_COLUMN = "mx-auto flex w-full max-w-[max(16rem,calc(100vh-15rem))] flex-1 flex-col";

/** A saved board back as a game; a board that no longer reads comes back empty. */
export const gameOf = (pgn: string): Game => {
  const r = load(pgn);
  return r.ok ? r.game : newGame();
};

/** "after 3. Bc4", or "the start". */
export function positionLabel(game: Game, ply: number): string {
  if (ply === 0) return game.plies.length ? "the start" : "an empty board";
  return `after ${moveNumberLabel(fenAt(game, ply - 1))} ${game.plies[ply - 1].san}`;
}

/**
 * The board of one's own beside a video or a book: moves played on it, back and forward,
 * Paste FEN, Flip, and the position taken to the Analysis page with its moves. The game is the caller's, so it can be saved and brought back.
 */
export function StudyBoard({
  title,
  game,
  cursor,
  onShow,
  onMoved,
  analysisInHeader = false,
  shownAt = 0,
}: {
  title: ReactNode;
  /** Analysis as a link beside Paste FEN and Flip, for a column with buttons of its own below. */
  analysisInHeader?: boolean;
  /** Changes when the caller brings back a saved board: its pieces are set down, not glided there. */
  shownAt?: number;
  game: Game;
  cursor: number;
  onShow: (game: Game, cursor: number) => void;
  onMoved?: () => void;
}) {
  const navigate = useNavigate();
  const [flipped, setFlipped] = useState(false);
  const [fenOpen, setFenOpen] = useState(false);
  const [fenText, setFenText] = useState("");
  const [fenError, setFenError] = useState<string>();
  const [pasted, setPasted] = useState(0);
  const fen = fenAt(game, cursor);
  // A pick or a promotion belongs to the position it was made in; a new position drops it.
  const [picked, setPicked] = useState<{ fen: string; square?: string; promotion?: { from: string; to: string } }>();
  const selected = picked?.fen === fen ? picked.square : undefined;
  const promotion = picked?.fen === fen ? picked.promotion : undefined;

  const last = cursor > 0 ? game.plies[cursor - 1] : undefined;
  const check = inCheck(fen) ? kingSquare(fen, sideToMove(fen)) : undefined;
  const targets = selected ? legalTargets(fen, selected) : [];
  const tryMove = (from: string, to: string, piece?: PromotionPiece, gesture: MoveGesture = "click"): boolean => {
    if (!piece && isPromotion(fen, from, to)) {
      setPicked({ fen, promotion: { from, to } });
      return false;
    }
    setPicked(undefined);
    const next = play(game, cursor, from, to, piece);
    if (!next) return false;
    onShow(next, cursor + 1);
    if (useSettings.getState().sounds)
      void playBoardSound(soundFor(next.plies[cursor].san), gesture === "drop" ? 0 : landingMs());
    onMoved?.();
    return true;
  };
  const pasteFen = (e: FormEvent) => {
    e.preventDefault();
    const r = load(fenText);
    if (!r.ok) return setFenError(r.error);
    if (r.game.variant === "chess960") return setFenError("Chess960 positions open in Analysis, not here.");
    setFenError(undefined);
    setFenOpen(false);
    setPasted((n) => n + 1);
    setFenText("");
    onShow(r.game, r.game.plies.length);
  };
  const toAnalysis = () => navigate("/analyze", { state: { pgn: toPgn(game), ply: cursor } });
  const moves = numberedMoves(
    game.startFen,
    game.plies.map((p) => p.san),
  );

  return (
    <>
      <div className="flex items-baseline justify-between gap-3 pb-2">
        <span className="label text-ink-2">{title}</span>
        <span className="flex gap-4">
          {analysisInHeader ? (
            <button type="button" className="label border-b border-ink text-ink" onClick={toAnalysis}>
              Analysis
            </button>
          ) : null}
          <button
            type="button"
            className="label border-b border-ink text-ink"
            aria-expanded={fenOpen}
            onClick={() => setFenOpen((o) => !o)}
          >
            Paste FEN
          </button>
          <button type="button" className="label border-b border-ink text-ink" onClick={() => setFlipped((f) => !f)}>
            Flip
          </button>
        </span>
      </div>
      {fenOpen ? (
        <form onSubmit={pasteFen} className="mb-2 flex flex-wrap gap-2">
          <input
            autoFocus
            aria-label="A FEN or a PGN"
            value={fenText}
            onChange={(e) => setFenText(e.target.value)}
            className="h-9 min-w-0 flex-1 rounded-[var(--radius)] border border-ink-2 bg-paper px-2 font-mono text-[length:var(--text-sm)] text-ink"
          />
          <Button type="submit">Set</Button>
          {fenError ? (
            <p className="w-full font-body text-accent">
              <span aria-hidden>✗ </span>
              {fenError}
            </p>
          ) : null}
        </form>
      ) : null}
      <ThemedBoard
        key={`${shownAt}:${pasted}`}
        fen={fen}
        orientation={flipped ? "black" : "white"}
        onMove={(from, to, gesture) => tryMove(from, to, undefined, gesture)}
        lastMove={last ? { from: last.from, to: last.to } : undefined}
        check={check}
        selected={selected}
        targets={targets}
        onPick={(square) => setPicked(square ? { fen, square } : undefined)}
        promotion={promotion ? { square: promotion.to, color: sideToMove(fen) } : undefined}
        onPromote={(p) => (p && promotion ? tryMove(promotion.from, promotion.to, p) : setPicked(undefined))}
        label={`Your board, ${sideToMove(fen) === "w" ? "White" : "Black"} to move`}
      />
      <div className="mt-2.5 flex items-center gap-2">
        <button
          type="button"
          aria-label="Previous move"
          disabled={cursor === 0}
          onClick={() => onShow(game, cursor - 1)}
          className="inline-flex size-10 items-center justify-center rounded-[var(--radius)] border border-ink-2 text-ink disabled:opacity-50"
        >
          ‹
        </button>
        <button
          type="button"
          aria-label="Next move"
          disabled={cursor >= game.plies.length}
          onClick={() => onShow(game, cursor + 1)}
          className="inline-flex size-10 items-center justify-center rounded-[var(--radius)] border border-ink-2 text-ink disabled:opacity-50"
        >
          ›
        </button>
        <p className="min-w-0 flex-1 truncate pl-1.5 font-mono text-[length:var(--text-sm)]">
          {moves.map((m, i) => (
            <span key={i} className={i === cursor - 1 ? "font-medium underline underline-offset-4" : undefined}>
              {m.number ? `${m.number} ` : ""}
              {m.san}{" "}
            </span>
          ))}
        </p>
      </div>
      {analysisInHeader ? null : (
        <Button className="mt-2.5" onClick={toAnalysis}>
          Open this position in Analysis
        </Button>
      )}
    </>
  );
}
