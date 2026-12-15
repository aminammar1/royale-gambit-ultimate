import { ChartLine, Crown, Flag, Handshake, Hash, Scales, Sword, HourglassLow, X } from "@phosphor-icons/react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";
import { Button } from "../../ui/Button";
import type { Side } from "./clock";
import type { Ending, Seat } from "./localGame";
import { signed } from "./elo";

// Panels fade and lift 4px, like a page settling (DESIGN.md Motion); a breath after the last move lands.
const settle = (reduce: boolean | null, delay = 0) => ({
  initial: reduce ? { opacity: 1 } : { opacity: 0, y: 4 },
  animate: { opacity: 1, y: 0 },
  exit: reduce ? { opacity: 0 } : { opacity: 0, y: -4 },
  transition: { duration: 0.2, ease: [0.2, 0, 0, 1] as const, delay: reduce ? 0 : delay },
});

const SIDE: Record<Side, string> = { w: "White", b: "Black" };
const BY: Record<Ending["reason"], string> = {
  checkmate: "by checkmate",
  stalemate: "by stalemate",
  threefold: "by threefold repetition",
  "fifty-moves": "by the fifty-move rule",
  insufficient: "neither side can mate",
  timeout: "on time",
  resignation: "by resignation",
  agreement: "by agreement",
};

export const winnerOf = (e: Ending): Side | undefined =>
  e.result === "1-0" ? "w" : e.result === "0-1" ? "b" : undefined;

/** The ending's mark: a crown for a win at the board, a flag, a clock, a handshake, the scales;
 *  on the mated king, #. */
function EndingMark({ ending, mated = false, size }: { ending: Ending; mated?: boolean; size: number | string }) {
  const props = { "aria-hidden": true, size, weight: "fill" } as const;
  if (mated) return <Hash {...props} />;
  if (ending.reason === "timeout") return <HourglassLow {...props} />;
  if (ending.reason === "resignation") return <Flag {...props} />;
  if (ending.reason === "agreement") return <Handshake {...props} />;
  return winnerOf(ending) ? <Crown {...props} /> : <Scales {...props} />;
}

