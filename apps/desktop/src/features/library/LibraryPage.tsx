import { X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { Link, useNavigate } from "react-router";
import {
  explorer,
  games,
  type Collection,
  type FidePlayer,
  type GameSummary,
  type PlayerStats,
  type PopularGame,
  type Search,
  type Shelves,
  type Site,
  type Sort,
  type Speed,
  type Storage,
} from "../../api";
import { useSession } from "../../api/auth/session";
import { toApiError } from "../../api/problem";
import { useEdition } from "../../app/edition";
import { settingsDb, useSettings } from "../../db/settings";
import { editionDate } from "../../app/editionDate";
import { Button } from "../../ui/Button";
import { Masthead } from "../../ui/Masthead";
import { PlayerPhoto } from "../../ui/PlayerPhoto";
import { ProgressBar } from "../../ui/ProgressBar";
import { ConfirmButton } from "./ConfirmButton";
import { ConfirmDialog } from "./ConfirmDialog";
import { ImportPanel, useImport, type Importing } from "./ImportPanel";
import { PlayerSearch, type Choice } from "./PlayerSearch";
import { Shelf, type View } from "./Shelf";
import {
  cardDate,
  cardName,
  countLabel,
  creditLine,
  fideName,
  movesLabel,
  ratingsLabel,
  resultLabel,
  say,
  sideOf,
  sinceDay,
  sizeLabel,
  SITE_NAMES,
  SPEED_NAMES,
} from "./format";

const RESULTS = [
  ["", "Any"],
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

const VARIANTS: readonly (readonly [GameSummary["variant"] | "", string])[] = [
  ["", "Any"],
  ["standard", "Standard"],
  ["chess960", "Chess960"],
];

const REVIEWED: readonly (readonly ["" | "yes" | "no", string])[] = [
  ["", "Any"],
  ["yes", "Reviewed"],
  ["no", "Not yet"],
];

const SORTS: readonly (readonly [Sort, string])[] = [
  ["newest", "Newest first"],
  ["oldest", "Oldest first"],
  ["rating", "Highest rated"],
  ["longest", "Longest games"],
  ["shortest", "Shortest games"],
];

/** When the games were played: a span back from today, or two dates chosen. */
const WHEN = [
  ["", "Any time"],
  ["7", "Last 7 days"],
  ["30", "Last 30 days"],
  ["90", "Last 3 months"],
  ["365", "Last 12 months"],
  ["dates", "Between dates…"],
] as const;
type When = (typeof WHEN)[number][0];

const PAGE = 30;

/** Each side's points on an index card, White's then Black's; an unfinished game has none. */
const POINTS: Partial<Record<string, readonly [string, string]>> = {
  "1-0": ["1", "0"],
  "0-1": ["0", "1"],
  "1/2-1/2": ["½", "½"],
};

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
  const myNames = useSettings((s) => s.myNames);
  // The shelf's drawer on show: the player's own games first, when they said which names are theirs.
  const [view, setView] = useState<View>(() => (myNames.length ? { kind: "mine" } : { kind: "all" }));
  // The player whose games the catalogue shows: the player's own name (the one of a site's
  // drawer), a player chosen from the shelf or the search box; an opening of their own too.
  const player =
    view.kind === "mine"
      ? (view.name ?? myNames[0])
      : view.kind === "player"
        ? view.name
        : view.kind === "opening"
          ? myNames[0]
          : undefined;
  const collection = view.kind === "db" ? view.id : undefined;
  const [shelves, setShelves] = useState<Shelves>();
  const [collections, setCollections] = useState<Collection[]>([]);
  const [customGames, setCustomGames] = useState<number>();
  const database = collections.find((c) => c.id === collection);
  const [result, setResult] = useState<ResultFilter>("");
  const [color, setColor] = useState<ColorFilter>("");
  // An opening's code, set from the player card's openings.
  const [eco, setEco] = useState<string>();
  const [source, setSource] = useState<GameSummary["source"] | "">("");
  const [speed, setSpeed] = useState<Speed | "">("");
  const [variant, setVariant] = useState<GameSummary["variant"] | "">("");
  const [reviewed, setReviewed] = useState<"" | "yes" | "no">("");
  const [sort, setSort] = useState<Sort>("newest");
  const [when, setWhen] = useState<When>("");
  const [fromDay, setFromDay] = useState("");
  const [toDay, setToDay] = useState("");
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

  const q = useDebounced(text, 250);
  const search: Search = {
    q: view.kind === "opening" ? `${view.name} ${q}`.trim() : q,
    collection,
    ...(player ? { player, result: result || undefined, color: color || undefined } : {}),
    eco,
    source: source || undefined,
    speed: speed || undefined,
    variant: variant || undefined,
    reviewed: reviewed ? reviewed === "yes" : undefined,
    ...(when === "dates"
      ? { from: fromDay || undefined, to: toDay || undefined }
      : when
        ? { from: sinceDay(Number(when)) }
        : {}),
    sort,
    limit: PAGE,
  };
  const filtered =
    result !== "" ||
    color !== "" ||
    eco !== undefined ||
    source !== "" ||
    speed !== "" ||
    variant !== "" ||
    reviewed !== "" ||
    when !== "" ||
    sort !== "newest";
  function clearFilters() {
    setResult("");
    setColor("");
    setEco(undefined);
    setSource("");
    setSpeed("");
    setVariant("");
    setReviewed("");
    setWhen("");
    setFromDay("");
    setToDay("");
    setSort("newest");
  }
  function showPlayer(name: string | null) {
    open(name === null ? { kind: "all" } : { kind: "player", name });
  }
  /** Opens a drawer of the shelf: its games, with no word or filter left from the last. */
  function open(v: View) {
    setView(v);
    setText("");
    clearFilters();
    if (v.kind === "mine" && v.source) setSource(v.source);
    if (v.kind === "custom") setSource("pgn");
  }
  async function createDatabase(name: string): Promise<string | undefined> {
    try {
      const made = await games.createCollection(name);
      setCollections((list) => [...list, made].sort((a, b) => a.name.localeCompare(b.name)));
      open({ kind: "db", id: made.id });
      return undefined;
    } catch (e) {
      const err = toApiError(e);
      return err.kind === "problem" && err.status === 409 ? "You already have a database of that name." : say(err);
    }
  }
  async function deleteDatabase(id: string): Promise<string | undefined> {
    try {
      await games.removeCollection(id);
      setCollections((list) => list.filter((x) => x.id !== id));
      if (view.kind === "db" && view.id === id) open({ kind: "all" });
      setFiled((n) => n + 1);
      return undefined;
    } catch (e) {
      return say(toApiError(e));
    }
  }
  const key = JSON.stringify(search);
  const asked = `${key}#${filed}`;
  const loading = answered?.search !== asked;
  // A new search, not the same one read again for new games: only then do the cards on show fade
  // and the bar run. Games arriving from an import or a card taken out change nothing on screen
  // until the answer comes.
  const searching = answered?.search.slice(0, answered.search.lastIndexOf("#")) !== key;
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
        setAnswered({ search: asked });
      })
      .catch((e: unknown) => live && setAnswered({ search: asked, error: say(toApiError(e)) }));
    return () => {
      live = false;
    };
    // The search itself is `asked`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked]);

  // The shelf's counts, read again whenever games are filed or taken out.
  const myKey = myNames.join(",");
  useEffect(() => {
    let live = true;
    void Promise.all([
      games.shelves(myKey ? myKey.split(",") : []),
      games.collections(),
      games.search({ source: "pgn", limit: 1 }),
    ])
      .then(([sh, cols, custom]) => {
        if (!live) return;
        setShelves(sh);
        setCollections(cols);
        setCustomGames(custom.total);
      })
      .catch(() => {
        // The catalogue says what went wrong; the shelf keeps its last counts.
      });
    return () => {
      live = false;
    };
  }, [filed, changed, myKey]);

  useEffect(() => {
    onCount(searching ? "" : `${total.toLocaleString("en-GB")} ${total === 1 ? "card" : "cards"}`);
  }, [total, searching, onCount]);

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

  // While an import runs, the catalogue shows its games as they arrive, at most every 3 seconds;
  // not once more cards than the first page are on show, so reading on is never cut short.
  const lastRefresh = useRef(0);
  const shownCount = useRef(0);
  useEffect(() => {
    shownCount.current = items.length;
  }, [items.length]);
  const progressed = useCallback(() => {
    if (Date.now() - lastRefresh.current < 3000 || shownCount.current > PAGE) return;
    lastRefresh.current = Date.now();
    setFiled((n) => n + 1);
  }, []);
  const imports = useImport({ onFiled: () => setFiled((n) => n + 1), onProgress: progressed });

  function choose(c: Choice) {
    switch (c.kind) {
      case "archive":
        showPlayer(c.name);
        return;
      case "fide":
        // Broadcasts name players as FIDE writes them: "Carlsen, Magnus".
        showPlayer(c.player.name);
        imports.prefill({ site: "otb", player: c.player });
        return;
      case "account":
        showPlayer(c.account.username);
        imports.prefill({ site: c.account.site, username: c.account.username });
        return;
    }
  }

  useEffect(() => {
    const el = end.current;
    if (!el || !next) return;
    const seen = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && void more());
    seen.observe(el);
    return () => seen.disconnect();
  }, [next, more]);

  return (
    // Wide: shelf, catalogue, import. Narrower, the import goes under the shelf so the catalogue
    // keeps its width; narrow, one column.
    <div className="grid grid-cols-[12.5rem_minmax(0,1fr)_18rem] gap-8 py-8 max-[1599px]:grid-cols-[15rem_minmax(0,1fr)] max-[1599px]:grid-rows-[auto_1fr] max-[899px]:grid-cols-1 max-[899px]:grid-rows-none">
      <aside className="border-r border-rule pr-5 max-[899px]:border-r-0 max-[899px]:pr-0">
        <div>
          <Shelf
            shelves={shelves}
            customGames={customGames}
            collections={collections}
            hasNames={myNames.length > 0}
            view={view}
            onView={open}
            onCreate={createDatabase}
            onDelete={deleteDatabase}
          />
        </div>
      </aside>
      <section
        aria-label="Search the archive"
        className="min-w-0 max-[1599px]:col-start-2 max-[1599px]:row-span-2 max-[1599px]:row-start-1 max-[899px]:col-start-1 max-[899px]:row-span-1 max-[899px]:row-start-auto"
      >
        <PlayerSearch
          text={text}
          onText={setText}
          player={player}
          onClearPlayer={() => showPlayer(null)}
          onChoose={choose}
          mine={myNames}
          within={database?.name}
        />

        {database ? (
          <DatabaseCard
            database={database}
            imports={imports}
            onRenamed={(c) => setCollections((list) => list.map((x) => (x.id === c.id ? c : x)))}
            onDelete={() => deleteDatabase(database.id)}
          />
        ) : null}

        {player && (view.kind === "mine" || view.kind === "player") ? (
          <PlayerPanel
            player={player}
            filed={filed + changed}
            onLichess={items.some((g) => g.source === "lichess")}
            updating={imports.busy}
            onUpdate={(site, username) => void imports.start(site, username)}
            onOpening={(side, o) => {
              setColor(side);
              setResult("");
              if (o.eco) setEco(o.eco);
              else if (o.opening) setText(o.opening);
            }}
            onDeleted={() => {
              showPlayer(null);
              setFiled((n) => n + 1);
            }}
          />
        ) : null}

        <div role="radiogroup" aria-label="Speed" className="mt-5 flex flex-wrap items-center gap-2">
          <span className="label mr-2 text-ink-2">Speed</span>
          {SPEEDS.map(([v, name]) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={speed === v}
              onClick={() => setSpeed(v)}
              className={`label rounded-[var(--radius)] border px-2.5 py-1 ${speed === v ? "border-ink bg-ink text-paper" : "border-ink-2 text-ink hover:border-ink"}`}
            >
              {name}
            </button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-3">
          {player ? (
            <>
              <Pick label="Played as" value={color} options={COLORS} onChange={setColor} />
              <Pick label="Result" value={result} options={RESULTS} onChange={setResult} />
            </>
          ) : null}
          <Pick label="Source" value={source} options={SOURCES} onChange={setSource} />
          <Pick label="Variant" value={variant} options={VARIANTS} onChange={setVariant} />
          <Pick label="Review" value={reviewed} options={REVIEWED} onChange={setReviewed} />
          <Pick label="Played" value={when} options={WHEN} onChange={setWhen} />
          {when === "dates" ? (
            <span className="flex items-center gap-2">
              <input
                type="date"
                aria-label="Played on or after"
                value={fromDay}
                max={toDay || undefined}
                onChange={(e) => setFromDay(e.target.value)}
                className="rounded-[var(--radius)] border border-ink-2 bg-paper px-2 py-1 font-mono text-[length:var(--text-sm)] text-ink focus:border-ink focus:outline-none"
              />
              <span className="font-mono text-[length:var(--text-sm)] text-ink-2">to</span>
              <input
                type="date"
                aria-label="Played on or before"
                value={toDay}
                min={fromDay || undefined}
                onChange={(e) => setToDay(e.target.value)}
                className="rounded-[var(--radius)] border border-ink-2 bg-paper px-2 py-1 font-mono text-[length:var(--text-sm)] text-ink focus:border-ink focus:outline-none"
              />
            </span>
          ) : null}
          {eco ? (
            <button
              type="button"
              onClick={() => setEco(undefined)}
              aria-label={`Any opening, not only ${eco}`}
              className="label flex items-center gap-1.5 border border-ink bg-ink py-1 pr-1 pl-2.5 text-paper"
            >
              {eco}
              <X aria-hidden className="size-4" strokeWidth={1.75} />
            </button>
          ) : null}
          {filtered ? (
            <button
              type="button"
              onClick={clearFilters}
              className="label text-ink-2 underline-offset-4 hover:text-ink hover:underline"
            >
              Clear filters
            </button>
          ) : null}
        </div>

        <div className="mt-8 flex items-end justify-between gap-6 border-b border-ink pb-3">
          <h2 className="min-w-0 truncate font-masthead text-[length:var(--text-2xl)] font-bold">
            {titleOf(view, player, database)}
          </h2>
          <div className="flex items-center gap-4">
            <Pick label="Sort" value={sort} options={SORTS} onChange={setSort} />
            <span className="font-mono text-[length:var(--text-sm)] text-ink-2 tabular-nums" role="status">
              {searching ? "Searching…" : countLabel(items.length, total)}
            </span>
          </div>
        </div>
        {/* The catalogue's own bar: a new search being read. The cards on show stay, faded. */}
        <div className="h-0.5">{searching ? <ProgressBar label="Searching the archive" /> : null}</div>

        {error ? <p className="mt-6 font-body text-[length:var(--text-lg)] text-ink">{error}</p> : null}
        {removeError ? (
          <p className="mt-6 font-body text-[length:var(--text-md)] text-ink" role="alert">
            {removeError}
          </p>
        ) : null}
        {!loading && !error && items.length === 0 ? (
          <p className="mt-6 font-body text-[length:var(--text-lg)] text-ink-2">
            {database ? (
              "No games in this database yet. Add a PGN file above, or drop one on the card."
            ) : view.kind === "custom" && !q && !filtered ? (
              "No custom games yet. File a PGN with the panel, or save a game from Analysis."
            ) : imports.busy && player ? (
              `${player}'s games appear here as they are imported.`
            ) : player && !q && !filtered ? (
              `No games of ${player} in the archive yet. Choose how many and which years in Import games, then Import.`
            ) : q || filtered || player ? (
              <>
                No card matches.{" "}
                {filtered ? (
                  <button type="button" onClick={clearFilters} className="text-ink underline underline-offset-4">
                    Clear the filters
                  </button>
                ) : (
                  "Try fewer words."
                )}
              </>
            ) : (
              "The archive is empty. Type your Lichess or Chess.com username in the box above, choose your account, then Import."
            )}
          </p>
        ) : null}

        <ul
          aria-busy={searching}
          className={`mt-6 grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-5 transition-opacity duration-150 ${searching ? "opacity-50" : ""}`}
        >
          {items.map((g) => (
            <li key={g.id} className="[content-visibility:auto] [contain-intrinsic-size:auto_19rem]">
              <IndexCard
                game={g}
                player={player}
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

      <aside className="border-l border-rule pl-7 max-[1599px]:col-start-1 max-[1599px]:row-start-2 max-[1599px]:border-l-0 max-[1599px]:pl-0 max-[899px]:row-start-auto">
        <ImportPanel imports={imports} into={database} />

        <PopularPanel onOpen={(g) => void navigate(`/analyze?top=${g.db}:${g.id}`)} />

        <StoragePanel changed={filed + changed} onEmptied={() => setFiled((n) => n + 1)} />
      </aside>
    </div>
  );
}

/** The catalogue's heading for the drawer on show. */
function titleOf(view: View, player: string | undefined, database: Collection | undefined): string {
  switch (view.kind) {
    case "all":
      return "Every game";
    case "mine":
      return view.source
        ? `My games · ${SITE_NAMES[view.source as Site] ?? "PGN"}`
        : player
          ? "My games"
          : "Every game";
    case "player":
      return `${view.name}'s games`;
    case "opening":
      return view.name;
    case "custom":
      return "Custom games";
    case "db":
      return database?.name ?? "Database";
  }
}

/**
 * A database's card, above its catalogue (as the player card is above a player's): what it
 * holds, and its actions as buttons: add a PGN file (or drop one on the card), rename, delete.
 * A file being filed shows its progress here.
 */
function DatabaseCard({
  database,
  imports,
  onRenamed,
  onDelete,
}: {
  database: Collection;
  imports: Importing;
  onRenamed: (c: Collection) => void;
  /** Deletes the database; what went wrong, if anything. */
  onDelete: () => Promise<string | undefined>;
}) {
  const [naming, setNaming] = useState<string>();
  const [error, setError] = useState<string>();
  const [over, setOver] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const into = { id: database.id, name: database.name };
  async function rename() {
    const name = naming?.trim();
    if (!name || name === database.name) return setNaming(undefined);
    try {
      onRenamed(await games.renameCollection(database.id, name));
      setNaming(undefined);
      setError(undefined);
    } catch (e) {
      const err = toApiError(e);
      setError(err.kind === "problem" && err.status === 409 ? "You already have a database of that name." : say(err));
    }
  }
  // One height for every action, whichever component draws it.
  const act = "inline-flex h-9 items-center";
  const field =
    "rounded-[var(--radius)] border border-ink-2 bg-paper px-2 py-1.5 font-body text-[length:var(--text-md)] text-ink focus:border-ink focus:outline-none";
  return (
    <section
      aria-label={`The database ${database.name}`}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const picked = e.dataTransfer.files[0];
        if (picked && !imports.busy) void imports.readFile(picked, into);
      }}
      className={`mt-6 border-[3px] border-double p-4 ${over ? "border-ink bg-paper-2" : "border-ink"}`}
    >
      <p className="label text-[length:var(--text-xs)] text-ink-2">
        Database · {database.games.toLocaleString("en-GB")} {database.games === 1 ? "game" : "games"} · since{" "}
        {new Date(database.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
      </p>
      {naming !== undefined ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void rename();
          }}
          className="mt-3 flex flex-wrap items-center gap-2"
        >
          <input
            autoFocus
            aria-label="The database's new name"
            maxLength={60}
            value={naming}
            onChange={(e) => setNaming(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setNaming(undefined)}
            className={`h-9 min-w-0 flex-1 ${field}`}
          />
          <Button type="submit" variant="primary" className={act}>
            Save
          </Button>
          <Button type="button" variant="ghost" className={act} onClick={() => setNaming(undefined)}>
            Cancel
          </Button>
        </form>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input
            ref={file}
            type="file"
            accept=".pgn,application/x-chess-pgn,text/plain"
            hidden
            onChange={(e: ChangeEvent<HTMLInputElement>) => {
              const picked = e.target.files?.[0];
              e.target.value = "";
              if (picked) void imports.readFile(picked, into);
            }}
          />
          <Button variant="primary" className={act} disabled={imports.busy} onClick={() => file.current?.click()}>
            Add a PGN file
          </Button>
          <Button className={act} onClick={() => setNaming(database.name)}>
            Rename
          </Button>
          <ConfirmButton
            onConfirm={() => void onDelete().then(setError)}
            label={`Delete the database ${database.name} and its games`}
            armedLabel={
              database.games
                ? `Delete ${database.games.toLocaleString("en-GB")} games too? Click again`
                : "Delete it? Click again"
            }
            className={`label ${act} border border-ink-2 px-4 text-[length:var(--text-sm)] text-ink hover:border-ink [&>span]:text-[length:var(--text-sm)]`}
          >
            Delete database
          </ConfirmButton>
        </div>
      )}
      {imports.filing ? (
        <ProgressBar className="mt-4" value={imports.filing.done / imports.filing.total} label="Filing the PGN file" />
      ) : null}
      <p className="mt-3 font-body text-[length:var(--text-sm)] text-ink-2" role="status" aria-live="polite">
        {error ??
          (imports.filing || imports.line?.includes(database.name)
            ? imports.line
            : "Add any database exported as PGN, up to 300 MB: it is filed 2,000 games at a time. Or drop the file on this card.")}
      </p>
    </section>
  );
}

/** One filter as a small menu: Played as, Result, Source, Variant, Played, Sort. */
function Pick<T extends string>({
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
    <label className="flex items-center gap-2">
      <span className="label text-ink-2">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className={`rounded-[var(--radius)] border bg-paper px-2 py-1.5 font-label text-[length:var(--text-sm)] text-ink focus:border-ink focus:outline-none ${value === options[0]?.[0] ? "border-ink-2" : "border-ink font-semibold"}`}
      >
        {options.map(([v, name]) => (
          <option key={v} value={v}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}

/** One game as an index card (board: Card catalogue), with a corner to take it out of the archive. */
function IndexCard({
  game: g,
  player,
  onOpen,
  onRemove,
  removing,
}: {
  game: GameSummary;
  /** The player whose games are shown: the card is written from their side. */
  player?: string;
  onOpen: () => void;
  onRemove: () => void;
  removing: boolean;
}) {
  const ruled = "border-b border-rule px-5 py-2";
  const side = player ? sideOf(g, player) : undefined;
  // Filed by games from review.completed; a review done here before that, from this computer.
  const local = useSettings((s) => s.reviewed[`game:${g.id}`]);
  const accuracy = g.review
    ? { white: g.review.white_accuracy, black: g.review.black_accuracy }
    : local
      ? { white: local.white, black: local.black }
      : undefined;
  return (
    <div
      className={`group relative transition-opacity duration-200 ${removing ? "pointer-events-none opacity-50" : ""}`}
      aria-busy={removing}
    >
      <button
        type="button"
        onClick={onOpen}
        aria-label={`${side ? `${player} ${side.outcome.toLowerCase()} with ${side.color} against ${side.opponent}` : `${g.white} against ${g.black}, ${resultLabel(g.result)}`}${g.opening ? `, ${g.opening}` : ""}. Open in Analysis`}
        className="group block w-full border border-ink bg-paper text-left transition-colors duration-150 hover:bg-paper-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      >
        {/* White and Black each on a line of their own with their points, as chess sites list
            games, so a long name never hides the other; a player's own line is the quieter one. */}
        <div
          title={`${g.white} – ${g.black}`}
          className="px-5 pt-3 pb-2.5 font-label text-[length:var(--text-md)] leading-snug"
        >
          {(
            [
              ["White", g.white, 0],
              ["Black", g.black, 1],
            ] as const
          ).map(([color, name, i]) => (
            <p
              key={color}
              className={`flex items-center gap-2 ${side?.color === color ? "text-ink-2" : "font-semibold text-ink"}`}
            >
              <span
                aria-hidden
                className={`size-2.5 shrink-0 border border-ink ${color === "White" ? "bg-[var(--board-light)]" : "bg-[var(--board-ink)]"}`}
              />
              <span className="min-w-0 flex-1 truncate">{cardName(name)}</span>
              <span className="shrink-0 tabular-nums">{POINTS[g.result]?.[i]}</span>
            </p>
          ))}
        </div>
        <div className="rule-double" />
        <p className={`${ruled} label text-ink-2`}>
          {g.eco ? `${g.eco} · ` : ""}
          {cardDate(g.played_at)}
          {side ? ` · ${side.color} · ${side.outcome}` : ""}
        </p>
        <p className={`${ruled} truncate font-label text-[length:var(--text-md)] text-ink`}>
          {g.variant === "chess960" ? "Chess960" : (g.opening ?? "Opening not named")}
        </p>
        <p className={`${ruled} truncate font-mono text-[length:var(--text-sm)] text-ink-2`}>{g.first_moves || "—"}</p>
        <p className={`${ruled} font-mono text-[length:var(--text-sm)] text-ink-2`}>
          {movesLabel(g.ply_count)}
          {g.speed ? ` · ${SPEED_NAMES[g.speed]}` : ""}
        </p>
        <p className={`${ruled} h-9 font-mono text-[length:var(--text-sm)] text-ink-2 tabular-nums`}>
          {side ? side.ratings : ratingsLabel(g)}
        </p>
        <p className={`${ruled} h-9 font-mono text-[length:var(--text-sm)] tabular-nums`}>
          {accuracy ? (
            <span className="text-ink" title="Accuracy, White · Black">
              <span className="label mr-2 text-ink-2">Accuracy</span>
              {accuracy.white?.toFixed(1) ?? "—"} · {accuracy.black?.toFixed(1) ?? "—"}
            </span>
          ) : (
            <span className="label text-ink-2">Not reviewed</span>
          )}
        </p>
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

type Opening = PlayerStats["openings"][number];

/**
 * The player whose games are shown, above their cards: photo, record by colour, and the openings
 * they play with White and with Black (to prepare against them: a click shows those games).
 * Their newest games can be fetched from where they came from; one's own names are marked
 * "This is me", and the Library opens on them.
 */
function PlayerPanel({
  player,
  filed,
  onLichess,
  updating,
  onUpdate,
  onOpening,
  onDeleted,
}: {
  player: string;
  filed: number;
  /** Some of the games on show came from Lichess: the name is a Lichess username. */
  onLichess: boolean;
  updating: boolean;
  onUpdate: (site: Site, username: string) => void;
  onOpening: (side: "white" | "black", o: Opening) => void;
  onDeleted: () => void;
}) {
  // The record answers one player; read again as games arrive, the last answer stays on show
  // (no flash of "…"), and only another player shows as loading.
  const [answer, setAnswer] = useState<{ player: string; stats: PlayerStats }>();
  const record = answer?.player === player ? answer.stats : undefined;
  useEffect(() => {
    let live = true;
    games
      .stats(player)
      .then((s) => live && setAnswer({ player, stats: s }))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [player, filed]);

  // A FIDE player's card (title, federation, the photo's credit), when their games name them;
  // `player` is left out when it could not be read.
  const fideId = record?.fide_id ?? undefined;
  const [fide, setFide] = useState<{ id: string; player?: FidePlayer }>();
  useEffect(() => {
    if (!fideId) return;
    let live = true;
    games
      .fide(fideId)
      .then((p) => live && setFide({ id: fideId, player: p }))
      .catch(() => live && setFide({ id: fideId }));
    return () => {
      live = false;
    };
  }, [fideId]);
  const card = fide?.id === fideId ? fide?.player : undefined;
  // The panel fills in once, record and FIDE card together, not name, title and table by turns.
  const stats = record && (!fideId || fide?.id === fideId) ? record : undefined;
  const picture = fideId
    ? card?.photo
      ? { fide: fideId, size: "medium" as const }
      : undefined
    : stats?.chesscom
      ? { chesscom: stats.chesscom }
      : undefined;

  // Where new games come from: the Chess.com account, the FIDE player, or the Lichess username.
  const from: { site: Site; username: string } | undefined = stats?.chesscom
    ? { site: "chesscom", username: stats.chesscom }
    : fideId
      ? { site: "otb", username: fideId }
      : stats && onLichess
        ? { site: "lichess", username: stats.player }
        : undefined;

  const me = useSettings((s) => s.myNames.some((n) => n.toLowerCase() === player.toLowerCase()));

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

  const some = stats !== undefined && stats.games > 0;
  const action = "label text-ink-2 underline-offset-4 hover:text-ink hover:underline";
  return (
    <section aria-label={`${player}'s record`} className="mt-6 border-[3px] border-double border-ink p-1">
      <div className="border border-ink px-5 py-4">
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,16rem)] gap-x-7 gap-y-3 max-[1100px]:grid-cols-1">
          <div className="min-w-0">
            <div className="flex items-start gap-3">
              <PlayerPhoto name={stats?.player ?? player} of={picture} className="size-16 shrink-0" />
              <div className="min-w-0">
                <p className="font-masthead text-[length:var(--text-xl)] leading-tight font-bold break-words">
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
            {card?.photo?.credit && picture && "fide" in picture ? (
              <p className="mt-1.5 font-mono text-[length:var(--text-xs)] text-ink-2">
                Photo: {creditLine(card.photo.credit)}
              </p>
            ) : null}
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
              <button
                type="button"
                aria-pressed={me}
                onClick={() => settingsDb.setMyName(stats?.player ?? player, !me)}
                title="The Library opens on your own games"
                className={`label rounded-[var(--radius)] border px-2.5 py-1 ${me ? "border-ink bg-ink text-paper" : "border-ink-2 text-ink hover:border-ink"}`}
              >
                {me ? "✓ This is me" : "This is me"}
              </button>
              {some && from ? (
                <button
                  type="button"
                  disabled={updating}
                  onClick={() => onUpdate(from.site, from.username)}
                  className={`${action} disabled:opacity-50`}
                >
                  {updating ? "Importing…" : `Fetch new games from ${SITE_NAMES[from.site]}`}
                </button>
              ) : null}
              {some ? (
                <button type="button" onClick={() => setAsking(true)} className={action}>
                  Delete their games…
                </button>
              ) : null}
            </div>
            {deleted ? (
              <p className="mt-2 font-body text-[length:var(--text-sm)] text-ink-2" role="status">
                {deleted}
              </p>
            ) : null}
          </div>
          <div className="min-w-0">
            {some ? (
              <table className="w-full font-mono text-[length:var(--text-sm)]">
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
                      <td className="py-1">{side}</td>
                      <td className="py-1 text-right tabular-nums">{r.wins}</td>
                      <td className="py-1 text-right tabular-nums">{r.draws}</td>
                      <td className="py-1 text-right tabular-nums">{r.losses}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : stats ? (
              <p className="font-body text-[length:var(--text-md)] text-ink-2">
                {updating ? "Their games appear as they are imported." : "No games of theirs in the archive yet."}
              </p>
            ) : null}
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-x-7 gap-y-4 max-[900px]:grid-cols-1">
          {(
            [
              ["white", "With White", stats?.openings_white],
              ["black", "With Black", stats?.openings_black],
            ] as const
          ).map(([side, title, list]) => (
            <section key={side} aria-label={`${player}'s openings ${title.toLowerCase()}`} className="min-w-0">
              <h4 className="label flex justify-between border-b border-ink pb-1.5 text-ink-2">
                {title}
                <span aria-hidden>W/D/L</span>
              </h4>
              {list && list.length > 0 ? (
                <ul>
                  {list.map((o) => (
                    <li key={`${o.eco}-${o.opening}`} className="border-b border-rule">
                      <button
                        type="button"
                        onClick={() => onOpening(side, o)}
                        title={`${o.opening ?? "Not named"}: show these games ${title.toLowerCase()}`}
                        className="flex w-full justify-between gap-3 py-1.5 text-left hover:bg-paper-2"
                      >
                        <span className="min-w-0 truncate font-label text-[length:var(--text-sm)]">
                          {o.eco ? <span className="font-mono text-ink-2">{o.eco} </span> : null}
                          {o.opening ?? "Not named"}
                        </span>
                        <span className="shrink-0 font-mono text-[length:var(--text-sm)] text-ink-2 tabular-nums">
                          {o.wins}/{o.draws}/{o.losses}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 font-body text-[length:var(--text-sm)] text-ink-2">
                  {stats ? "No games yet." : "…"}
                </p>
              )}
            </section>
          ))}
        </div>
      </div>
      {stats ? (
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
      ) : null}
    </section>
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
