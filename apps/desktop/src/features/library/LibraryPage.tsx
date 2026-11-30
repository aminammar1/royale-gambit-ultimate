import { Search as SearchIcon, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import {
  explorer,
  games,
  type FidePlayer,
  type GameSummary,
  type PlayerStats,
  type PopularGame,
  type Search,
  type Sort,
  type Speed,
  type Storage,
} from "../../api";
import { useSession } from "../../api/auth/session";
import { toApiError } from "../../api/problem";
import { useEdition } from "../../app/edition";
import { editionDate } from "../../app/editionDate";
import { Button } from "../../ui/Button";
import { Masthead } from "../../ui/Masthead";
import { PlayerPhoto } from "../../ui/PlayerPhoto";
import { ProgressBar } from "../../ui/ProgressBar";
import { ConfirmButton } from "./ConfirmButton";
import { ConfirmDialog } from "./ConfirmDialog";
import { ImportPanel } from "./ImportPanel";
import {
  cardDate,
  countLabel,
  creditLine,
  fideName,
  guessPlayer,
  movesLabel,
  ratingsLabel,
  resultLabel,
  say,
  sizeLabel,
  SPEED_NAMES,
} from "./format";

/** The opening chips under the search box: each adds its words to the search. */
const OPENINGS = [
  ["Ruy Lopez", "ruy lopez"],
  ["Sicilian", "sicilian"],
  ["Queen's Gambit", "queen's gambit"],
  ["Caro–Kann", "caro-kann"],
  ["French", "french"],
  ["English", "english"],
] as const;

const RESULTS = [
  ["any", "Any"],
  ["win", "Wins"],
  ["loss", "Losses"],
  ["draw", "Draws"],
] as const;
type ResultFilter = (typeof RESULTS)[number][0];

const COLORS = [
  ["", "Either"],
  ["white", "White"],
  ["black", "Black"],
] as const;
type ColorFilter = (typeof COLORS)[number][0];

const SOURCES: readonly (readonly [GameSummary["source"] | "", string])[] = [
  ["", "Any"],
  ["lichess", "Lichess"],
  ["chesscom", "Chess.com"],
  ["otb", "Over the board"],
  ["pgn", "PGN file"],
];

const SPEEDS: readonly (readonly [Speed | "", string])[] = [
  ["", "Any"],
  ...(Object.entries(SPEED_NAMES) as [Speed, string][]),
];

const SORTS: readonly (readonly [Sort, string])[] = [
  ["newest", "Newest first"],
  ["oldest", "Oldest first"],
  ["rating", "Highest rated"],
  ["longest", "Longest games"],
  ["shortest", "Shortest games"],
];

/** An ECO code or its first letters, as the server reads it: C, C9, C95. */
const ECO = /^[A-E][0-9]{0,2}$/;

const PAGE = 30;

function useDebounced<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return settled;
}

/**
 * The Library (board `library-search.png`, "The archive"): the signed-in player's games as index
 * cards, searched by player, opening and words, filtered by result and date; the player card on
 * the right with their record, and imports from Lichess and Chess.com or a PGN file below it.
 * A card opens the game in Analysis. An archive lives on the server, so it needs an account: a
 * guest's identity is new each time (ADR-09).
 */
export function LibraryPage() {
  const edition = useEdition();
  const status = useSession((s) => s.status);
  const [count, setCount] = useState<string>();
  return (
    <>
      <Masthead
        kicker="Library · Search"
        title="The archive"
        dateline={[`${edition} edition`, editionDate(new Date()), "Players & games", count ?? ""]}
      />
      {status === "signedIn" ? <Archive onCount={setCount} /> : <Notice status={status} />}
    </>
  );
}