/** The card that opens a game, over the board: who plays whom, at what time. */
export function MatchCard({ show, seats, line }: { show: boolean; seats: Record<Side, Seat>; line: string }) {
  const reduce = useReducedMotion();
  const who = (side: Side) => (
    <p className="flex items-baseline justify-center gap-2">
      <span className="font-masthead text-[length:var(--text-2xl)] font-bold text-ink">{seats[side].name}</span>
      {seats[side].rating !== undefined ? (
        <span className="numeric text-[length:var(--text-md)] text-ink-2">{seats[side].rating}</span>
      ) : null}
    </p>
  );
  return (
    <AnimatePresence>
      {show ? (
        <motion.div
          key="match"
          role="status"
          aria-label="The game begins"
          {...settle(reduce)}
          className="pointer-events-none absolute inset-0 z-[35] flex items-center justify-center"
        >
          <div className="w-[min(22rem,82%)] border border-ink bg-paper px-6 py-5 text-center">
            <Sword aria-hidden className="mx-auto text-ink" size={28} weight="fill" />
            <p className="label mt-2 text-ink-2">The game begins</p>
            <div className="mt-3 border-t border-rule pt-3">
              {who("w")}
              <p className="label my-1 text-ink-2">White · vs. · Black</p>
              {who("b")}
            </div>
            <p className="label mt-3 border-t border-rule pt-3 text-ink-2">{line}</p>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

/** The card that closes a game, over the board: the result, how, and how the ratings moved. */
export function ResultCard({
  ending,
  seats,
  ratingChange,
  save,
  onRematch,
  onNewGame,
  onAnalyze,
  onClose,
  newGameLabel = "New game",
  portrait,
  onReview,
}: {
  /** Against a bot the card leads with the review; between people, with the analysis. */
  onReview?: () => void;
  /** "Another champion" after a game against a bot, with his portrait over the result. */
  newGameLabel?: string;
  portrait?: ReactNode;
  ending: Ending;
  seats: Record<Side, Seat>;
  ratingChange?: Record<Side, number>;
  save?: ReactNode;
  onRematch: () => void;
  onNewGame: () => void;
  onAnalyze: () => void;
  onClose: () => void;
}) {
  const reduce = useReducedMotion();
  const winner = winnerOf(ending);
  const headline = winner ? `${seats[winner].name} wins` : "Drawn";
  const row = (side: Side) => {
    const seat = seats[side];
    const change = ratingChange?.[side];
    return (
      <li className="grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-baseline gap-2 border-b border-rule py-1.5">
        <span className="label text-ink-2">{SIDE[side]}</span>
        <span className="truncate font-body text-[length:var(--text-md)] text-ink">{seat.name}</span>
        <span className="numeric text-[length:var(--text-sm)] text-ink">
          {seat.rating !== undefined && change !== undefined
            ? `${seat.rating + change} (${signed(change)})`
            : (seat.rating ?? "")}
        </span>
      </li>
    );
  };
  return (
    <motion.div
      key="result"
      {...settle(reduce, 0.25)}
      className="absolute inset-0 z-[35] flex items-center justify-center bg-[color-mix(in_srgb,var(--paper)_35%,transparent)]"
    >
      <div
        role="dialog"
        aria-label="The game is over"
        className="relative w-[min(23rem,86%)] border border-ink bg-paper px-6 pt-6 pb-5 text-center"
      >
        <button
          type="button"
          aria-label="Look at the board"
          onClick={onClose}
          className="absolute top-2 right-2 p-1.5 text-ink-2 hover:text-ink"
        >
          <X aria-hidden size={18} weight="fill" />
        </button>
        <div className="flex items-end justify-center gap-2.5">
          {portrait}
          <span
            className={`flex items-center justify-center border border-ink bg-ink text-paper ${portrait ? "size-10" : "size-14"}`}
          >
            <EndingMark ending={ending} size={portrait ? 22 : 30} />
          </span>
        </div>
        <p className="numeric mt-3 text-[length:var(--text-md)] text-ink-2">{ending.result.replace("1/2", "½")}</p>
        <h2 className="font-masthead text-[length:var(--text-3xl)] leading-tight font-black text-ink">{headline}</h2>
        <p className="font-body text-[length:var(--text-md)] text-ink-2 italic">
          {ending.reason === "timeout" && !winner ? "time ran out, but no mate was left" : BY[ending.reason]}
        </p>
        <ul className="mt-4 border-t border-ink text-left">
          {row("w")}
          {row("b")}
        </ul>
        {save ? <p className="mt-2 font-body text-[length:var(--text-sm)] text-ink-2">{save}</p> : null}
        <Button
          variant="primary"
          className="mt-4 flex w-full items-center justify-center gap-2"
          onClick={onReview ?? onAnalyze}
        >
          <ChartLine aria-hidden size={16} weight="fill" /> {onReview ? "Review the game" : "Analyze the game"}
        </Button>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <Button onClick={onRematch}>Rematch</Button>
          <Button onClick={onNewGame}>{newGameLabel}</Button>
        </div>
      </div>
    </motion.div>
  );
}

/** Where a square stands on the board, in percent from its top-left corner. */
const spot = (square: string, bottom: Side) => {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]);
  return bottom === "w"
    ? { left: `${file * 12.5}%`, top: `${(8 - rank) * 12.5}%` }
    : { left: `${(7 - file) * 12.5}%`, top: `${(rank - 1) * 12.5}%` };
};

/** Marks on the kings once the game is over: a crown for the winner, the reason on the loser,
 *  ½ on both in a draw. Ink, never red: losing a game is not a mistake. */
export function KingBadges({
  ending,
  kings,
  bottom,
}: {
  ending: Ending | undefined;
  kings: Partial<Record<Side, string>>;
  bottom: Side;
}) {
  const reduce = useReducedMotion();
  if (!ending) return null;
  const winner = winnerOf(ending);
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-10">
      {(["w", "b"] as const).map((side) => {
        const square = kings[side];
        if (!square) return null;
        const won = winner === side;
        return (
          <motion.span
            key={side}
            data-badge={winner ? (won ? "winner" : "loser") : "draw"}
            {...settle(reduce, 0.15)}
            className="absolute flex size-[12.5%] items-start justify-end p-[1%]"
            style={spot(square, bottom)}
          >
            <span
              className={`flex size-[38%] items-center justify-center border border-ink ${
                won ? "bg-ink text-paper" : "bg-paper text-ink"
              }`}
            >
              {winner ? (
                won ? (
                  <Crown size="70%" weight="fill" />
                ) : (
                  <EndingMark ending={ending} mated={ending.reason === "checkmate"} size="64%" />
                )
              ) : (
                <span className="numeric text-[length:var(--text-sm)] leading-none font-medium">½</span>
              )}
            </span>
          </motion.span>
        );
      })}
    </div>
  );
}
