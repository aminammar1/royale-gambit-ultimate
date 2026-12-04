import { X } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { puzzles, type HistoryPoint, type RatingPool } from "../../api";
import { useSession } from "../../api/auth/session";
import { championsOfTheDay } from "../../app/champions";
import { useEdition } from "../../app/edition";
import { editionDate, shortDate } from "../../app/editionDate";
import { usePlayerCard } from "../../app/player";
import { splitName } from "../../chess/openings";
import { Masthead } from "../../ui/Masthead";
import { PlayerCard } from "../../ui/PlayerCard";
import { Portrait } from "../../ui/Portrait";
import { refreshPuzzleRecord, usePuzzleRecord } from "../puzzles/record";
import { countryByCode } from "../welcome/countries";
import { useIdentities } from "../account/identities";
import { accountRows, SITE_NAMES, useAccountRatings, type AccountRow, type SpeedRow } from "./accounts";
import { ActivityGrid, MonthBars, WdlBar, WdlKey } from "./charts";
import { bestWin, favouriteOpening, useMyGames, type MyGame, type Source } from "./myGames";
import { RatingChart } from "./RatingChart";
import {
  activity,
  ALL,
  applyFilter,
  biggestUpset,
  byColour,
  byStrength,
  lengths,
  lineOf,
  months,
  openings,
  percent,
  POOL_NAMES,
  SPEEDS,
  streaks,
  type Filter,
  type Period,
  type Point,
  type SourceFilter,
} from "./stats";
import { syncTargets, useAccountSync, useAccountSyncOnOpen } from "./sync";

const PAGE = 25;

/** "23 Nov" this year, "3 Dec 2019" before: an old game never reads as this week's. */
export const dayMonth = (ms: number) =>
  new Date(ms).getFullYear() === new Date().getFullYear()
    ? shortDate(new Date(ms)).replace(/ \d{4}$/, "")
    : shortDate(new Date(ms));

/** The result as a score sheet prints it. */
export const printedResult = (r: MyGame["result"]) => (r === "1/2-1/2" ? "½–½" : r.replace("-", "–"));

/** Opens a game in Analysis: a local game is handed over whole, an import by its Library id. */
export function useOpenGame() {
  const navigate = useNavigate();
  return (g: MyGame) =>
    "pgn" in g.open ? navigate("/analyze", { state: { pgn: g.open.pgn } }) : navigate(`/analyze?game=${g.open.id}`);
}

const SOURCE_NAMES: Record<Source, string> = {
  here: "Played here",
  lichess: "Lichess",
  chesscom: "Chess.com",
  otb: "Over the board",
  pgn: "From a PGN",
};

const sideName = (s: "w" | "b") => (s === "w" ? "White" : "Black");
const plural = (n: number, word: string) => `${n.toLocaleString("en-GB")} ${word}${n === 1 ? "" : "s"}`;

/** A row of choices, one pressed: the Profile's filters and the chart's speeds. */
function Segments<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onChange: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex items-center gap-3">
      <span className="label text-[length:var(--text-xs)] text-ink-2">{label}</span>
      <span className="flex rounded-[var(--radius)] border border-ink-2">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={o.value === value}
            onClick={() => onChange(o.value)}
            className={`label border-l border-ink-2 px-3 py-1.5 text-[length:var(--text-xs)] transition-colors duration-150 first:border-l-0 ${
              o.value === value ? "bg-ink text-paper" : "text-ink hover:bg-paper-2"
            }`}
          >
            {o.label}
          </button>
        ))}
      </span>
    </div>
  );
}

/** A section's head: a serif title on a rule, a note at the right. */
function Head({
  id,
  title,
  aside,
  double = false,
}: {
  id: string;
  title: string;
  aside?: ReactNode;
  double?: boolean;
}) {
  return (
    <div className={`flex items-baseline justify-between gap-4 pb-2 ${double ? "border-b-2" : "border-b"} border-ink`}>
      <h2 id={id} className="font-masthead text-[length:var(--text-2xl)] font-bold">
        {title}
      </h2>
      {aside ? <span className="numeric text-right text-[length:var(--text-sm)] text-ink-2">{aside}</span> : null}
    </div>
  );
}

