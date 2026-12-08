import { ChevronDown, Database, FileText, Library, Plus, Trash2, UserRound } from "lucide-react";
import { ConfirmButton } from "./ConfirmButton";
import { useState, type FormEvent, type ReactNode } from "react";
import type { Collection, GameSummary, Shelves } from "../../api";

type Source = GameSummary["source"];

/** What the catalogue shows: a drawer of the shelf. */
export type View =
  | { kind: "all" }
  | { kind: "mine"; source?: Source; name?: string }
  | { kind: "player"; name: string }
  | { kind: "opening"; name: string }
  | { kind: "custom" }
  | { kind: "db"; id: string };

export const sameView = (a: View, b: View) => JSON.stringify(a) === JSON.stringify(b);

const MINE: readonly (readonly [Source, string])[] = [
  ["lichess", "Lichess"],
  ["chesscom", "Chess.com"],
  ["otb", "Over the board"],
];

/** A source's count of the player's own games, and the name with most games there. */
export function mineOf(shelves: Shelves | undefined, source: Source): { games: number; name?: string } {
  const rows = (shelves?.mine ?? []).filter((m) => m.source === source);
  return { games: rows.reduce((n, m) => n + m.games, 0), name: rows[0]?.name };
}

const SHOWN = 5;

/**
 * The Library's shelf (Amine, 2026-12-08: organized, not only the search): the archive by drawer,
 * your own games by where they came from, the players and openings filed most, the custom games
 * and the databases kept apart. A drawer opens in the catalogue beside it.
 */
export function Shelf({
  shelves,
  customGames,
  collections,
  hasNames,
  view,
  onView,
  onCreate,
  onDelete,
}: {
  shelves?: Shelves;
  customGames?: number;
  collections: readonly Collection[];
  hasNames: boolean;
  view: View;
  onView: (v: View) => void;
  /** Creates a database; what went wrong, if anything. */
  onCreate: (name: string) => Promise<string | undefined>;
  /** Deletes a database and its games; what went wrong, if anything. */
  onDelete: (id: string) => Promise<string | undefined>;
}) {
  const [naming, setNaming] = useState(false);
  const [error, setError] = useState<string>();
  const mineTotal = (shelves?.mine ?? []).reduce((n, m) => n + m.games, 0);
  const sources = hasNames ? MINE.map(([source, label]) => [source, label, mineOf(shelves, source)] as const) : [];
  const row = (
    v: View,
    name: ReactNode,
    games: number | undefined,
    opts: { icon?: ReactNode; child?: boolean; title?: string; end?: ReactNode } = {},
  ) => {
    const on = sameView(v, view);
    return (
      <li key={JSON.stringify(v)} className={`group relative flex items-center ${opts.child ? "pl-6" : ""}`}>
        {/* The tree's line: a source hangs under My games. */}
        {opts.child ? <span aria-hidden className="absolute top-0 bottom-0 left-[15px] w-px bg-rule" /> : null}
        <button
          type="button"
          aria-current={on ? "true" : undefined}
          title={opts.title}
          onClick={() => onView(v)}
          className={`flex h-7 min-w-0 flex-1 items-center gap-2 rounded-[var(--radius)] px-2 text-left font-body text-[length:var(--text-sm)] transition-colors duration-150 ${
            on ? "bg-paper-2 font-semibold text-ink" : "text-ink hover:bg-paper-2/60"
          }`}
        >
          {opts.icon !== undefined ? (
            <span aria-hidden className="flex w-4 shrink-0 justify-center text-ink-2">
              {opts.icon}
            </span>
          ) : null}
          <span className="min-w-0 flex-1 truncate">{name}</span>
          {games !== undefined ? (
            <span
              className={`numeric text-[length:var(--text-xs)] text-ink-2 ${opts.end ? "group-focus-within:invisible group-hover:invisible" : ""}`}
            >
              {games.toLocaleString("en-GB")}
            </span>
          ) : null}
        </button>
        {opts.end}
      </li>
    );
  };
  const icon = (Icon: typeof Library) => <Icon className="size-4" strokeWidth={1.5} />;

  return (
    <nav aria-label="Library shelf" className="flex flex-col gap-5">
      <Drawer title="The archive">
        {row({ kind: "all" }, "Every game", shelves?.archive, { icon: icon(Library) })}
        {hasNames ? row({ kind: "mine" }, "My games", mineTotal, { icon: icon(UserRound) }) : null}
        {sources.map(([source, label, m]) =>
          m.games ? row({ kind: "mine", source, name: m.name }, label, m.games, { child: true }) : null,
        )}
        {row({ kind: "custom" }, "Custom games", customGames, {
          icon: icon(FileText),
          title: "Games filed from a PGN file",
        })}
      </Drawer>

      <Drawer
        title="Databases"
        action={
          <button
            type="button"
            aria-label="New database"
            title="New database"
            onClick={() => setNaming(true)}
            className="flex size-6 items-center justify-center rounded-[var(--radius)] text-ink-2 hover:bg-paper-2 hover:text-ink"
          >
            <Plus className="size-4" strokeWidth={1.5} />
          </button>
        }
      >
        {collections.map((c) =>
          row({ kind: "db", id: c.id }, c.name, c.games, {
            icon: icon(Database),
            end: (
              <ConfirmButton
                onConfirm={() => void onDelete(c.id).then(setError)}
                label={`Delete the database ${c.name} and its games`}
                armedLabel="Delete?"
                className="absolute right-1 flex size-6 items-center justify-center text-ink-2 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 hover:text-ink data-[armed=true]:right-0 data-[armed=true]:w-auto data-[armed=true]:text-paper data-[armed=true]:opacity-100"
              >
                <Trash2 aria-hidden className="size-3.5" strokeWidth={1.5} />
              </ConfirmButton>
            ),
          }),
        )}
        {naming ? (
          <NewDatabase onCreate={onCreate} onClose={() => setNaming(false)} />
        ) : collections.length === 0 ? (
          <li>
            <button
              type="button"
              onClick={() => setNaming(true)}
              className="flex h-7 w-full items-center gap-2 rounded-[var(--radius)] px-2 text-left font-body text-[length:var(--text-sm)] text-ink-2 hover:bg-paper-2/60 hover:text-ink"
            >
              <Plus aria-hidden className="size-4" strokeWidth={1.5} />
              New database
            </button>
          </li>
        ) : null}
        {error ? (
          <li role="alert" className="px-2 font-body text-[length:var(--text-xs)] text-ink">
            {error}
          </li>
        ) : null}
      </Drawer>

      <Long
        title="Players"
        items={shelves?.players ?? []}
        render={(p) => row({ kind: "player", name: p.name }, p.name, p.games)}
      />

      <Long
        title={hasNames ? "My openings" : "Openings"}
        items={shelves?.openings ?? []}
        render={(o) => row({ kind: "opening", name: o.name }, o.name, o.games)}
      />
    </nav>
  );
}

