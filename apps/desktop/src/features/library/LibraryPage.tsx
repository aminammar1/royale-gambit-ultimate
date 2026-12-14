import { ChevronLeft, Download, LayoutGrid, Rows3, X } from "lucide-react";
import { Flag } from "../../ui/Flag";
import { CountryTable, countryName } from "./CountryTable";
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { Link, NavLink, useNavigate, useSearchParams } from "react-router";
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
import { settingsDb, useSettings } from "../../db/settings";
import { Button } from "../../ui/Button";
import { PlayerPhoto } from "../../ui/PlayerPhoto";
import { ProgressBar } from "../../ui/ProgressBar";
import { ConfirmButton } from "./ConfirmButton";
import { ConfirmDialog } from "./ConfirmDialog";
import { ImportPanel, useImport, type Importing } from "./ImportPanel";
import { PlayerSearch, type Choice } from "./PlayerSearch";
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

/** The Library's pages, each its own route (design/newsprint/library-v1.2.png). */
export type Tab = "mine" | "databases" | "players";
const TABS: readonly (readonly [Tab, string, string])[] = [
  ["mine", "/library", "My games"],
  ["databases", "/library/databases", "Databases"],
  ["players", "/library/players", "Players"],
];

/** What the catalogue shows: the player's own games (or every game, before they say which names
 * are theirs), one database, or one player's. */
type View = { kind: "mine" } | { kind: "all" } | { kind: "db"; id: string } | { kind: "player"; name: string };

function useDebounced<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return settled;
}

/**
 * The Library, split as chess sites split it: My games (the player's own history), Databases
 * (PGN collections kept apart) and Players (to prepare against someone), one job a page, with the
 * import in a side panel any page opens. A game opens in Analysis. The archive lives on the
 * server, so it needs an account: a guest's identity is new each time (ADR-09).
 */
export function LibraryPage({ tab }: { tab: Tab }) {
  const status = useSession((s) => s.status);
  const [importOpen, setImportOpen] = useState(false);
  // Bumped when an import or a file adds games, or games are deleted, to search again.
  const [filed, setFiled] = useState(0);
  // While an import runs, the list shows its games as they arrive, at most every 3 seconds; not
  // once more than the first page is on show, so reading on is never cut short.
  const shown = useRef(0);
  const lastRefresh = useRef(0);
  const progressed = useCallback(() => {
    if (Date.now() - lastRefresh.current < 3000 || shown.current > PAGE) return;
    lastRefresh.current = Date.now();
    setFiled((n) => n + 1);
  }, []);
  const imports = useImport({ onFiled: () => setFiled((n) => n + 1), onProgress: progressed });
  const [params] = useSearchParams();
  const db = tab === "databases" ? (params.get("db") ?? undefined) : undefined;
  const player = tab === "players" ? (params.get("player") ?? undefined) : undefined;

  const signedIn = status === "signedIn";
  return (
    <div className="pb-10">
      <header className="pt-7">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="label text-ink-2">Library</p>
            <h1 className="mt-0.5 font-masthead text-[2.5rem] leading-[1.05] font-black">The archive</h1>
          </div>
          {signedIn ? (
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              aria-haspopup="dialog"
              className="label inline-flex h-[2.375rem] items-center gap-2 rounded-[var(--radius)] bg-ink px-4 font-semibold text-paper hover:opacity-90"
            >
              <Download aria-hidden size={16} strokeWidth={1.8} />
              {imports.busy ? "Importing…" : "Import games"}
            </button>
          ) : null}
        </div>
        <nav aria-label="Library" className="mt-4 flex gap-6 border-b border-rule">
          {TABS.map(([t, path, label]) => (
            <NavLink
              key={t}
              to={path}
              end
              className={({ isActive }) =>
                `-mb-px inline-flex h-10 items-center border-b-2 px-0.5 font-label text-[length:var(--text-sm)] font-medium transition-colors duration-150 ${
                  isActive ? "border-ink text-ink" : "border-transparent text-ink-2 hover:text-ink"
                }`
              }
            >
              {label}
            </NavLink>
          ))}
        </nav>
      </header>
      {!signedIn ? (
        <Notice status={status} />
      ) : tab === "databases" && !db ? (
        <DatabaseList filed={filed} onFiled={() => setFiled((n) => n + 1)} imports={imports} />
      ) : tab === "players" && !player ? (
        <PlayerList filed={filed} imports={imports} onImport={() => setImportOpen(true)} />
      ) : (
        <Catalogue
          // A new page starts with no word or filter left from the last.
          key={`${tab}|${db ?? ""}|${player ?? ""}`}
          db={db}
          player={player}
          filed={filed}
          onFiled={() => setFiled((n) => n + 1)}
          shownRef={shown}
          imports={imports}
          onImport={() => setImportOpen(true)}
        />
      )}
      {importOpen ? (
        <ImportDrawer
          imports={imports}
          filed={filed}
          onEmptied={() => setFiled((n) => n + 1)}
          onClose={() => setImportOpen(false)}
        />
      ) : null}
    </div>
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

/**
 * The import as a side panel over the page, from the right: Lichess, Chess.com, over the board or
 * a PGN file, the import under way, and the archive's size. Escape or the scrim closes it; an
 * import goes on when it is closed.
 */
function ImportDrawer({
  imports,
  filed,
  onEmptied,
  onClose,
}: {
  imports: Importing;
  filed: number;
  onEmptied: () => void;
  onClose: () => void;
}) {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      back?.focus();
    };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40">
      <div aria-hidden onClick={onClose} className="absolute inset-0 bg-paper/70" />
      <aside
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label="Import games"
        tabIndex={-1}
        className="absolute inset-y-0 right-0 flex w-[min(26rem,100vw)] flex-col overflow-y-auto border-l border-ink bg-paper px-7 pt-7 pb-6 outline-none"
      >
        <div className="flex items-center justify-between">
          <h2 className="font-masthead text-[1.625rem] font-black">Import games</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex size-8 items-center justify-center rounded-[var(--radius)] text-ink hover:bg-ink/[0.045]"
          >
            <X aria-hidden size={18} strokeWidth={1.5} />
          </button>
        </div>
        <div className="mt-4">
          <ImportPanel imports={imports} />
        </div>
        <div className="mt-auto pt-8">
          <StoragePanel changed={filed} onEmptied={onEmptied} />
        </div>
      </aside>
    </div>
  );
}

