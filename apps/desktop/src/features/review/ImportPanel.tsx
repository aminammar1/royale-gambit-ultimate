import { useState } from "react";
import { useNavigate } from "react-router";
import { load } from "../../chess/game";
import { Button } from "../../ui/Button";
import { Kicker } from "../../ui/Kicker";
import { useMyGames, type MyGame } from "../profile/myGames";
import { useAccuracies } from "./useAccuracies";

type Tab = "pgn" | "fen" | "mine";
const TABS: [Tab, string][] = [
  ["pgn", "PGN"],
  ["fen", "FEN"],
  ["mine", "Your games"],
];

const field =
  "numeric mt-2 w-full resize-y rounded-[var(--radius)] border border-ink-2 bg-paper px-3 py-2 text-[length:var(--text-sm)] text-ink placeholder:text-ink-2";

/** A PGN of the moves played from a position (a FEN), as chess.js reads it. */
const fromPosition = (fen: string, moves: string) => `[SetUp "1"]\n[FEN "${fen.trim()}"]\n\n${moves.trim()}`;

/**
 * The panel beside the board before a game is open: a PGN, a position and the moves played from
 * it, or one of the player's own games. `onOpen` answers why a game could not be opened.
 */
export function ImportPanel({ onOpen }: { onOpen: (pgn: string, gameId?: string) => string | undefined }) {
  const [tab, setTab] = useState<Tab>("pgn");
  const [pgn, setPgn] = useState("");
  const [fen, setFen] = useState("");
  const [moves, setMoves] = useState("");
  const [problem, setProblem] = useState<string>();
  const navigate = useNavigate();

  const open = (text: string) => setProblem(onOpen(text));
  const openPosition = () => {
    const start = load(fen);
    if (!start.ok) return setProblem(start.error);
    // A position alone has no moves to grade: it opens on Analysis, to play them there.
    if (moves.trim() === "") return navigate("/analyze", { state: { pgn: fen.trim() } });
    open(fromPosition(fen, moves));
  };

  return (
    <section aria-label="Open a game">
      <h2 className="border-b border-ink pb-2 font-masthead text-[length:var(--text-2xl)] font-bold text-ink">
        Review a game
      </h2>
      <div role="tablist" aria-label="Open from" className="mt-4 flex">
        {TABS.map(([id, name]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => {
              setTab(id);
              setProblem(undefined);
            }}
            className={`label -ml-px flex-1 border px-3 py-2 text-[length:var(--text-sm)] first:ml-0 ${
              tab === id ? "relative border-ink bg-ink text-paper" : "border-ink-2 text-ink hover:border-ink"
            }`}
          >
            {name}
          </button>
        ))}
      </div>

      <div role="tabpanel" className="mt-4">
        {tab === "pgn" ? (
          <>
            <label htmlFor="review-pgn" className="font-body text-[length:var(--text-md)] text-ink-2">
              A game from anywhere. Each move is graded as the engine reaches it.
            </label>
            <textarea
              id="review-pgn"
              value={pgn}
              onChange={(e) => setPgn(e.target.value)}
              rows={9}
              spellCheck={false}
              placeholder="1. e4 e5 2. Nf3 …"
              className={field}
            />
            <Button className="mt-2 w-full" variant="primary" onClick={() => open(pgn)} disabled={pgn.trim() === ""}>
              Review this game
            </Button>
          </>
        ) : tab === "fen" ? (
          <>
            <label htmlFor="review-fen" className="font-body text-[length:var(--text-md)] text-ink-2">
              The position the game started from.
            </label>
            <input
              id="review-fen"
              value={fen}
              onChange={(e) => setFen(e.target.value)}
              spellCheck={false}
              placeholder="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
              className={field}
            />
            <label htmlFor="review-moves" className="mt-4 block font-body text-[length:var(--text-md)] text-ink-2">
              The moves played from it. Without them, the position opens on Analysis to play them there.
            </label>
            <textarea
              id="review-moves"
              value={moves}
              onChange={(e) => setMoves(e.target.value)}
              rows={5}
              spellCheck={false}
              placeholder="Nf3 d5 g3 …"
              className={field}
            />
            <Button className="mt-2 w-full" variant="primary" onClick={openPosition} disabled={fen.trim() === ""}>
              {moves.trim() === "" ? "Open the position on Analysis" : "Review these moves"}
            </Button>
          </>
        ) : (
          <RecentGames onOpen={(g) => ("pgn" in g.open ? open(g.open.pgn) : navigate(`/review?game=${g.open.id}`))} />
        )}
        {problem ? (
          <p role="alert" className="mt-2 font-body text-[length:var(--text-sm)] text-ink">
            {problem}
          </p>
        ) : null}
      </div>
    </section>
  );
}

/** The player's own games, newest first, each with its accuracies once reviewed. */
function RecentGames({ onOpen }: { onOpen: (g: MyGame) => void }) {
  const mine = useMyGames();
  const recent = mine.list.slice(0, 12);
  const accuracies = useAccuracies(recent);
  if (recent.length === 0)
    return (
      <p className="font-body text-[length:var(--text-md)] text-ink-2 italic">
        {mine.loading ? "Looking for your games…" : "No games of yours yet. Play one, or import yours in the Library."}
      </p>
    );
  return (
    <>
      <Kicker>Your recent games</Kicker>
      <ul className="mt-2">
        {recent.map((g) => {
          const done = accuracies.get(g.key);
          return (
            <li key={g.key}>
              <button
                type="button"
                onClick={() => onOpen(g)}
                className="flex w-full items-center justify-between gap-3 border-b border-rule px-1 py-2.5 text-left hover:bg-paper-2"
              >
                <span className="min-w-0 font-body text-[length:var(--text-md)] text-ink">
                  <span className="block truncate">
                    {g.side === "w" ? "White" : "Black"} vs {g.opponent}
                  </span>
                  <span className="numeric block text-[length:var(--text-sm)] text-ink-2">
                    {g.result} · {g.moves} moves
                  </span>
                </span>
                <span className="label shrink-0 text-ink">
                  {done ? `${done.white?.toFixed(1) ?? "—"} · ${done.black?.toFixed(1) ?? "—"}` : "Review"}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}