/** A section of the shelf; its title folds it away. */
function Drawer({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  const [shut, setShut] = useState(false);
  return (
    <section aria-label={title}>
      <div className="mb-1 flex h-6 items-center justify-between pr-1 pl-2">
        <button
          type="button"
          aria-expanded={!shut}
          onClick={() => setShut(!shut)}
          className="label flex items-center gap-1 text-ink-2 hover:text-ink"
        >
          {title}
          <ChevronDown
            aria-hidden
            className={`size-3 transition-transform duration-150 ${shut ? "-rotate-90" : ""}`}
            strokeWidth={2}
          />
        </button>
        {action}
      </div>
      {shut ? null : <ul className="flex flex-col gap-px">{children}</ul>}
    </section>
  );
}

/** A section of many: the first few, and the rest on request. */
function Long<T>({ title, items, render }: { title: string; items: readonly T[]; render: (item: T) => ReactNode }) {
  const [all, setAll] = useState(false);
  if (items.length === 0) return null;
  return (
    <Drawer title={title}>
      {(all ? items : items.slice(0, SHOWN)).map(render)}
      {items.length > SHOWN ? (
        <li>
          <button
            type="button"
            onClick={() => setAll(!all)}
            className="h-7 px-2 font-body text-[length:var(--text-sm)] text-ink-2 underline-offset-4 hover:text-ink hover:underline"
          >
            {all ? "Show fewer" : `Show all ${items.length}`}
          </button>
        </li>
      ) : null}
    </Drawer>
  );
}

function NewDatabase({
  onCreate,
  onClose,
}: {
  onCreate: (name: string) => Promise<string | undefined>;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    const failed = await onCreate(name.trim());
    setBusy(false);
    setError(failed);
    if (!failed) {
      onClose();
    }
  }
  return (
    <li>
      <form onSubmit={(e) => void submit(e)} className="mt-1 flex flex-col gap-2 px-2">
        <input
          autoFocus
          aria-label="The new database's name"
          placeholder="Najdorf prep, Club 2026…"
          maxLength={60}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && onClose()}
          className="rounded-[var(--radius)] border border-ink-2 bg-paper px-2 py-1 font-body text-[length:var(--text-sm)] text-ink focus:border-ink focus:outline-none"
        />
        <span className="flex gap-3">
          <button
            type="submit"
            disabled={busy || !name.trim()}
            className="label rounded-[var(--radius)] border border-ink bg-ink px-2.5 py-1 text-paper disabled:opacity-50"
          >
            Create
          </button>
          <button type="button" onClick={onClose} className="label text-ink-2 hover:text-ink">
            Cancel
          </button>
        </span>
        {error ? (
          <p role="alert" className="font-body text-[length:var(--text-sm)] text-ink">
            {error}
          </p>
        ) : null}
      </form>
    </li>
  );
}