/** One big figure with its caption, for the "By the numbers" strip. */
function Figure({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="border-l border-rule px-5 py-1 first:border-l-0 first:pl-0">
      <dt className="label text-[length:var(--text-xs)] text-ink-2">{label}</dt>
      <dd className="numeric mt-1 text-[2rem] leading-tight">{value}</dd>
      {note ? <dd className="mt-0.5 font-body text-[length:var(--text-sm)] text-ink-2">{note}</dd> : null}
    </div>
  );
}

/** Every account's ratings apart, the site's own; a click shows a line on the chart. */
function RatingsTable({
  rows,
  chosen,
  choose,
  puzzles,
}: {
  rows: readonly AccountRow[];
  chosen: string;
  choose: (c: { key: string; speed: RatingPool } | "puzzles") => void;
  puzzles?: { rating: number; games: number; score?: number };
}) {
  const estimated = rows.some((r) => r.speeds.some((x) => !x.official && r.site !== "here"));
  const pick = (label: string, pressed: boolean, onClick: () => void, name: string) => (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={pressed}
      className="font-body font-semibold underline-offset-4 hover:underline"
      aria-label={`Show the ${name} rating`}
    >
      {label}
    </button>
  );
  return (
    <>
      <table className="mt-6 w-full border-collapse text-left">
        <caption className="label border-b border-ink pb-2 text-left text-ink-2">Ratings, each account apart</caption>
        <thead>
          <tr className="label border-b border-rule text-[length:var(--text-xs)] text-ink-2">
            <th className="py-2 font-medium">Speed</th>
            <th className="py-2 pl-4 text-right font-medium">Rating</th>
            <th className="py-2 pl-4 text-right font-medium">Best</th>
            <th className="py-2 pl-4 text-right font-medium">Games</th>
            <th className="py-2 pl-4 text-right font-medium" title="In the games filed here">
              Score
            </th>
          </tr>
        </thead>
        {rows.map((r) => (
          <tbody key={r.key}>
            <tr>
              <th colSpan={5} scope="colgroup" className="border-b border-ink-2 pt-5 pb-1.5 text-left">
                <span className="label text-[length:var(--text-xs)] text-ink">
                  {r.site === "here" ? "Played here" : `${SITE_NAMES[r.site]} · ${r.name}`}
                </span>
              </th>
            </tr>
            {r.speeds.map((x) => {
              const id = `${r.key}|${x.speed}`;
              const name = `${r.site === "here" ? "Here" : SITE_NAMES[r.site]} ${POOL_NAMES[x.speed]}`;
              return (
                <tr key={id} className={`border-b border-rule ${chosen === id ? "bg-paper-2" : ""}`}>
                  <td className="py-2.5">
                    {pick(POOL_NAMES[x.speed], chosen === id, () => choose({ key: r.key, speed: x.speed }), name)}
                  </td>
                  <td className="numeric py-2.5 pl-4 text-right whitespace-nowrap">
                    {x.rating ?? "—"}
                    {x.provisional ? <span title="Provisional: few games yet">?</span> : null}
                    {!x.official && r.site !== "here" ? <span title="From the games filed here">*</span> : null}
                  </td>
                  <td className="numeric py-2.5 pl-4 text-right text-ink-2">{x.best ?? "—"}</td>
                  <td className="numeric py-2.5 pl-4 text-right">{x.games.toLocaleString("en-GB")}</td>
                  <td className="numeric py-2.5 pl-4 text-right">{x.line.games ? percent(x.line.score) : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        ))}
        <tbody>
          <tr>
            <th colSpan={5} scope="colgroup" className="border-b border-ink-2 pt-5 pb-1.5 text-left">
              <span className="label text-[length:var(--text-xs)] text-ink">Puzzles here</span>
            </th>
          </tr>
          <tr className={`border-b border-rule ${chosen === "puzzles" ? "bg-paper-2" : ""}`}>
            <td className="py-2.5">{pick("Puzzles", chosen === "puzzles", () => choose("puzzles"), "puzzle")}</td>
            <td className="numeric py-2.5 pl-4 text-right">{puzzles?.rating ?? "—"}</td>
            <td className="numeric py-2.5 pl-4 text-right text-ink-2">—</td>
            <td className="numeric py-2.5 pl-4 text-right">{puzzles?.games ?? "—"}</td>
            <td className="numeric py-2.5 pl-4 text-right">
              {puzzles?.score !== undefined ? percent(puzzles.score) : "—"}
            </td>
          </tr>
        </tbody>
      </table>
      <p className="mt-2 font-body text-[length:var(--text-sm)] text-ink-2 italic">
        Rating, best and games as each site shows them; the score is from the games filed here.
        {estimated ? " * The site could not be reached: read from the games filed here." : ""}
      </p>
    </>
  );
}

/** What the account imports are doing, under the masthead. */
function SyncLine({ counts }: { counts: ReadonlyMap<Source, number> }) {
  const lines = Object.values(useAccountSync((s) => s.lines));
  const running = lines.filter((l) => l.status === "running");
  const failed = lines.filter((l) => l.status === "failed");
  const filed = [...counts.entries()]
    .filter(([, n]) => n > 0)
    .map(([s, n]) => `${plural(n, "game")} ${s === "here" ? "played here" : `from ${SOURCE_NAMES[s]}`}`);
  return (
    <p
      role="status"
      className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-b border-rule py-2.5 font-body text-[length:var(--text-sm)] text-ink-2"
    >
      <span>
        {running.length ? (
          running.map((l) => (
            <span key={`${l.site}${l.username}`} className="mr-4 text-ink">
              Bringing in {l.site === "lichess" ? "Lichess" : "Chess.com"} · {l.username}: {plural(l.fetched, "game")}{" "}
              read, {l.saved} new…
            </span>
          ))
        ) : filed.length ? (
          <>Filed: {filed.join(" · ")}.</>
        ) : (
          "No games filed yet."
        )}
        {failed.length ? (
          <span className="ml-2">
            {failed.map((l) => `${l.site === "lichess" ? "Lichess" : "Chess.com"} · ${l.username}`).join(", ")} could
            not be reached: tried again next time.
          </span>
        ) : null}
      </span>
      <Link to="/library" className="label text-ink underline underline-offset-4">
        My accounts
      </Link>
    </p>
  );
}

/**
 * Profile (board `design/newsprint/profile.png`, grown into a sports page, Amine 2026-12-04): the
 * card and ratings, then the record in figures and charts, all from the player's own games
 * (played here, and imported under their own names: Lichess and Chess.com kept up to date), with
 * filters by speed, site and period.
 */
export function ProfilePage() {
  const edition = useEdition();
  const card = usePlayerCard();
  const signedIn = useSession((s) => s.status === "signedIn");
  const record = usePuzzleRecord((s) => s.record);
  const mine = useMyGames();
  const open = useOpenGame();
  const [history, setHistory] = useState<HistoryPoint[]>();
  const [filter, setFilter] = useState<Filter>(ALL);
  const [chart, setChart] = useState<{ key: string; speed?: RatingPool } | "puzzles">();
  const [opening, setOpening] = useState<string>();
  const [shown, setShown] = useState(PAGE);
  useAccountSyncOnOpen(mine.list, mine.loading);
  const lichess = useIdentities((s) => s.list?.find((i) => i.provider === "lichess")?.label);
  const accounts = useMemo(
    () => syncTargets(lichess, mine.list).map(({ site, username }) => ({ site, username })),
    [lichess, mine.list],
  );
  const ratings = useAccountRatings(accounts);

  useEffect(() => {
    void refreshPuzzleRecord();
    if (!signedIn) return;
    let live = true;
    puzzles.history(366).then(
      (h) => live && setHistory(h),
      () => live && setHistory([]),
    );
    return () => {
      live = false;
    };
  }, [signedIn]);

  const now = new Date();
  const games = useMemo(() => applyFilter(mine.list, filter), [mine.list, filter]);
  const figures = useMemo(() => {
    return {
      line: lineOf(games),
      colour: byColour(games),
      strength: byStrength(games),
      months: months(games),
      white: openings(games, "w"),
      black: openings(games, "b"),
      runs: streaks(games),
      days: activity(games),
      lengths: lengths(games),
      best: bestWin(games),
      upset: biggestUpset(games),
      favourite: favouriteOpening(games),
    };
  }, [games]);
  const present = useMemo(() => {
    const speeds = new Set<RatingPool>();
    const sources = new Map<Source, number>();
    for (const g of mine.list) {
      if (g.speed) speeds.add(g.speed);
      sources.set(g.source, (sources.get(g.source) ?? 0) + 1);
    }
    return { speeds, sources };
  }, [mine.list]);

  // Each account apart, its ratings the site's own; the filters pick the accounts and speeds shown.
  const rows = useMemo(
    () =>
      accountRows(accounts, ratings, games)
        .filter((r) => filter.source === "all" || r.key === filter.source)
        .map((r) => ({ ...r, speeds: r.speeds.filter((x) => filter.speed === "all" || x.speed === filter.speed) }))
        .filter((r) => r.speeds.length),
    [accounts, ratings, games, filter.source, filter.speed],
  );
  // The card and the chart show the chosen line, else the one with the most games filed.
  let main: { row: AccountRow; speed: SpeedRow } | undefined;
  for (const row of rows)
    for (const speed of row.speeds) if (!main || speed.line.games > main.speed.line.games) main = { row, speed };
  if (chart && chart !== "puzzles") {
    const row = rows.find((r) => r.key === chart.key);
    const speed = row?.speeds.find((x) => x.speed === chart.speed) ?? row?.speeds[0];
    if (row && speed) main = { row, speed };
  }
  const showing = chart === "puzzles" || !main ? ("puzzles" as const) : main;
  const lineName = (m: { row: AccountRow; speed: SpeedRow }) =>
    `${m.row.site === "here" ? "Here" : SITE_NAMES[m.row.site]} ${POOL_NAMES[m.speed.speed].toLowerCase()}`;
  const since =
    filter.period === "all" ? -Infinity : now.getTime() - (filter.period === "year" ? 365 : 91) * 86_400_000;
  const puzzlePoints: Point[] = (history ?? [])
    .map((h) => ({ at: Date.parse(`${h.date}T12:00:00`), rating: h.rating }))
    .filter((p) => p.at >= since);
  const points = showing === "puzzles" ? puzzlePoints : showing.speed.points.filter((p) => p.at >= since);
  const results = opening ? games.filter((g) => g.opening && splitName(g.opening).family === opening) : games;
  const country = card ? countryByCode(card.country) : undefined;
  const rated = signedIn && record;
  const daysPlayed = figures.days.size;
  const busiest = [...figures.days.entries()].reduce<[string, number] | undefined>(
    (b, e) => (!b || e[1] > b[1] ? e : b),
    undefined,
  );
  const set = (f: Partial<Filter>) => {
    setFilter((x) => ({ ...x, ...f }));
    setShown(PAGE);
  };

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
        <>
          <SyncLine counts={present.sources} />
          <div className="flex flex-wrap items-center gap-x-8 gap-y-3 py-4">
            <Segments
              label="Speed"
              value={filter.speed}
              onChange={(speed) => set({ speed })}
              options={[
                { value: "all", label: "All" },
                ...SPEEDS.filter((s) => present.speeds.has(s)).map((s) => ({ value: s, label: POOL_NAMES[s] })),
              ]}
            />
            <Segments<SourceFilter>
              label="From"
              value={filter.source}
              onChange={(source) => set({ source })}
              options={[
                { value: "all", label: "Everywhere" },
                ...accounts.map((a) => ({
                  value: `${a.site}:${a.username.toLowerCase()}`,
                  label: `${SITE_NAMES[a.site]} · ${a.username}`,
                })),
                ...(present.sources.has("here") ? [{ value: "here", label: "Here" }] : []),
                ...(present.sources.has("otb") || present.sources.has("pgn")
                  ? [{ value: "other", label: "Other" }]
                  : []),
              ]}
            />
            <Segments<Period>
              label="When"
              value={filter.period}
              onChange={(period) => set({ period })}
              options={[
                { value: "all", label: "All time" },
                { value: "year", label: "12 months" },
                { value: "quarter", label: "3 months" },
              ]}
            />
            {mine.loading && mine.list.length ? (
              <span className="font-body text-[length:var(--text-sm)] text-ink-2 italic">Reading new games…</span>
            ) : null}
          </div>

          <div className="grid grid-cols-[minmax(20rem,1fr)_minmax(0,1.7fr)] gap-x-8 gap-y-10 pb-4 max-[1199px]:grid-cols-1">
            <section aria-label="Card and ratings">
              <PlayerCard
                cardNo={card.cardNo}
                username={card.username}
                country={country}
                issuedAt={new Date(card.registeredAt)}
                saved={!!card.ownerId}
                stats={[
                  {
                    label: main ? `${lineName(main)} rating` : "Rating",
                    value: main?.speed.rating !== undefined ? String(main.speed.rating) : "—",
                    note: !main
                      ? "From your rated games"
                      : main.speed.official
                        ? `${plural(main.speed.games, "game")} there${main.speed.provisional ? " · provisional" : ""}`
                        : "From your games filed here",
                  },
                  {
                    label: "Best",
                    value: main?.speed.best !== undefined ? String(main.speed.best) : "—",
                    note: main
                      ? main.speed.official
                        ? "As the site keeps it"
                        : "In your games filed here"
                      : "No rated game yet",
                  },
                  {
                    label: "Games",
                    value: figures.line.games.toLocaleString("en-GB"),
                    note: `W ${figures.line.wins} · D ${figures.line.draws} · L ${figures.line.losses}`,
                  },
                  {
                    label: "Score",
                    value: figures.line.games ? percent(figures.line.score) : "—",
                    note: figures.line.games ? "From your side" : "After your first game",
                  },
                ]}
              />
              <RatingsTable
                rows={rows}
                chosen={showing === "puzzles" ? "puzzles" : `${showing.row.key}|${showing.speed.speed}`}
                choose={setChart}
                puzzles={
                  rated
                    ? {
                        rating: record.rating.rating,
                        games: record.solved + record.failed,
                        score:
                          record.solved + record.failed ? record.solved / (record.solved + record.failed) : undefined,
                      }
                    : undefined
                }
              />
            </section>

            <section aria-labelledby="progress">
              <Head
                id="progress"
                title="Rating progress"
                aside={
                  points.length
                    ? `${showing === "puzzles" ? "Puzzles" : lineName(showing)} · ${plural(points.length, "day")} · peak ${Math.max(...points.map((p) => p.rating))}`
                    : undefined
                }
              />
              <div className="mt-3 mb-3 flex flex-wrap gap-x-6 gap-y-2">
                <Segments
                  label="Show"
                  value={showing === "puzzles" ? "puzzles" : showing.row.key}
                  onChange={(key) => setChart(key === "puzzles" ? "puzzles" : { key })}
                  options={[
                    ...rows.map((r) => ({
                      value: r.key,
                      label:
                        r.site === "here"
                          ? "Here"
                          : rows.filter((x) => x.site === r.site).length > 1
                            ? r.name
                            : SITE_NAMES[r.site],
                    })),
                    { value: "puzzles", label: "Puzzles" },
                  ]}
                />
                {showing !== "puzzles" && showing.row.speeds.length > 1 ? (
                  <Segments<RatingPool>
                    label="Speed"
                    value={showing.speed.speed}
                    onChange={(speed) => setChart({ key: showing.row.key, speed })}
                    options={showing.row.speeds.map((x) => ({ value: x.speed, label: POOL_NAMES[x.speed] }))}
                  />
                ) : null}
              </div>
              <RatingChart
                points={points}
                label={showing === "puzzles" ? "Puzzle rating" : `${lineName(showing)} rating`}
                empty={
                  showing === "puzzles"
                    ? signedIn
                      ? "No rated puzzles in this period: the line starts with the first."
                      : "Puzzle ratings are kept for signed-in players."
                    : showing.speed.official && showing.row.site === "chesscom"
                      ? "Chess.com gives no rating history: the line is drawn from the games filed here, and there are none in this period."
                      : "No rated games at this speed in this period."
                }
              />
              <dl className="mt-8 grid grid-cols-5 border-y border-ink py-4 max-[1499px]:grid-cols-3 max-[1499px]:gap-y-4 max-[1499px]:[&>*:nth-child(3n+1)]:border-l-0 max-[1499px]:[&>*:nth-child(3n+1)]:pl-0">
                <Figure
                  label="Longest win run"
                  value={String(figures.runs.wins?.n ?? 0)}
                  note={
                    figures.runs.wins
                      ? `${dayMonth(figures.runs.wins.from)} to ${dayMonth(figures.runs.wins.to)}`
                      : undefined
                  }
                />
                <Figure
                  label="Unbeaten run"
                  value={String(figures.runs.unbeaten?.n ?? 0)}
                  note="Games without a loss"
                />
                <Figure
                  label="Form now"
                  value={figures.runs.current ? String(figures.runs.current.n) : "—"}
                  note={
                    figures.runs.current
                      ? `${figures.runs.current.outcome === "win" ? "won" : figures.runs.current.outcome === "draw" ? "drawn" : "lost"} in a row`
                      : undefined
                  }
                />
                <Figure
                  label="Average game"
                  value={figures.lengths.average ? String(Math.round(figures.lengths.average)) : "—"}
                  note="moves"
                />
                <Figure label="Days played" value={String(daysPlayed)} note="in the last year" />
              </dl>
            </section>
          </div>

          {!mine.loading && mine.list.length === 0 ? (
            <section className="my-6 border border-ink p-6">
              <h2 className="font-masthead text-[length:var(--text-2xl)] font-bold">
                Your record starts with your games
              </h2>
              <ol className="mt-3 list-decimal space-y-1.5 pl-6 font-body text-[length:var(--text-lg)]">
                <li>
                  <Link to="/settings" className="underline underline-offset-4">
                    Link your Lichess account
                  </Link>
                  : its newest {300} games come in by themselves, and new ones after each game.
                </li>
                <li>
                  In the{" "}
                  <Link to="/library" className="underline underline-offset-4">
                    Library
                  </Link>
                  , import your Chess.com games and mark the name as yours: they are kept up to date too.
                </li>
                <li>
                  Games you{" "}
                  <Link to="/play" className="underline underline-offset-4">
                    play here
                  </Link>{" "}
                  as {card.username} count at once.
                </li>
              </ol>
            </section>
          ) : null}

          <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-x-8 gap-y-10 py-8 max-[1199px]:grid-cols-1">
            <section aria-labelledby="months">
              <Head id="months" title="Month by month" aside={<WdlKey />} />
              <div className="mt-5">
                <MonthBars months={figures.months} />
              </div>
            </section>
            <section aria-labelledby="sides" className="space-y-5">
              <Head id="sides" title="Colours and opponents" />
              {(["w", "b"] as const).map((side) => (
                <div key={side}>
                  <p className="mb-1.5 flex justify-between font-body text-[length:var(--text-md)]">
                    <span className="font-semibold">As {sideName(side)}</span>
                    <span className="text-[length:var(--text-sm)] text-ink-2">
                      {plural(figures.colour[side].games, "game")}
                    </span>
                  </p>
                  <WdlBar line={figures.colour[side]} label={`As ${sideName(side)}`} />
                </div>
              ))}
              <div className="border-t border-rule pt-4">
                {(
                  [
                    ["stronger", "Against stronger", "rated more than 100 above you"],
                    ["equal", "Against equals", "within 100 points"],
                    ["weaker", "Against weaker", "rated more than 100 below you"],
                  ] as const
                ).map(([k, title, note]) => (
                  <div key={k} className="mb-4">
                    <p className="mb-1.5 flex justify-between font-body text-[length:var(--text-md)]">
                      <span className="font-semibold">{title}</span>
                      <span className="text-[length:var(--text-sm)] text-ink-2">{note}</span>
                    </p>
                    <WdlBar line={figures.strength[k]} label={title} />
                  </div>
                ))}
              </div>
            </section>
          </div>

          <div className="grid grid-cols-2 gap-x-8 gap-y-10 py-4 max-[1199px]:grid-cols-1">
            {(
              [
                ["w", figures.white],
                ["b", figures.black],
              ] as const
            ).map(([side, rows]) => (
              <section key={side} aria-labelledby={`openings-${side}`}>
                <Head id={`openings-${side}`} title={`Openings as ${sideName(side)}`} aside="most played first" />
                {rows.length ? (
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="label border-b border-rule text-[length:var(--text-xs)] text-ink-2">
                        <th className="py-2 font-medium">Opening</th>
                        <th className="py-2 text-right font-medium">Games</th>
                        <th className="w-[30%] py-2 pl-4 font-medium">
                          <span className="sr-only">Won, drawn, lost</span>
                        </th>
                        <th className="py-2 text-right font-medium">Score</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((o) => (
                        <tr
                          key={o.family}
                          className={`border-b border-rule ${opening === o.family ? "bg-paper-2" : ""}`}
                        >
                          <td className="py-2.5 pr-3">
                            <button
                              type="button"
                              className="text-left font-body underline-offset-4 hover:underline"
                              aria-label={`Show the games of the ${o.family}`}
                              onClick={() => {
                                setOpening(o.family);
                                setShown(PAGE);
                                document.getElementById("results")?.scrollIntoView({ behavior: "smooth" });
                              }}
                            >
                              {o.family}
                            </button>
                            {o.eco ? (
                              <span className="numeric text-[length:var(--text-sm)] text-ink-2"> · {o.eco}</span>
                            ) : null}
                          </td>
                          <td className="numeric py-2.5 text-right">{o.games}</td>
                          <td className="py-2.5 pl-4">
                            <WdlBar line={o} label={o.family} thin />
                          </td>
                          <td className="numeric py-2.5 text-right">{percent(o.score)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <p className="py-4 font-body text-ink-2 italic">No {sideName(side)} games with a known opening.</p>
                )}
              </section>
            ))}
          </div>

          <div className="grid grid-cols-[minmax(18rem,0.8fr)_minmax(0,2fr)] gap-x-8 gap-y-10 py-8 max-[1199px]:grid-cols-1">
            <section aria-labelledby="notes">
              <Head id="notes" title="Notes from the record" />
              <dl>
                {[
                  [
                    "Favourite opening",
                    figures.favourite
                      ? `${figures.favourite.family}, as ${sideName(figures.favourite.side)} (${plural(figures.favourite.games, "game")})`
                      : "—",
                  ],
                  [
                    "Best win",
                    figures.best
                      ? `${dayMonth(figures.best.playedAt)} · ${figures.best.lastMove ?? `vs ${figures.best.opponent}`}${figures.best.opponentRating ? ` (${figures.best.opponentRating})` : ""}`
                      : "—",
                  ],
                  [
                    "Biggest upset",
                    figures.upset
                      ? `vs ${figures.upset.opponent}, ${figures.upset.gap} points above you · ${dayMonth(figures.upset.playedAt)}`
                      : "—",
                  ],
                  [
                    "Quickest win",
                    figures.lengths.quickestWin
                      ? `${plural(figures.lengths.quickestWin.moves, "move")} vs ${figures.lengths.quickestWin.opponent}`
                      : "—",
                  ],
                  [
                    "Longest game",
                    figures.lengths.longest
                      ? `${plural(figures.lengths.longest.moves, "move")} vs ${figures.lengths.longest.opponent}`
                      : "—",
                  ],
                  [
                    "Puzzle streak",
                    rated && record.longest_streak
                      ? `${plural(record.longest_streak.value, "puzzle")}, ${dayMonth(Date.parse(record.longest_streak.at))}`
                      : "—",
                  ],
                ].map(([term, value]) => (
                  <div key={term} className="grid grid-cols-[9rem_minmax(0,1fr)] gap-4 border-b border-rule py-3">
                    <dt className="label pt-1 text-[length:var(--text-xs)] text-ink-2">{term}</dt>
                    <dd className="font-body text-[length:var(--text-md)]">{value}</dd>
                  </div>
                ))}
              </dl>
            </section>
            <section aria-labelledby="year">
              <Head
                id="year"
                title="A year at the board"
                aside={`${plural(daysPlayed, "day")} played${busiest ? ` · busiest ${dayMonth(Date.parse(`${busiest[0]}T12:00:00`))}, ${plural(busiest[1], "game")}` : ""}`}
              />
              <div className="mt-5">
                <ActivityGrid counts={figures.days} now={now} />
              </div>
            </section>
          </div>

          <section aria-labelledby="results" className="py-4">
            <Head
              id="results"
              title="Results"
              double
              aside={`${Math.min(shown, results.length)} of ${results.length.toLocaleString("en-GB")} · newest first`}
            />
            {opening ? (
              <p className="mt-3">
                <button
                  type="button"
                  onClick={() => setOpening(undefined)}
                  className="label inline-flex items-center gap-2 rounded-[var(--radius)] border border-ink px-3 py-1 text-[length:var(--text-xs)] hover:bg-paper-2"
                  aria-label={`Show every opening, not only the ${opening}`}
                >
                  {opening}
                  <X aria-hidden size={12} strokeWidth={2} />
                </button>
              </p>
            ) : null}
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="label border-b border-ink text-[length:var(--text-xs)] text-ink-2">
                  <th className="py-3 pr-4 font-medium">Date</th>
                  <th className="py-3 pr-4 font-medium">Opponent</th>
                  <th className="py-3 pr-4 font-medium">Speed</th>
                  <th className="py-3 pr-4 font-medium">Opening</th>
                  <th className="py-3 pr-4 font-medium">From</th>
                  <th className="py-3 text-right font-medium">Result</th>
                  <th className="py-3">
                    <span className="sr-only">Review</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {results.slice(0, shown).map((g) => (
                  <tr key={g.key} className="border-b border-rule">
                    <td className="numeric py-3 pr-4 whitespace-nowrap text-ink-2">{dayMonth(g.playedAt)}</td>
                    <td className="py-3 pr-4 font-body whitespace-nowrap">
                      <span className="font-semibold">vs {g.opponent}</span>
                      {g.opponentRating ? <span className="numeric text-ink-2"> ({g.opponentRating})</span> : null}
                    </td>
                    <td className="py-3 pr-4 font-body whitespace-nowrap text-ink-2">
                      {g.speed ? POOL_NAMES[g.speed] : "—"}
                    </td>
                    <td
                      className="w-full max-w-0 truncate py-3 pr-4 font-body"
                      title={g.opening ? `${g.opening}${g.eco ? ` · ${g.eco}` : ""}` : undefined}
                    >
                      {g.opening ?? "—"}
                      {g.eco ? <span className="text-ink-2"> · {g.eco}</span> : null}
                    </td>
                    <td className="py-3 pr-4 font-body whitespace-nowrap text-ink-2">{SOURCE_NAMES[g.source]}</td>
                    <td className="numeric py-3 text-right whitespace-nowrap">
                      <span className="sr-only">{g.outcome}, </span>
                      <span className={g.outcome === "win" ? "font-semibold" : ""}>{printedResult(g.result)}</span>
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
                {!mine.loading && results.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="border-b border-rule py-6 font-body text-ink-2 italic">
                      {mine.list.length ? "No games match these filters." : `No games filed yet for ${card.username}.`}
                    </td>
                  </tr>
                ) : null}
                {mine.loading && mine.list.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="border-b border-rule py-6 font-body text-ink-2 italic">
                      Reading your games…
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
            {results.length > shown ? (
              <button
                type="button"
                onClick={() => setShown((n) => n + PAGE)}
                className="label mt-4 rounded-[var(--radius)] border border-ink px-4 py-2 text-[length:var(--text-sm)] hover:bg-paper-2"
              >
                Show {Math.min(PAGE, results.length - shown)} more
              </button>
            ) : null}
            {mine.importsMissing ? (
              <p className="mt-3 font-body text-[length:var(--text-sm)] text-ink-2 italic">
                Your imported games could not be read just now: only games played here are counted.
              </p>
            ) : null}
          </section>
        </>
      )}
    </>
  );
}
