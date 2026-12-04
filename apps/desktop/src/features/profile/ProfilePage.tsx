import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { puzzles, type HistoryPoint } from "../../api";
import { useSession } from "../../api/auth/session";
import { championsOfTheDay } from "../../app/champions";
import { useEdition } from "../../app/edition";
import { editionDate, shortDate } from "../../app/editionDate";
import { usePlayerCard } from "../../app/player";
import { Masthead } from "../../ui/Masthead";
import { PlayerCard } from "../../ui/PlayerCard";
import { Portrait } from "../../ui/Portrait";
import { countryByCode } from "../welcome/countries";
import { refreshPuzzleRecord, usePuzzleRecord } from "../puzzles/record";
import { RatingChart } from "./RatingChart";
import { bestWin, useMyGames, type MyGame } from "./myGames";

const SHOWN = 20;

/** "23 Nov" */
export const dayMonth = (ms: number) => shortDate(new Date(ms)).replace(/ \d{4}$/, "");

/** The result as a score sheet prints it. */
export const printedResult = (r: MyGame["result"]) => (r === "1/2-1/2" ? "½–½" : r.replace("-", "–"));

/** Opens a game in Analysis: a local game is handed over whole, an import by its Library id. */
export function useOpenGame() {
  const navigate = useNavigate();
  return (g: MyGame) =>
    "pgn" in g.open ? navigate("/analyze", { state: { pgn: g.open.pgn } }) : navigate(`/analyze?game=${g.open.id}`);
}

/**
 * Profile (board `design/newsprint/profile.png`): the federation card and notes from the record on
 * the left, the puzzle rating chart and the player's own results on the right.
 */