function Notice({ status }: { status: string }) {
  const offline = status === "offline";
  return (
    <section className="max-w-[40rem] py-12">
      <h2 className="font-masthead text-[length:var(--text-2xl)] font-bold">
        {offline ? "The archive is on the server" : "Sign in to keep an archive"}
      </h2>
      <div className="mt-3 border-t border-ink" />
      <p className="mt-4 font-body text-[length:var(--text-lg)] text-ink-2">
        {offline
          ? "The server cannot be reached just now. Your games are kept there, safe; they come back when it does."
          : "Your games are filed under your account, so they are there on every machine. Import them from Lichess or Chess.com, or from a PGN file, once you are signed in."}
      </p>
      {offline ? null : (
        <Link
          to="/sign-in"
          className="label mt-6 inline-block rounded-[var(--radius)] border border-ink bg-ink px-4 py-2.5 text-paper hover:bg-paper hover:text-ink"
        >
          Sign in
        </Link>
      )}
    </section>
  );
}

function Archive({ onCount }: { onCount: (line: string) => void }) {
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const [chip, setChip] = useState<string>();
  const [result, setResult] = useState<ResultFilter>("any");
  const [color, setColor] = useState<ColorFilter>("");
  const [eco, setEco] = useState("");
  const [source, setSource] = useState<GameSummary["source"] | "">("");
  const [speed, setSpeed] = useState<Speed | "">("");
  const [sort, setSort] = useState<Sort>("newest");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [player, setPlayer] = useState<string>();
  const [items, setItems] = useState<GameSummary[]>([]);
  const [next, setNext] = useState<string>();
  const [total, setTotal] = useState(0);
  // Which search the cards on show answer, and what went wrong with it: loading is a search not
  // answered yet.
  const [answered, setAnswered] = useState<{ search: string; error?: string }>();
  // Bumped when an import or a file adds games, or games are deleted, to search again.
  const [filed, setFiled] = useState(0);
  // Bumped when a card is taken out: the cards on show stay, the counts are read again.
  const [changed, setChanged] = useState(0);

  const q = useDebounced([text, chip].filter(Boolean).join(" "), 250);
  const ecoCode = eco.trim().toUpperCase();
  const ecoValid = ecoCode === "" || ECO.test(ecoCode);
  // A result or a colour is read from the player's side: they need the player the search found.
  const sided = player !== undefined && (result !== "any" || color !== "");
  const search: Search = {
    q,
    eco: ecoValid && ecoCode ? ecoCode : undefined,
    source: source || undefined,
    speed: speed || undefined,
    from: from || undefined,
    to: to || undefined,
    ...(sided ? { player, result: result === "any" ? undefined : result, color: color || undefined } : {}),
    sort,
    limit: PAGE,
  };
  const filtered =
    chip !== undefined ||
    ecoCode !== "" ||
    source !== "" ||
    speed !== "" ||
    result !== "any" ||
    color !== "" ||
    from !== "" ||
    to !== "" ||
    sort !== "newest";
  function clearFilters() {
    setChip(undefined);
    setEco("");
    setSource("");
    setSpeed("");
    setResult("any");
    setColor("");
    setFrom("");
    setTo("");
    setSort("newest");
  }
  const key = JSON.stringify(search);
  const asked = `${key}#${filed}`;
  const loading = answered?.search !== asked;
  const error = loading ? undefined : answered?.error;

  useEffect(() => {
    let live = true;
    games
      .search(JSON.parse(key) as Search)
      .then((page) => {
        if (!live) return;
        setItems(page.items);
        setNext(page.next_cursor ?? undefined);
        setTotal(page.total);
        // The player card follows the search, not a result or colour filter set from it.
        if (result === "any" && color === "") setPlayer(guessPlayer(page.items, text));
        setAnswered({ search: asked });
      })
      .catch((e: unknown) => live && setAnswered({ search: asked, error: say(toApiError(e)) }));
    return () => {
      live = false;
    };
    // `text`, `result` and `color` are read when the search answers; the search itself is `asked`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked]);

  useEffect(() => {
    onCount(loading ? "" : `${total.toLocaleString("en-GB")} ${total === 1 ? "card" : "cards"}`);
  }, [total, loading, onCount]);

  const more = useCallback(async () => {
    if (!next) return;
    try {
      const page = await games.search({ ...(JSON.parse(key) as Search), cursor: next });
      setItems((list) => [...list, ...page.items]);
      setNext(page.next_cursor ?? undefined);
    } catch (e) {
      setAnswered({ search: asked, error: say(toApiError(e)) });
    }
  }, [key, next, asked]);

  // More cards as the catalogue's end scrolls into view.
  const end = useRef<HTMLDivElement>(null);

  // A card taken out goes at once; the player card and the archive's size are read again.
  const [removeError, setRemoveError] = useState<string>();
  // Cards being taken out: shown faded with "Removing…" until the server answers.
  const [removing, setRemoving] = useState<ReadonlySet<string>>(new Set());
  async function remove(g: GameSummary) {
    setRemoveError(undefined);
    setRemoving((s) => new Set(s).add(g.id));
    try {
      await games.remove(g.id);
      setItems((list) => list.filter((x) => x.id !== g.id));
      setTotal((n) => Math.max(0, n - 1));
      setChanged((n) => n + 1);
    } catch (e) {
      setRemoveError(say(toApiError(e)));
    } finally {
      setRemoving((s) => {
        const next = new Set(s);
        next.delete(g.id);
        return next;
      });
    }
  }

  // While an import runs, the catalogue shows its games as they arrive, at most every 3 seconds.
  const lastRefresh = useRef(0);
  const progressed = useCallback(() => {
    if (Date.now() - lastRefresh.current < 3000) return;
    lastRefresh.current = Date.now();
    setFiled((n) => n + 1);
  }, []);

  useEffect(() => {
    const el = end.current;
    if (!el || !next) return;
    const seen = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && void more());
    seen.observe(el);
    return () => seen.disconnect();
  }, [next, more]);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_18rem] gap-8 py-8 max-[1279px]:grid-cols-1">
      <section aria-label="Search the archive" className="min-w-0">
        <label className="flex items-center gap-4 border-2 border-ink bg-paper px-5 py-3.5 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ink">
          <SearchIcon aria-hidden className="size-6 shrink-0 text-ink-2" strokeWidth={1.5} />
          <span className="sr-only">Search a player, an opening or an event</span>
          <input
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="A player, an opening, an event…"
            maxLength={100}
            className="w-full bg-transparent font-body text-[length:var(--text-2xl)] text-ink outline-none placeholder:text-ink-2/70"
          />
        </label>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          <span className="label mr-2 text-ink-2">Openings</span>
          {OPENINGS.map(([name, words]) => {
            const on = chip === words;
            return (
              <button
                key={words}
                type="button"
                aria-pressed={on}
                onClick={() => setChip(on ? undefined : words)}
                className={`label rounded-[var(--radius)] border px-2.5 py-1.5 ${on ? "border-ink bg-ink text-paper" : "border-ink-2 text-ink hover:border-ink"}`}
              >
                {on ? "✓ " : "+ "}
                {name}
              </button>
            );
          })}
          <label className="ml-auto flex items-center gap-2">
            <span className="label text-ink-2">ECO</span>
            <input
              value={eco}
              onChange={(e) => setEco(e.target.value)}
              placeholder="C9"
              maxLength={3}
              aria-invalid={ecoValid ? undefined : true}
              aria-describedby={ecoValid ? undefined : "eco-hint"}
              className={`w-16 border bg-paper px-2 py-1.5 font-mono text-[length:var(--text-sm)] text-ink uppercase focus:border-ink focus:outline-none ${ecoValid ? "border-ink-2" : "border-accent"}`}
            />
          </label>
        </div>
        {ecoValid ? null : (
          <p id="eco-hint" className="mt-2 text-right font-body text-[length:var(--text-sm)] text-ink">
            <span aria-hidden className="text-accent">✗ </span>
            An ECO code is a letter A to E and up to two digits: C, C9, C95.
          </p>
        )}
        <Chips label="Source" options={SOURCES} value={source} onChange={setSource} />
        <Chips label="Speed" options={SPEEDS} value={speed} onChange={setSpeed} />

        <div className="mt-8 flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-b border-ink pb-3">
          <h2 className="font-masthead text-[length:var(--text-2xl)] font-bold">Card catalogue</h2>
          <div className="flex items-center gap-4">
            {filtered ? (
              <button
                type="button"
                onClick={clearFilters}
                className="label text-ink-2 underline-offset-4 hover:text-ink hover:underline"
              >
                Clear filters
              </button>
            ) : null}
            <label className="flex items-center gap-2">
              <span className="label text-ink-2">Sort</span>
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as Sort)}
                className="border border-ink-2 bg-paper px-2 py-1 font-mono text-[length:var(--text-sm)] text-ink focus:border-ink focus:outline-none"
              >
                {SORTS.map(([value, name]) => (
                  <option key={value} value={value}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <span className="font-mono text-[length:var(--text-sm)] text-ink-2 tabular-nums" role="status">
              {loading ? "Searching…" : countLabel(items.length, total)}
            </span>
          </div>
        </div>
        {/* The catalogue's own bar: a search, or new games, being read. The cards on show stay. */}
        <div className="h-0.5">{loading ? <ProgressBar label="Searching the archive" /> : null}</div>

        {error ? <p className="mt-6 font-body text-[length:var(--text-lg)] text-ink">{error}</p> : null}
        {removeError ? (
          <p className="mt-6 font-body text-[length:var(--text-md)] text-ink" role="alert">
            {removeError}
          </p>
        ) : null}
        {!loading && !error && items.length === 0 ? (
          <p className="mt-6 font-body text-[length:var(--text-lg)] text-ink-2">
            {q || filtered ? (
              <>
                No card matches.{" "}
                {filtered ? (
                  <button type="button" onClick={clearFilters} className="text-ink underline underline-offset-4">
                    Clear the filters
                  </button>
                ) : (
                  "Try fewer words, or another opening."
                )}
              </>
            ) : (
              "The archive is empty. Import your games from Lichess or Chess.com, or a PGN file, on the right."
            )}
          </p>
        ) : null}

        <ul className="mt-6 grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-5">
          {items.map((g) => (
            <li key={g.id} className="[content-visibility:auto] [contain-intrinsic-size:auto_19rem]">
              <IndexCard
                game={g}
                onOpen={() => void navigate(`/analyze?game=${g.id}`)}
                onRemove={() => void remove(g)}
                removing={removing.has(g.id)}
              />
            </li>
          ))}
        </ul>
        <div ref={end} className="h-8" />
        {next ? (
          <div className="flex justify-center pb-6">
            <Button variant="ghost" onClick={() => void more()}>
              More cards
            </Button>
          </div>
        ) : null}
      </section>

      <aside className="border-l border-rule pl-7 max-[1279px]:border-l-0 max-[1279px]:pl-0">
        <PlayerPanel
          player={player}
          filed={filed + changed}
          onDeleted={() => {
            setPlayer(undefined);
            setFiled((n) => n + 1);
          }}
        />

        <h3 className="label mt-8 border-b border-ink pb-2 text-ink-2">
          {player ? `${player}'s games` : "A player's games"}
        </h3>
        <p className="label mt-3 text-ink-2">Result</p>
        <div role="radiogroup" aria-label="Result" className="mt-1.5 grid grid-cols-4 gap-1.5">
          {RESULTS.map(([value, name]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={result === value}
              disabled={value !== "any" && !player}
              onClick={() => setResult(value)}
              className={`label rounded-[var(--radius)] border px-1 py-1.5 disabled:opacity-40 ${result === value ? "border-ink bg-ink text-paper" : "border-ink-2 text-ink hover:border-ink"}`}
            >
              {name}
            </button>
          ))}
        </div>
        <p className="label mt-3 text-ink-2">Played as</p>
        <div role="radiogroup" aria-label="Played as" className="mt-1.5 grid grid-cols-3 gap-1.5">
          {COLORS.map(([value, name]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={color === value}
              disabled={value !== "" && !player}
              onClick={() => setColor(value)}
              className={`label rounded-[var(--radius)] border px-1 py-1.5 disabled:opacity-40 ${color === value ? "border-ink bg-ink text-paper" : "border-ink-2 text-ink hover:border-ink"}`}
            >
              {name}
            </button>
          ))}
        </div>
        {player ? null : (
          <p className="mt-2 font-body text-[length:var(--text-sm)] text-ink-2">
            Search a player's name: their wins, losses and colour can then be chosen.
          </p>
        )}

        <h3 className="label mt-8 border-b border-ink pb-2 text-ink-2">Filed between</h3>
        <div className="mt-3 grid grid-cols-[3rem_1fr] items-center gap-x-2 gap-y-2 font-mono text-[length:var(--text-sm)]">
          <label htmlFor="filed-from" className="label text-ink-2">
            From
          </label>
          <input
            id="filed-from"
            type="date"
            value={from}
            max={to || undefined}
            onChange={(e) => setFrom(e.target.value)}
            className="min-w-0 border border-ink-2 bg-paper px-2 py-1.5 text-ink"
          />
          <label htmlFor="filed-to" className="label text-ink-2">
            To
          </label>
          <input
            id="filed-to"
            type="date"
            value={to}
            min={from || undefined}
            onChange={(e) => setTo(e.target.value)}
            className="min-w-0 border border-ink-2 bg-paper px-2 py-1.5 text-ink"
          />
        </div>
        <p className="mt-6 font-body text-[length:var(--text-md)] leading-relaxed text-ink-2">
          Each game is an index card: players and result above the ruled header line, opening and first moves below.
          Click a card to open it in Analysis.
        </p>

        <PopularPanel onOpen={(g) => void navigate(`/analyze?top=${g.db}:${g.id}`)} />

        <ImportPanel onFiled={() => setFiled((n) => n + 1)} onProgress={progressed} suggest={player} />

        <StoragePanel changed={filed + changed} onEmptied={() => setFiled((n) => n + 1)} />
      </aside>
    </div>
  );
}

/** A row of choices under the search box, one of them taken: Source, Speed. */
function Chips<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly (readonly [T, string])[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="mt-3 flex flex-wrap items-center gap-2">
      <span className="label mr-2 w-[4.5rem] text-ink-2">{label}</span>
      {options.map(([v, name]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={`label rounded-[var(--radius)] border px-2.5 py-1.5 ${value === v ? "border-ink bg-ink text-paper" : "border-ink-2 text-ink hover:border-ink"}`}
        >
          {name}
        </button>
      ))}
    </div>
  );
}