/** A row's look: one line, ruled, a light fill on hover. */
const ROW = "grid items-center gap-3 border-b border-rule px-4 transition-colors duration-150 hover:bg-ink/[0.045]";
const HEAD = "label grid h-[2.125rem] items-center gap-3 px-4 text-[0.6875rem] text-ink-2";
const SMALL_BOX =
  "rounded-[var(--radius)] border border-rule bg-paper px-2 font-label text-[length:var(--text-sm)] text-ink focus:border-ink focus:outline-none";

/** The databases (PGN collections kept apart from the archive), to open one, make one or file a PGN. */
function DatabaseList({ filed, onFiled, imports }: { filed: number; onFiled: () => void; imports: Importing }) {
  const navigate = useNavigate();
  const [list, setList] = useState<Collection[]>();
  const [text, setText] = useState("");
  const [naming, setNaming] = useState<string>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    let live = true;
    games
      .collections()
      .then((c) => live && setList(c))
      .catch((e: unknown) => live && setError(say(toApiError(e))));
    return () => {
      live = false;
    };
  }, [filed]);
  async function create(e: React.FormEvent) {
    e.preventDefault();
    const name = naming?.trim();
    if (!name) return setNaming(undefined);
    try {
      const made = await games.createCollection(name);
      onFiled();
      void navigate(`/library/databases?db=${made.id}`);
    } catch (err) {
      const a = toApiError(err);
      setError(a.kind === "problem" && a.status === 409 ? "You already have a database of that name." : say(a));
    }
  }
  const q = text.trim().toLowerCase();
  const shown = (list ?? []).filter((c) => c.name.toLowerCase().includes(q));
  const total = (list ?? []).reduce((n, c) => n + c.games, 0);
  const cols = "grid-cols-[minmax(0,3fr)_7.5rem_7.5rem_6rem]";
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 py-3.5">
        <SearchBox value={text} onChange={setText} label="Find a database" placeholder="Find a database by name" />
        {naming === undefined ? (
          <button type="button" onClick={() => setNaming("")} className={`${CHIP} border-rule`}>
            + New database
          </button>
        ) : (
          <form onSubmit={(e) => void create(e)} className="flex items-center gap-2">
            <input
              autoFocus
              aria-label="The new database's name"
              maxLength={60}
              value={naming}
              onChange={(e) => setNaming(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && setNaming(undefined)}
              placeholder="Name it"
              className={`h-8 w-56 ${SMALL_BOX} border-ink font-body`}
            />
            <Button type="submit" variant="primary" className="inline-flex h-8 items-center">
              Create
            </Button>
          </form>
        )}
        <span className="numeric ml-auto text-[length:var(--text-sm)] text-ink-2" role="status">
          {list
            ? `${list.length} ${list.length === 1 ? "database" : "databases"} · ${total.toLocaleString("en-GB")} games`
            : ""}
        </span>
      </div>
      {error ? (
        <p className="pb-3 font-body text-[length:var(--text-md)] text-ink" role="alert">
          {error}
        </p>
      ) : null}
      {imports.filing ? (
        <div className="pb-3">
          <ProgressBar value={imports.filing.done / imports.filing.total} label="Filing the PGN file" />
          <p className="numeric mt-1.5 text-[length:var(--text-xs)] text-ink-2">{imports.line}</p>
        </div>
      ) : null}
      <div className={`${HEAD} ${cols}`}>
        <span>Database</span>
        <span>Games</span>
        <span>Since</span>
        <span />
      </div>
      {list && list.length === 0 ? (
        <p className="mt-4 max-w-[40rem] font-body text-[length:var(--text-lg)] text-ink-2">
          No databases yet. A database keeps a collection apart from your own games: a repertoire, a tournament, a
          course. Make one, then add a PGN file to it.
        </p>
      ) : null}
      <ul>
        {shown.map((c) => (
          <li key={c.id}>
            <Link to={`/library/databases?db=${c.id}`} className={`${ROW} ${cols} h-12`}>
              <span className="min-w-0 truncate font-masthead text-[length:var(--text-md)] font-bold">{c.name}</span>
              <span className="numeric text-[length:var(--text-sm)] text-ink">{c.games.toLocaleString("en-GB")}</span>
              <span className="numeric text-[length:var(--text-sm)] text-ink-2">
                {new Date(c.created_at).toLocaleDateString("en-GB", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })}
              </span>
              <span className="numeric text-right text-[length:var(--text-sm)] text-ink-2">Open ›</span>
            </Link>
          </li>
        ))}
      </ul>
      <PopularPanel onOpen={(g) => void navigate(`/analyze?top=${g.db}:${g.id}`)} />
    </>
  );
}