export function ProfilePage() {
  const edition = useEdition();
  const card = usePlayerCard();
  const signedIn = useSession((s) => s.status === "signedIn");
  const record = usePuzzleRecord((s) => s.record);
  const mine = useMyGames();
  const open = useOpenGame();
  const [history, setHistory] = useState<HistoryPoint[]>();

  useEffect(() => {
    void refreshPuzzleRecord();
    if (!signedIn) return;
    let live = true;
    puzzles.history(84).then(
      (h) => live && setHistory(h),
      () => live && setHistory([]),
    );
    return () => {
      live = false;
    };
  }, [signedIn]);

  const now = new Date();
  const country = card ? countryByCode(card.country) : undefined;
  const { wins, draws, losses } = mine.totals;
  const played = wins + draws + losses;
  const best = bestWin(mine.list);
  const rated = signedIn && record;

  return (
    <>
      <Masthead
        kicker="Profile"
        title={card?.username ?? "Profile"}
        dateline={[
          `${edition} edition`,
          editionDate(now),
          card ? `Card No. ${card.cardNo}` : "No card yet",
          country?.name ?? "",
        ]}
        actions={
          <ul aria-label="Today’s champions" className="flex gap-2 max-[1279px]:hidden">
            {championsOfTheDay(now, 3).map((c) => (
              <li key={c.no} title={`${c.name}, world champion ${c.since}`}>
                <Portrait champion={c} className="size-24" />
              </li>
            ))}
          </ul>
        }
      />
      {!card ? (
        <div className="py-10">
          <p className="font-body text-[length:var(--text-lg)] text-ink-2 italic">
            A profile is printed from your federation card.{" "}
            <Link to="/welcome" className="text-ink not-italic underline underline-offset-4">
              Register your card
            </Link>{" "}
            and your games and puzzle rating are filed here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] py-8 max-[1099px]:grid-cols-1 max-[1099px]:gap-10">
          <section aria-label="Card and notes" className="pr-8 max-[1099px]:pr-0">
            <PlayerCard
              cardNo={card.cardNo}
              username={card.username}
              country={country}
              issuedAt={new Date(card.registeredAt)}
              saved={!!card.ownerId}
              stats={[
                {
                  label: "Rating",
                  value: rated ? String(record.rating.rating) : "—",
                  note: rated ? (record.rating.provisional ? "Provisional" : "Puzzles") : "Sign in to keep one",
                },
                {
                  label: "Peak",
                  value: rated && record.peak ? String(record.peak.value) : "—",
                  note: rated && record.peak ? shortDate(new Date(record.peak.at)) : "No rated puzzle yet",
                },
                { label: "Games", value: String(played), note: `W ${wins} · D ${draws} · L ${losses}` },
                {
                  label: "Score",
                  value: played ? `${(((wins + draws / 2) / played) * 100).toFixed(1)}%` : "—",
                  note: played ? "From your side" : "After your first game",
                },
              ]}
            />
            <p className="label mt-8 border-b border-ink pb-2 text-ink-2">Notes from the record</p>
            <dl>
              {[
                [
                  "Favourite opening",
                  mine.favourite
                    ? `${mine.favourite.family}, as ${mine.favourite.side === "w" ? "White" : "Black"}`
                    : "—",
                ],
                [
                  "Longest streak",
                  rated && record.longest_streak
                    ? `${record.longest_streak.value} puzzle${record.longest_streak.value === 1 ? "" : "s"}, ${dayMonth(Date.parse(record.longest_streak.at))}`
                    : "—",
                ],
                [
                  "Best win",
                  best
                    ? `${dayMonth(best.playedAt)} · ${best.lastMove ?? `vs ${best.opponent}`}${best.opponentRating ? ` (${best.opponentRating})` : ""}`
                    : "—",
                ],
              ].map(([term, value]) => (
                <div key={term} className="grid grid-cols-[10rem_minmax(0,1fr)] gap-4 border-b border-rule py-3">
                  <dt className="label pt-1 text-ink-2">{term}</dt>
                  <dd className="font-body text-[length:var(--text-lg)]">{value}</dd>
                </div>
              ))}
            </dl>
          </section>

          <div className="border-l border-rule pl-8 max-[1099px]:border-l-0 max-[1099px]:pl-0">
            <section aria-labelledby="progress">
              <div className="flex items-baseline justify-between border-b border-ink pb-2">
                <h2 id="progress" className="font-masthead text-[length:var(--text-2xl)] font-bold">
                  Rating progress
                </h2>
                <span className="numeric text-[length:var(--text-sm)] text-ink-2">
                  Last 12 weeks{rated && record.peak ? ` · peak ${record.peak.value}` : ""}
                </span>
              </div>
              <div className="mt-4">
                {!signedIn ? (
                  <p className="border border-rule p-6 font-body text-ink-2 italic">
                    Puzzle ratings are kept for signed-in players.{" "}
                    <Link to="/sign-in" className="text-ink not-italic underline underline-offset-4">
                      Sign in
                    </Link>{" "}
                    to start one.
                  </p>
                ) : history ? (
                  <RatingChart points={history} />
                ) : (
                  <p className="font-body text-ink-2 italic">Reading the record…</p>
                )}
              </div>
            </section>

            <section aria-labelledby="results" className="mt-10">
              <div className="flex items-baseline justify-between border-b-2 border-ink pb-2">
                <h2 id="results" className="font-masthead text-[length:var(--text-2xl)] font-bold">
                  Results
                </h2>
                <span className="numeric text-[length:var(--text-sm)] text-ink-2">
                  {Math.min(SHOWN, mine.list.length)} shown · newest first
                </span>
              </div>
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="label border-b border-ink text-ink-2">
                    <th className="py-3 pr-4 font-medium">Date</th>
                    <th className="py-3 pr-4 font-medium">Opponent</th>
                    <th className="py-3 font-medium">Opening</th>
                    <th className="py-3 text-right font-medium">Result</th>
                    <th className="py-3">
                      <span className="sr-only">Review</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {mine.list.slice(0, SHOWN).map((g) => (
                    <tr key={g.key} className="border-b border-rule">
                      <td className="numeric py-3 pr-4 whitespace-nowrap text-ink-2">{dayMonth(g.playedAt)}</td>
                      <td className="py-3 pr-4 font-body font-semibold whitespace-nowrap">vs {g.opponent}</td>
                      <td className="py-3 font-body">
                        {g.opening ?? "—"}
                        {g.eco ? <span className="text-ink-2"> · {g.eco}</span> : null}
                      </td>
                      <td className="numeric py-3 text-right whitespace-nowrap">
                        <span className="sr-only">{g.outcome}, </span>
                        {printedResult(g.result)}
                      </td>
                      <td className="py-3 pl-6 text-right">
                        <button
                          type="button"
                          className="label text-ink underline underline-offset-4"
                          onClick={() => void open(g)}
                          aria-label={`Review the game against ${g.opponent}, ${dayMonth(g.playedAt)}`}
                        >
                          Review
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!mine.loading && mine.list.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="border-b border-rule py-6 font-body text-ink-2 italic">
                        No games filed yet. Play a local game as {card.username}, or mark your own names in the Library
                        and their imports are filed here.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
              {mine.importsMissing ? (
                <p className="mt-3 font-body text-[length:var(--text-sm)] text-ink-2 italic">
                  Your imported games could not be read just now: only games played here are counted.
                </p>
              ) : null}
            </section>
          </div>
        </div>
      )}
    </>
  );
}
