import { usePlayerName } from "../../app/player";
import { ChevronRight } from "lucide-react";
import { Link } from "react-router";
import { ChampionQuote } from "./ChampionQuote";
import { editionDate, greeting } from "../../app/editionDate";
import { championsOfTheDay } from "../../app/champions";
import { useEdition } from "../../app/edition";
import { Portrait } from "../../ui/Portrait";
import { Kicker } from "../../ui/Kicker";
import { DailyPuzzle, useDailyPuzzle } from "../puzzles/DailyPuzzle";
import { dayMonth, printedResult, useOpenGame } from "../profile/ProfilePage";
import { useAccuracies } from "../review/useAccuracies";
import { useMyGames } from "../profile/myGames";
import { useAccountSyncOnOpen } from "../profile/sync";
import { Masthead } from "../../ui/Masthead";

const HEADLINES: ReadonlyArray<{
  kicker: string;
  title: string;
  action: string;
  text: string;
  to: string;
}> = [
  {
    kicker: "Play · two at one board",
    title: "Play Local",
    action: "Start a game",
    text: "Clocks, auto-flip and a score sheet that keeps itself.",
    to: "/play",
  },
  {
    kicker: "Analysis",
    title: "Analyze a Position",
    action: "Open the board",
    text: "Engine best move, top three lines, eval bar.",
    to: "/analyze",
  },
  {
    kicker: "Training",
    title: "Puzzles",
    action: "Solve a puzzle",
    text: "One position a day, more on request.",
    to: "/puzzles",
  },
  {
    kicker: "Review",
    title: "Review a Game",
    action: "Review a game",
    text: "Accuracy, eval graph and the moments that mattered.",
    to: "/review",
  },
];

/** The front page: headlines, the chess column and recent games, in three ruled columns. */
export function HomePage() {
  const edition = useEdition();
  const now = new Date();
  const username = usePlayerName();
  const daily = useDailyPuzzle();
  const mine = useMyGames();
  useAccountSyncOnOpen(mine.list, mine.loading);
  const open = useOpenGame();
  const openReview = useOpenGame("/review");
  const accuracies = useAccuracies(mine.list.slice(0, 5));
  return (
    <>
      <Masthead
        kicker="Front page"
        title="Royale Gambit Ultimate"
        dateline={[
          `${edition} edition`,
          editionDate(now),
          daily.puzzle ? `Daily puzzle rated ${daily.puzzle.rating}` : "Daily puzzle",
          `${greeting(now)}, ${username ?? "Guest"}`,
        ]}
        actions={
          <ul aria-label="Today’s champions" className="flex gap-2">
            {championsOfTheDay(now, 3).map((champion) => (
              <li key={champion.no} title={`${champion.name}, world champion ${champion.since}`}>
                <Portrait champion={champion} className="size-24 max-[1279px]:size-16" />
              </li>
            ))}
          </ul>
        }
      />
      <ChampionQuote />
      <div className="grid grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)_minmax(0,0.95fr)] py-8 max-[1599px]:grid-cols-2">
        <section
          aria-labelledby="headlines"
          className="@container pr-8 max-[1599px]:col-span-2 max-[1599px]:border-b max-[1599px]:border-rule max-[1599px]:pr-0 max-[1599px]:pb-8"
        >
          <Kicker>
            <span id="headlines">Today’s headlines</span>
          </Kicker>
          {/* Tiles that open their page, sized by this column (a container query), not by the window:
              a 2 × 2 grid when the column is wide enough, one stack when it is not. Below 1600 px the
              headlines take the full width, the column and recent games share the row beneath. */}
          <ul className="mt-5 grid gap-3 @min-[30rem]:grid-cols-2">
            {HEADLINES.map((h) => (
              <li key={h.title} className="flex">
                <Link
                  to={h.to}
                  className="group flex w-full flex-col rounded-[var(--radius)] border border-ink-2 px-5 py-4 transition-colors duration-150 hover:border-ink hover:bg-paper-2 active:bg-paper-2"
                >
                  <p className="label text-ink-2">{h.kicker}</p>
                  <h2 className="mt-1 font-masthead text-[1.625rem] leading-[1.1] font-bold @min-[30rem]:text-[1.75rem]">
                    {h.title}
                  </h2>
                  <p className="mt-2 mb-4 font-label text-[length:var(--text-sm)] text-ink-2">{h.text}</p>
                  <span className="label mt-auto inline-flex items-center gap-2 self-start rounded-[var(--radius)] border border-ink px-3 py-1.5 text-[length:var(--text-xs)] text-ink transition-colors duration-150 group-hover:bg-ink group-hover:text-paper">
                    {h.action}
                    <ChevronRight aria-hidden size={13} strokeWidth={1.75} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section
          aria-labelledby="column"
          className="border-l border-rule px-8 max-[1599px]:border-l-0 max-[1599px]:pt-8 max-[1599px]:pl-0"
        >
          <DailyPuzzle date={daily.date} puzzle={daily.puzzle} />
        </section>

        <div className="border-l border-rule pl-8 max-[1599px]:pt-8">
          <section aria-labelledby="recent">
            <Kicker
              aside={
                <Link to="/profile" className="label text-ink underline underline-offset-4">
                  All results
                </Link>
              }
            >
              <span id="recent">Recent games</span>
            </Kicker>
            <table className="mt-2 w-full border-collapse text-left">
              <thead>
                <tr className="label border-b border-ink text-ink-2">
                  <th className="py-3 font-medium">Date</th>
                  <th className="py-3 font-medium">Opponent · Opening</th>
                  <th className="py-3 text-right font-medium">Res.</th>
                  <th className="py-3 pl-4 text-right font-medium">Review</th>
                </tr>
              </thead>
              <tbody>
                {mine.list.slice(0, 5).map((g) => (
                  <tr key={g.key} className="border-b border-rule">
                    <td className="numeric py-3 align-top whitespace-nowrap text-ink-2">{dayMonth(g.playedAt)}</td>
                    <td className="py-3 pr-2">
                      <button
                        type="button"
                        onClick={() => void open(g)}
                        className="text-left hover:underline hover:underline-offset-4"
                        title="Open in Analysis"
                      >
                        <span className="block font-body font-semibold">vs {g.opponent}</span>
                        <span className="block font-label text-[length:var(--text-sm)] text-ink-2">
                          {g.opening ?? "—"}
                        </span>
                      </button>
                    </td>
                    <td className="numeric py-3 text-right align-top whitespace-nowrap">
                      <span className="sr-only">{g.outcome}, </span>
                      {printedResult(g.result)}
                    </td>
                    <td className="py-3 pl-4 text-right align-top whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => void openReview(g)}
                        className="label text-ink underline-offset-4 hover:underline"
                        title={accuracies.get(g.key) ? "Accuracy, White · Black: open the review" : "Review the game"}
                      >
                        {accuracies.get(g.key) ? (
                          <span className="numeric">
                            {accuracies.get(g.key)?.white?.toFixed(1) ?? "—"} ·{" "}
                            {accuracies.get(g.key)?.black?.toFixed(1) ?? "—"}
                          </span>
                        ) : (
                          "Review"
                        )}
                      </button>
                    </td>
                  </tr>
                ))}
                {!mine.loading && mine.list.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="border-b border-rule py-6 font-body text-ink-2 italic">
                      No games filed yet. Play a local game under your card’s name and it is filed here.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </section>
        </div>
      </div>
    </>
  );
}