/** One game as an index card (board: Card catalogue), with a corner to take it out of the archive. */
function IndexCard({
  game: g,
  onOpen,
  onRemove,
  removing,
}: {
  game: GameSummary;
  onOpen: () => void;
  onRemove: () => void;
  removing: boolean;
}) {
  const ruled = "border-b border-rule px-5 py-2";
  return (
    <div
      className={`group relative transition-opacity duration-200 ${removing ? "pointer-events-none opacity-50" : ""}`}
      aria-busy={removing}
    >
      <button
        type="button"
        onClick={onOpen}
        aria-label={`${g.white} against ${g.black}, ${resultLabel(g.result)}${g.opening ? `, ${g.opening}` : ""}. Open in Analysis`}
        className="group block w-full border border-ink bg-paper text-left transition-colors duration-150 hover:bg-paper-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      >
        <div className="flex items-baseline justify-between gap-3 px-5 pt-3.5 pb-2.5">
          <span
            title={`${g.white} – ${g.black}`}
            className="min-w-0 truncate font-label text-[length:var(--text-md)] font-semibold text-ink"
          >
            {g.white} – {g.black}
          </span>
          <span className="shrink-0 font-label text-[length:var(--text-md)] font-semibold tabular-nums">
            {resultLabel(g.result)}
          </span>
        </div>
        <div className="rule-double" />
        <p className={`${ruled} label text-ink-2`}>
          {g.eco ? `${g.eco} · ` : ""}
          {cardDate(g.played_at)}
        </p>
        <p className={`${ruled} truncate font-label text-[length:var(--text-md)] text-ink`}>
          {g.opening ?? "Opening not named"}
        </p>
        <p className={`${ruled} truncate font-mono text-[length:var(--text-sm)] text-ink-2`}>{g.first_moves || "—"}</p>
        <p className={`${ruled} font-mono text-[length:var(--text-sm)] text-ink-2`}>
          {movesLabel(g.ply_count)}
          {g.speed ? ` · ${SPEED_NAMES[g.speed]}` : ""}
        </p>
        <p className={`${ruled} h-9 font-mono text-[length:var(--text-sm)] text-ink-2 tabular-nums`}>{ratingsLabel(g)}</p>
        <div className="flex justify-center py-3">
          <span aria-hidden className="size-3.5 rounded-full border border-ink-2" />
        </div>
      </button>
      {removing ? (
        <span className="label absolute right-2 bottom-2 bg-ink px-2 py-1 text-paper" role="status">
          Removing…
        </span>
      ) : (
        <ConfirmButton
          onConfirm={onRemove}
          label={`Remove ${g.white} – ${g.black} from the archive`}
          armedLabel="Remove?"
          className="absolute right-2 bottom-2 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 data-[armed=true]:opacity-100"
        >
          <X aria-hidden className="size-4" strokeWidth={1.75} />
        </ConfirmButton>
      )}
    </div>
  );
}