/** The players filed most, to open one's games and record; the search finds anyone else. */
function PlayerList({ filed, imports, onImport }: { filed: number; imports: Importing; onImport: () => void }) {
  const navigate = useNavigate();
  const myNames = useSettings((s) => s.myNames);
  const [shelves, setShelves] = useState<Shelves>();
  const [text, setText] = useState("");
  const [country, setCountry] = useState("");
  const myKey = myNames.join(",");
  useEffect(() => {
    let live = true;
    games
      .shelves(myKey ? myKey.split(",") : [], country || undefined)
      .then((s) => live && setShelves(s))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [filed, myKey, country]);
  const show = (name: string) => void navigate(`/library/players?player=${encodeURIComponent(name)}`);
  const choose = useChoose(imports, onImport);
  // One's own names first, then the players with the most games.
  const mine = new Map<string, number>();
  for (const m of shelves?.mine ?? []) mine.set(m.name, (mine.get(m.name) ?? 0) + m.games);
  // One's own names stay out of a country's list: the filter is to find others.
  const rows = [
    ...(country ? [] : [...mine].map(([name, n]) => ({ name, games: n, country: null, me: true }))),
    ...(shelves?.players ?? []).map((p) => ({ ...p, me: false })),
  ];
  const cols = "grid-cols-[minmax(0,2fr)_minmax(0,10rem)_6rem_minmax(0,1fr)]";
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 py-3.5">
        <div className="min-w-0 flex-[1_1_16rem] max-w-[24rem]">
          <PlayerSearch text={text} onText={setText} onClearPlayer={() => undefined} onChoose={choose} mine={myNames} />
        </div>
        {shelves && (shelves.countries.length > 0 || country) ? (
          <label className="flex h-[2.125rem] items-center gap-2 rounded-[var(--radius)] border border-ink px-2.5">
            {country ? <Flag code={country} /> : null}
            <span className="sr-only">Country</span>
            <select
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="bg-transparent font-label text-[length:var(--text-sm)] text-ink outline-none"
            >
              <option value="">Every country</option>
              {(country && !shelves.countries.some((c) => c.country === country)
                ? [{ country, players: 0 }, ...shelves.countries]
                : shelves.countries
              ).map((c) => (
                <option key={c.country} value={c.country}>
                  {countryName(c.country)} ({c.players})
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <span className="numeric ml-auto text-[length:var(--text-sm)] text-ink-2" role="status">
          {shelves ? `${rows.length} ${rows.length === 1 ? "player" : "players"}` : ""}
        </span>
      </div>
      <div className={`${HEAD} ${cols}`}>
        <span>Player</span>
        <span>Country</span>
        <span>Games</span>
        <span />
      </div>
      {shelves && rows.length === 0 ? (
        <p className="mt-4 max-w-[40rem] font-body text-[length:var(--text-lg)] text-ink-2">
          {country
            ? `No players from ${countryName(country)} in the archive.`
            : "No players yet. Find one with the box above, a username or a titled player's name, and import their games to prepare against them."}
        </p>
      ) : null}
      <ul>
        {rows.map((p) => (
          <li key={`${p.me ? "me" : "p"}:${p.name}`}>
            <button
              type="button"
              onClick={() => show(p.name)}
              className={`${ROW} ${cols} h-[3.25rem] w-full text-left`}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <PlayerPhoto name={p.name} className="size-8 shrink-0" />
                <span className="truncate font-masthead text-[length:var(--text-md)] font-bold">
                  {p.name}
                  {p.me ? (
                    <span className="ml-2 font-label text-[length:var(--text-xs)] font-medium text-ink-2">(you)</span>
                  ) : null}
                </span>
              </span>
              <span className="flex min-w-0 items-center gap-2 font-label text-[length:var(--text-sm)] text-ink-2">
                {p.country ? (
                  <>
                    <Flag code={p.country} />
                    <span className="truncate">{countryName(p.country)}</span>
                  </>
                ) : null}
              </span>
              <span className="numeric text-[length:var(--text-sm)] text-ink">{p.games.toLocaleString("en-GB")}</span>
              <span className="numeric text-right text-[length:var(--text-sm)] text-ink-2">Record and games ›</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

/** A suggestion chosen in the search box: a player in the archive opens on the Players page; an
 * account or a FIDE player also fills the import, which opens. */
function useChoose(imports: Importing, onImport: () => void) {
  const navigate = useNavigate();
  return (c: Choice) => {
    const show = (name: string) => void navigate(`/library/players?player=${encodeURIComponent(name)}`);
    switch (c.kind) {
      case "archive":
        if (c.mine) void navigate("/library");
        else show(c.name);
        return;
      case "fide":
        // Broadcasts name players as FIDE writes them: "Carlsen, Magnus".
        show(c.player.name);
        imports.prefill({ site: "otb", player: c.player });
        onImport();
        return;
      case "account":
        show(c.account.username);
        imports.prefill({ site: c.account.site, username: c.account.username });
        onImport();
        return;
    }
  };
}

const CHIP =
  "inline-flex h-8 items-center gap-1.5 rounded-[var(--radius)] border bg-transparent px-2.5 font-label text-[length:var(--text-sm)] font-medium text-ink hover:border-ink";

function SearchBox({
  value,
  onChange,
  label,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  placeholder: string;
}) {
  return (
    <label className="flex h-[2.125rem] max-w-[24rem] min-w-0 flex-[1_1_16rem] items-center gap-2 rounded-[var(--radius)] border border-ink px-2.5">
      <span className="sr-only">{label}</span>
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full min-w-0 bg-transparent font-body text-[length:var(--text-md)] text-ink outline-none placeholder:text-ink-2/70"
      />
    </label>
  );
}

/**
 * One list of games: My games, a database's or a player's, with the search box, the filters and
 * the count on one sticky row, as rows (or index cards), more on scroll.
 */
function Catalogue({
  db,
  player: chosen,
  filed,
  onFiled,
  shownRef,
  imports,
  onImport,
}: {
  db?: string;
  player?: string;
  filed: number;
  onFiled: () => void;
  shownRef: React.RefObject<number>;
  imports: Importing;
  onImport: () => void;
}) {
  const navigate = useNavigate();
  const myNames = useSettings((s) => s.myNames);
  const view: View = db
    ? { kind: "db", id: db }
    : chosen
      ? { kind: "player", name: chosen }
      : myNames.length
        ? { kind: "mine" }
        : { kind: "all" };
  const player = view.kind === "mine" ? myNames[0] : view.kind === "player" ? view.name : undefined;
  const [text, setText] = useState("");
  const [database, setDatabase] = useState<Collection>();
  const [result, setResult] = useState<ResultFilter>("");
  const [color, setColor] = useState<ColorFilter>("");
  // An opening's code, set from the player's openings.
  const [eco, setEco] = useState<string>();
  const [source, setSource] = useState<GameSummary["source"] | "">("");
  const [speed, setSpeed] = useState<Speed | "">("");
  const [variant, setVariant] = useState<GameSummary["variant"] | "">("");
  const [reviewed, setReviewed] = useState<"" | "yes" | "no">("");
  const [sort, setSort] = useState<Sort>("newest");
  const [when, setWhen] = useState<When>("");
  const [fromDay, setFromDay] = useState("");
  const [toDay, setToDay] = useState("");
  const [cards, setCards] = useState(false);
  const [items, setItems] = useState<GameSummary[]>([]);
  const [next, setNext] = useState<string>();
  const [total, setTotal] = useState(0);
  // Which search the games on show answer, and what went wrong with it: loading is a search not
  // answered yet.
  const [answered, setAnswered] = useState<{ search: string; error?: string }>();
  // Bumped when a game is taken out: the games on show stay, the counts are read again.
  const [changed, setChanged] = useState(0);

  const q = useDebounced(text, 250);
  const search: Search = {
    q,
    collection: db,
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
  const key = JSON.stringify(search);
  const asked = `${key}#${filed}`;
  const loading = answered?.search !== asked;
  // A new search, not the same one read again for new games: only then do the games on show fade
  // and the bar run. Games arriving from an import or one taken out change nothing on screen until
  // the answer comes.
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

  useEffect(() => {
    if (!db) return;
    let live = true;
    games
      .collections()
      .then((list) => live && setDatabase(list.find((c) => c.id === db)))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [db, filed, changed]);

  useEffect(() => {
    shownRef.current = items.length;
  }, [items.length, shownRef]);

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

  // More games as the list's end scrolls into view.
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = end.current;
    if (!el || !next) return;
    const seen = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && void more());
    seen.observe(el);
    return () => seen.disconnect();
  }, [next, more]);

  // A game taken out goes at once; the player's record is read again.
  const [removeError, setRemoveError] = useState<string>();
  // Games being taken out: shown faded with "Removing…" until the server answers.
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
  const choose = useChoose(imports, onImport);
  const back =
    view.kind === "db" ? (
      <BackLink to="/library/databases">Databases</BackLink>
    ) : view.kind === "player" ? (
      <BackLink to="/library/players">Players</BackLink>
    ) : null;
  const pickClass = (on: boolean) => `${CHIP} ${on ? "border-ink font-semibold" : "border-rule"}`;

  return (
    <>
      {back}
      {database ? (
        <DatabaseCard
          database={database}
          imports={imports}
          onRenamed={setDatabase}
          onDelete={async () => {
            try {
              await games.removeCollection(database.id);
              onFiled();
              void navigate("/library/databases");
              return undefined;
            } catch (e) {
              return say(toApiError(e));
            }
          }}
        />
      ) : null}
      {player && view.kind === "player" ? (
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
            onFiled();
            void navigate("/library/players");
          }}
        />
      ) : player ? (
        <RecordStrip player={player} filed={filed + changed} />
      ) : null}

      {/* One row for the search, the filters and the count, kept in view while the list scrolls. */}
      <div className="sticky top-0 z-10 -mx-1 flex flex-wrap items-center gap-2 bg-paper px-1 py-3.5">
        <div className="max-w-[24rem] min-w-0 flex-[1_1_16rem]">
          <PlayerSearch
            text={text}
            onText={setText}
            player={view.kind === "player" ? player : undefined}
            onClearPlayer={() => void navigate("/library/players")}
            onChoose={choose}
            mine={myNames}
            within={database?.name}
          />
        </div>
        {player ? (
          <>
            <Pick
              label="Result"
              value={result}
              options={RESULTS}
              onChange={setResult}
              className={pickClass(result !== "")}
            />
            <Pick
              label="Colour"
              value={color}
              options={COLORS}
              onChange={setColor}
              className={pickClass(color !== "")}
            />
          </>
        ) : null}
        <Pick label="Speed" value={speed} options={SPEEDS} onChange={setSpeed} className={pickClass(speed !== "")} />
        {view.kind === "db" ? null : (
          <Pick
            label="Source"
            value={source}
            options={SOURCES}
            onChange={setSource}
            className={pickClass(source !== "")}
          />
        )}
        <Pick label="Played" value={when} options={WHEN} onChange={setWhen} className={pickClass(when !== "")} />
        <Pick
          label="Review"
          value={reviewed}
          options={REVIEWED}
          onChange={setReviewed}
          className={pickClass(reviewed !== "")}
        />
        <Pick
          label="Variant"
          value={variant}
          options={VARIANTS}
          onChange={setVariant}
          className={pickClass(variant !== "")}
        />
        <Pick label="Sort" value={sort} options={SORTS} onChange={setSort} className={pickClass(sort !== "newest")} />
        {when === "dates" ? (
          <span className="flex items-center gap-2">
            <input
              type="date"
              aria-label="Played on or after"
              value={fromDay}
              max={toDay || undefined}
              onChange={(e) => setFromDay(e.target.value)}
              className={`h-8 ${SMALL_BOX} font-mono`}
            />
            <span className="font-mono text-[length:var(--text-sm)] text-ink-2">to</span>
            <input
              type="date"
              aria-label="Played on or before"
              value={toDay}
              min={fromDay || undefined}
              onChange={(e) => setToDay(e.target.value)}
              className={`h-8 ${SMALL_BOX} font-mono`}
            />
          </span>
        ) : null}
        {eco ? (
          <button
            type="button"
            onClick={() => setEco(undefined)}
            aria-label={`Any opening, not only ${eco}`}
            className={`${CHIP} border-ink bg-ink text-paper`}
          >
            {eco}
            <X aria-hidden className="size-4" strokeWidth={1.75} />
          </button>
        ) : null}
        {filtered ? (
          <button
            type="button"
            onClick={clearFilters}
            className="label px-1 text-ink-2 underline-offset-4 hover:text-ink hover:underline"
          >
            Clear
          </button>
        ) : null}
        <span className="numeric ml-auto text-[length:var(--text-sm)] text-ink-2 tabular-nums" role="status">
          {searching ? "Searching…" : countLabel(items.length, total)}
        </span>
        <span
          role="group"
          aria-label="Show games as"
          className="inline-flex rounded-[var(--radius)] border border-rule"
        >
          {(
            [
              [false, "Rows", Rows3],
              [true, "Cards", LayoutGrid],
            ] as const
          ).map(([asCards, label, Icon]) => (
            <button
              key={label}
              type="button"
              aria-label={label}
              title={label}
              aria-pressed={cards === asCards}
              onClick={() => setCards(asCards)}
              className={`flex h-[1.875rem] w-8 items-center justify-center ${cards === asCards ? "bg-paper-2 text-ink" : "text-ink-2 hover:text-ink"}`}
            >
              <Icon aria-hidden size={15} strokeWidth={1.5} />
            </button>
          ))}
        </span>
      </div>
      {/* The list's own bar: a new search being read. The games on show stay, faded. */}
      <div className="h-0.5">{searching ? <ProgressBar label="Searching the archive" /> : null}</div>

      {error ? <p className="mt-6 font-body text-[length:var(--text-lg)] text-ink">{error}</p> : null}
      {removeError ? (
        <p className="mt-6 font-body text-[length:var(--text-md)] text-ink" role="alert">
          {removeError}
        </p>
      ) : null}
      {!loading && !error && items.length === 0 ? (
        <p className="mt-6 max-w-[44rem] font-body text-[length:var(--text-lg)] text-ink-2">
          {view.kind === "db" ? (
            "No games in this database yet. Add a PGN file above, or drop one on the card."
          ) : imports.busy && player ? (
            `${player}'s games appear here as they are imported.`
          ) : view.kind === "player" && !q && !filtered ? (
            `No games of ${player} in the archive yet. Import them with Import games.`
          ) : q || filtered ? (
            <>
              No game matches.{" "}
              {filtered ? (
                <button type="button" onClick={clearFilters} className="text-ink underline underline-offset-4">
                  Clear the filters
                </button>
              ) : (
                "Try fewer words."
              )}
            </>
          ) : (
            <>
              No games yet.{" "}
              <button type="button" onClick={onImport} className="text-ink underline underline-offset-4">
                Import your games
              </button>{" "}
              from Lichess, Chess.com or a PGN file.
            </>
          )}
        </p>
      ) : null}
      {view.kind === "all" && items.length > 0 ? (
        <p className="mt-3 font-body text-[length:var(--text-sm)] text-ink-2">
          Every game in the archive. Mark your own name with “This is me” on the Players page, and this page keeps to
          your games.
        </p>
      ) : null}

      {cards ? (
        <ul
          aria-busy={searching}
          className={`mt-4 grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-5 transition-opacity duration-150 ${searching ? "opacity-50" : ""}`}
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
      ) : (
        <GameRows
          items={items}
          player={player}
          searching={searching}
          removing={removing}
          onOpen={(g) => void navigate(`/analyze?game=${g.id}`)}
          onRemove={(g) => void remove(g)}
        />
      )}
      <div ref={end} className="h-8" />
      {next ? (
        <div className="flex justify-center pb-6">
          <Button variant="ghost" onClick={() => void more()}>
            More games
          </Button>
        </div>
      ) : null}
    </>
  );
}

function BackLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="label mt-4 inline-flex items-center gap-1 text-ink-2 hover:text-ink">
      <ChevronLeft aria-hidden size={14} strokeWidth={1.75} />
      {children}
    </Link>
  );
}

/** The player's own record in brief, above My games: name, results as a bar, and the opening
 * played most with each colour. */
function RecordStrip({ player, filed }: { player: string; filed: number }) {
  const [stats, setStats] = useState<PlayerStats>();
  const [countriesOpen, setCountriesOpen] = useState(false);
  useEffect(() => {
    let live = true;
    games
      .stats(player)
      .then((s) => live && setStats(s))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [player, filed]);
  if (!stats || stats.games === 0) return null;
  const w = stats.as_white.wins + stats.as_black.wins;
  const d = stats.as_white.draws + stats.as_black.draws;
  const l = stats.as_white.losses + stats.as_black.losses;
  const all = Math.max(1, w + d + l);
  const top = (list: PlayerStats["openings_white"] | undefined) => {
    const o = list?.[0];
    if (!o) return undefined;
    const n = o.wins + o.draws + o.losses;
    return `${o.opening ?? o.eco ?? "Not named"}, ${Math.round(((o.wins + o.draws / 2) / Math.max(1, n)) * 100)}%`;
  };
  return (
    <section
      aria-label={`${stats.player}'s record`}
      className="mt-4 flex flex-wrap items-center gap-x-7 gap-y-2 rounded-[var(--radius)] bg-paper-2 px-4 py-3"
    >
      <span className="flex items-baseline gap-2.5">
        <span className="font-masthead text-[length:var(--text-lg)] font-bold">{stats.player}</span>
        <span className="numeric text-[length:var(--text-sm)] text-ink-2">
          {stats.games.toLocaleString("en-GB")} {stats.games === 1 ? "game" : "games"}
          {stats.rating ? ` · ${stats.rating}` : ""}
        </span>
      </span>
      <span className="flex items-center gap-2.5">
        <span aria-hidden className="flex h-1.5 w-40">
          <span style={{ width: `${(w / all) * 100}%` }} className="bg-ink" />
          <span style={{ width: `${(d / all) * 100}%` }} className="bg-rule" />
          <span style={{ width: `${(l / all) * 100}%` }} className="bg-ink-2/45" />
        </span>
        <span className="numeric text-[length:var(--text-sm)] text-ink-2">
          {w} W · {d} D · {l} L
        </span>
      </span>
      <span className="numeric min-w-0 truncate text-[length:var(--text-sm)] text-ink-2">
        {[
          top(stats.openings_white) && `White: ${top(stats.openings_white)}`,
          top(stats.openings_black) && `Black: ${top(stats.openings_black)}`,
        ]
          .filter(Boolean)
          .join(" · ")}
      </span>
      {stats.countries[0] || stats.countries_unknown > 0 ? (
        <button
          type="button"
          aria-expanded={countriesOpen}
          onClick={() => setCountriesOpen(!countriesOpen)}
          className="numeric flex items-center gap-2 text-[length:var(--text-sm)] text-ink-2 hover:text-ink"
        >
          {stats.countries[0] ? (
            <>
              <Flag code={stats.countries[0].country} />
              Wins most against {countryName(stats.countries[0].country)}
            </>
          ) : (
            "Against each country"
          )}
          <span aria-hidden>{countriesOpen ? "▴" : "▾"}</span>
        </button>
      ) : null}
      {countriesOpen ? (
        <div className="w-full max-w-[40rem]">
          <CountryTable player={stats.player} countries={stats.countries} unknown={stats.countries_unknown} />
        </div>
      ) : null}
    </section>
  );
}

/** Games as dense one-line rows: from the player's side when one is chosen, else White – Black. */
function GameRows({
  items,
  player,
  searching,
  removing,
  onOpen,
  onRemove,
}: {
  items: readonly GameSummary[];
  player?: string;
  searching: boolean;
  removing: ReadonlySet<string>;
  onOpen: (g: GameSummary) => void;
  onRemove: (g: GameSummary) => void;
}) {
  const reviewed = useSettings((s) => s.reviewed);
  // Source and moves leave first as the window narrows; the opening keeps what is left.
  const cols =
    "grid-cols-[4.5rem_minmax(10rem,1.4fr)_minmax(10rem,2fr)_6.5rem_3.5rem_7.5rem_6rem_4.5rem] max-[1279px]:grid-cols-[4.5rem_minmax(9rem,1.4fr)_minmax(8rem,2fr)_6.5rem_7.5rem_4.5rem] max-[1279px]:[&>*:nth-child(5)]:hidden max-[1279px]:[&>*:nth-child(7)]:hidden";
  if (items.length === 0) return null;
  return (
    <div
      role="table"
      aria-label="Games"
      aria-busy={searching}
      className={`mt-1 transition-opacity duration-150 ${searching ? "opacity-50" : ""}`}
    >
      <div role="row" className={`${HEAD} ${cols}`}>
        {["Result", player ? "Opponent" : "Players", "Opening", "Speed", "Moves", "Accuracy", "Source", "Date"].map(
          (h, i) => (
            <span key={h} role="columnheader" className={i === 7 ? "text-right" : ""}>
              {h}
            </span>
          ),
        )}
      </div>
      {items.map((g) => {
        const side = player ? sideOf(g, player) : undefined;
        const local = reviewed[`game:${g.id}`];
        const acc = g.review
          ? [g.review.white_accuracy, g.review.black_accuracy]
          : local
            ? [local.white, local.black]
            : undefined;
        const mono = "numeric truncate text-[length:var(--text-sm)] text-ink-2";
        const busy = removing.has(g.id);
        return (
          <div
            key={g.id}
            role="row"
            className={`group relative [content-visibility:auto] [contain-intrinsic-size:auto_2.75rem] ${busy ? "pointer-events-none opacity-50" : ""}`}
            aria-busy={busy}
          >
            <button
              type="button"
              onClick={() => onOpen(g)}
              aria-label={`${side ? `${player} ${side.outcome.toLowerCase()} with ${side.color} against ${side.opponent}` : `${g.white} against ${g.black}, ${resultLabel(g.result)}`}${g.opening ? `, ${g.opening}` : ""}. Open in Analysis`}
              className={`${ROW} ${cols} h-11 w-full text-left`}
            >
              <span
                role="cell"
                className={`font-label text-[length:var(--text-sm)] font-semibold ${side?.outcome === "Won" ? "text-ink" : "text-ink-2"}`}
              >
                {side ? side.outcome : resultLabel(g.result)}
              </span>
              <span role="cell" className="flex min-w-0 items-center gap-2.5 font-body text-[length:var(--text-md)]">
                {side ? (
                  <>
                    <span
                      aria-label={`Played ${side.color}`}
                      className={`size-2.5 shrink-0 border border-ink ${side.color === "White" ? "bg-[var(--board-light)]" : "bg-[var(--board-ink)]"}`}
                    />
                    <span className="truncate">{cardName(side.opponent)}</span>
                    <span className={mono}>{(side.color === "White" ? g.black_elo : g.white_elo) ?? ""}</span>
                  </>
                ) : (
                  <span className="truncate" title={`${g.white} – ${g.black} (${ratingsLabel(g)})`}>
                    {cardName(g.white)} – {cardName(g.black)}
                  </span>
                )}
              </span>
              <span role="cell" className="min-w-0 truncate font-body text-[length:var(--text-md)]">
                {g.eco ? <span className="numeric mr-2 text-[length:var(--text-sm)] text-ink-2">{g.eco}</span> : null}
                {g.variant === "chess960" ? "Chess960" : (g.opening ?? "Not named")}
              </span>
              <span role="cell" className={mono}>
                {g.speed ? SPEED_NAMES[g.speed] : "—"}
              </span>
              <span role="cell" className={mono}>
                {Math.ceil(g.ply_count / 2)}
              </span>
              <span
                role="cell"
                className={`${mono} ${acc ? "text-ink" : ""}`}
                title={acc ? "Accuracy, White / Black" : undefined}
              >
                {acc ? `${acc[0]?.toFixed(1) ?? "—"} / ${acc[1]?.toFixed(1) ?? "—"}` : "Not reviewed"}
              </span>
              <span role="cell" className={mono}>
                {g.source === "pgn" ? "PGN file" : SITE_NAMES[g.source as Site]}
              </span>
              <span role="cell" className={`${mono} text-right`}>
                {cardDate(g.played_at)}
              </span>
            </button>
            {busy ? (
              <span
                className="label absolute top-1/2 right-2 -translate-y-1/2 bg-ink px-2 py-1 text-paper"
                role="status"
              >
                Removing…
              </span>
            ) : (
              <ConfirmButton
                onConfirm={() => onRemove(g)}
                label={`Remove ${g.white} – ${g.black} from the archive`}
                armedLabel="Remove?"
                className="absolute top-1/2 right-2 -translate-y-1/2 bg-paper opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 data-[armed=true]:opacity-100"
              >
                <X aria-hidden className="size-4" strokeWidth={1.75} />
              </ConfirmButton>
            )}
          </div>
        );
      })}
    </div>
  );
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

/** One filter as a chip with its menu ("Speed: Blitz"), a native select for the keyboard and
 * screen readers. */
function Pick<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  label: string;
  options: readonly (readonly [T, string])[];
  value: T;
  onChange: (value: T) => void;
  className: string;
}) {
  return (
    <label className={`${className} cursor-pointer focus-within:border-ink`}>
      <span className="font-normal text-ink-2">{label}:</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="cursor-pointer bg-transparent text-ink outline-none [field-sizing:content]"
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
        {some && (stats.countries.length > 0 || stats.countries_unknown > 0) ? (
          <div className="mt-4">
            <CountryTable player={stats.player} countries={stats.countries} unknown={stats.countries_unknown} />
          </div>
        ) : null}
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