function PlayerPanel({ player, filed, onDeleted }: { player?: string; filed: number; onDeleted: () => void }) {
  // The record answers one player at one moment of the archive; another shows as loading.
  const asked = `${player}#${filed}`;
  const [answer, setAnswer] = useState<{ asked: string; stats: PlayerStats }>();
  const stats = answer?.asked === asked ? answer.stats : undefined;
  useEffect(() => {
    if (!player) return;
    let live = true;
    games
      .stats(player)
      .then((s) => live && setAnswer({ asked: `${player}#${filed}`, stats: s }))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [player, filed]);

  // A FIDE player's card (title, federation, the photo's credit), when their games name them.
  const fideId = stats?.fide_id ?? undefined;
  const [fide, setFide] = useState<FidePlayer>();
  useEffect(() => {
    if (!fideId) return;
    let live = true;
    games
      .fide(fideId)
      .then((p) => live && setFide(p))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [fideId]);
  const card = fide && fide.id === fideId ? fide : undefined;
  const picture = fideId
    ? card?.photo
      ? { fide: fideId, size: "medium" as const }
      : undefined
    : stats?.chesscom
      ? { chesscom: stats.chesscom }
      : undefined;

  const [deleted, setDeleted] = useState<string>();
  const [asking, setAsking] = useState(false);
  async function deleteTheirs(name: string) {
    try {
      const n = await games.removePlayer(name);
      setDeleted(`${n} ${n === 1 ? "game" : "games"} of ${name} deleted.`);
      onDeleted();
    } catch (e) {
      throw new Error(say(toApiError(e)), { cause: e });
    }
  }

  return (
    <>
      <h3 className="label border-b border-ink pb-2 text-ink-2">Player</h3>
      <div className="mt-3 border-[3px] border-double border-ink p-1">
        <div className="border border-ink px-4 py-3">
          {player ? (
            <div className="flex items-start gap-3">
              {stats && stats.games > 0 ? <PlayerPhoto name={stats.player} of={picture} className="size-16" /> : null}
              <div className="min-w-0">
                <p className="font-masthead text-[length:var(--text-xl)] leading-tight font-bold [overflow-wrap:anywhere]">
                  {card ? fideName(card.name) : (stats?.player ?? player)}
                </p>
                <p className="mt-1 font-mono text-[length:var(--text-sm)] text-ink-2">
                  {stats
                    ? [
                        card?.title,
                        card?.federation,
                        `${stats.games} ${stats.games === 1 ? "game" : "games"}`,
                        stats.rating ? String(stats.rating) : undefined,
                      ]
                        .filter(Boolean)
                        .join(" · ")
                    : "…"}
                </p>
              </div>
            </div>
          ) : (
            <p className="font-body text-[length:var(--text-md)] text-ink-2">Search a name to see a player's record.</p>
          )}
        </div>
      </div>
      {card?.photo?.credit && picture && "fide" in picture ? (
        <p className="mt-1.5 font-mono text-[length:var(--text-xs)] text-ink-2">
          Photo: {creditLine(card.photo.credit)}
        </p>
      ) : null}
      {stats && stats.games > 0 ? (
        <table className="mt-4 w-full font-mono text-[length:var(--text-sm)]">
          <caption className="sr-only">Results by colour</caption>
          <thead>
            <tr className="label text-ink-2">
              <th className="py-1 text-left font-normal">As</th>
              <th className="py-1 text-right font-normal">W</th>
              <th className="py-1 text-right font-normal">D</th>
              <th className="py-1 text-right font-normal">L</th>
            </tr>
          </thead>
          <tbody>
            {(
              [
                ["White", stats.as_white],
                ["Black", stats.as_black],
              ] as const
            ).map(([side, r]) => (
              <tr key={side} className="border-t border-rule">
                <td className="py-1.5">{side}</td>
                <td className="py-1.5 text-right tabular-nums">{r.wins}</td>
                <td className="py-1.5 text-right tabular-nums">{r.draws}</td>
                <td className="py-1.5 text-right tabular-nums">{r.losses}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {stats && stats.openings.length > 0 ? (
        <>
          <h4 className="label mt-5 text-ink-2">Openings played most</h4>
          <ul className="mt-1">
            {stats.openings.map((o) => (
              <li key={`${o.eco}-${o.opening}`} className="flex justify-between gap-3 border-b border-rule py-1.5">
                <span className="min-w-0 truncate font-label text-[length:var(--text-sm)]">
                  {o.eco ? <span className="font-mono text-ink-2">{o.eco} </span> : null}
                  {o.opening ?? "Not named"}
                </span>
                <span className="shrink-0 font-mono text-[length:var(--text-sm)] text-ink-2 tabular-nums">
                  {o.wins}/{o.draws}/{o.losses}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {stats && stats.games > 0 ? (
        <div className="mt-4">
          <button
            type="button"
            onClick={() => setAsking(true)}
            className="label text-ink-2 underline-offset-4 hover:text-ink hover:underline"
          >
            Delete {stats.player}'s games…
          </button>
          <ConfirmDialog
            open={asking}
            title={`Delete ${stats.player}'s games?`}
            action={`Delete ${stats.games} ${stats.games === 1 ? "game" : "games"}`}
            busyLabel={`Deleting ${stats.games} ${stats.games === 1 ? "game" : "games"}…`}
            onConfirm={() => deleteTheirs(stats.player)}
            onClose={() => setAsking(false)}
          >
            <p>
              All {stats.games} of {stats.player}'s games in your archive, as White and as Black, are deleted, and leave
              My games in the Explorer. Nothing changes on Lichess or Chess.com: you can import them again.
            </p>
          </ConfirmDialog>
        </div>
      ) : null}
      {deleted ? (
        <p className="mt-2 font-body text-[length:var(--text-sm)] text-ink-2" role="status">
          {deleted}
        </p>
      ) : null}
    </>
  );
}

/**
 * Where the archive lives and what it takes: games are kept on the server under the account,
 * not on this computer; a few kilobytes each. Everything can be deleted at once.
 */
function StoragePanel({ changed, onEmptied }: { changed: number; onEmptied: () => void }) {
  const [size, setSize] = useState<{ asked: number; storage: Storage }>();
  const [line, setLine] = useState<string>();
  useEffect(() => {
    let live = true;
    games
      .storage()
      .then((st) => live && setSize({ asked: changed, storage: st }))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [changed]);
  const st = size?.storage;

  const [asking, setAsking] = useState(false);
  async function deleteAll() {
    try {
      const n = await games.removeAll();
      setLine(`${n} ${n === 1 ? "game" : "games"} deleted. The archive is empty.`);
      onEmptied();
    } catch (e) {
      throw new Error(say(toApiError(e)), { cause: e });
    }
  }

  return (
    <section aria-labelledby="archive-size" className="mt-10">
      <h3 id="archive-size" className="label border-b border-ink pb-2 text-ink-2">
        Your archive
      </h3>
      <p className="mt-3 font-body text-[length:var(--text-md)] text-ink-2">
        {st
          ? `${st.games} ${st.games === 1 ? "game" : "games"}, ${sizeLabel(st.bytes)} on the server. Nothing is stored on this computer.`
          : "Kept on the server, under your account. Nothing is stored on this computer."}
      </p>
      {st && st.games > 0 ? (
        <>
          <button
            type="button"
            onClick={() => {
              setLine(undefined);
              setAsking(true);
            }}
            className="label mt-3 text-ink-2 underline-offset-4 hover:text-ink hover:underline"
          >
            Empty the archive…
          </button>
          <ConfirmDialog
            open={asking}
            title="Empty the archive?"
            action={`Delete all ${st.games} games`}
            busyLabel={`Deleting ${st.games} games…`}
            onConfirm={deleteAll}
            onClose={() => setAsking(false)}
          >
            <p>
              Every game in your archive ({st.games}, {sizeLabel(st.bytes)}) is deleted, and My games in the Explorer
              starts again from nothing. This cannot be undone.
            </p>
            <p className="mt-2">
              Nothing changes on Lichess or Chess.com: you can import your games again at any time.
            </p>
          </ConfirmDialog>
        </>
      ) : null}
      {line ? (
        <p className="mt-2 font-body text-[length:var(--text-sm)] text-ink-2" role="status">
          {line}
        </p>
      ) : null}
    </section>
  );
}

/** The top games players opened most from the explorer this week. */
function PopularPanel({ onOpen }: { onOpen: (g: PopularGame) => void }) {
  const [items, setItems] = useState<PopularGame[]>();
  useEffect(() => {
    const stop = new AbortController();
    explorer
      .popular(stop.signal)
      .then(setItems)
      .catch(() => setItems([]));
    return () => stop.abort();
  }, []);
  return (
    <section aria-labelledby="popular" className="mt-10">
      <h3 id="popular" className="label border-b border-ink pb-2 text-ink-2">
        Popular this week
      </h3>
      {items === undefined ? null : items.length === 0 ? (
        <p className="mt-3 font-body text-[length:var(--text-md)] text-ink-2">
          The masters games players open from the Explorer in Analysis gather here.
        </p>
      ) : (
        <ol>
          {items.map((g, i) => (
            <li key={`${g.db}:${g.id}`} className="border-b border-rule">
              <button
                type="button"
                onClick={() => onOpen(g)}
                className="flex w-full gap-3 py-2 text-left hover:bg-paper-2"
              >
                <span className="numeric w-4 shrink-0 text-ink-2">{i + 1}</span>
                <span className="min-w-0">
                  <span className="block truncate font-label text-[length:var(--text-sm)] text-ink">
                    {g.white} – {g.black}
                  </span>
                  <span className="numeric text-[length:var(--text-xs)] text-ink-2">
                    {resultLabel(g.result)}
                    {g.year ? ` · ${g.year}` : ""} · {g.views} {g.views === 1 ? "player" : "players"}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
