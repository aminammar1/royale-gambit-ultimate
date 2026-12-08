import { Plus } from "lucide-react";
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

const SHOWN = 8;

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
}: {
  shelves?: Shelves;
  customGames?: number;
  collections: readonly Collection[];
  hasNames: boolean;
  view: View;
  onView: (v: View) => void;
  /** Creates a database; what went wrong, if anything. */
  onCreate: (name: string) => Promise<string | undefined>;
}) {
  const mineTotal = (shelves?.mine ?? []).reduce((n, m) => n + m.games, 0);
  const row = (v: View, name: ReactNode, games: number | undefined, title?: string) => {
    const on = sameView(v, view);
    return (
      <li key={JSON.stringify(v)}>
        <button
          type="button"
          aria-current={on ? "true" : undefined}
          title={title}
          onClick={() => onView(v)}
          className={`flex w-full items-baseline gap-3 border-l-2 py-1 pr-1 pl-2.5 text-left font-body text-[length:var(--text-md)] ${
            on ? "border-ink bg-paper-2 font-semibold text-ink" : "border-transparent text-ink hover:border-ink-2"
          }`}
        >
          <span className="min-w-0 flex-1 truncate">{name}</span>
          {games !== undefined ? (
            <span className="numeric text-[length:var(--text-sm)] text-ink-2">{games.toLocaleString("en-GB")}</span>
          ) : null}
        </button>
      </li>
    );
  };

  return (
    <nav aria-label="Library shelf" className="flex flex-col gap-6">
      <Drawer title="The archive">
        {row({ kind: "all" }, "Every game", shelves?.archive)}
        {hasNames ? row({ kind: "mine" }, "My games", mineTotal) : null}
        {hasNames
          ? MINE.map(([source, label]) => {
              const m = mineOf(shelves, source);
              return m.games
                ? row({ kind: "mine", source, name: m.name }, <span className="pl-3">{label}</span>, m.games)
                : null;
            })
          : null}
        {row({ kind: "custom" }, "Custom games", customGames, "Games filed from a PGN or saved here")}
      </Drawer>

      <Drawer title="Databases">
        {collections.map((c) => row({ kind: "db", id: c.id }, c.name, c.games))}
        <NewDatabase onCreate={onCreate} />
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

function Drawer({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h3 className="label border-b border-ink pb-1.5 text-ink-2">{title}</h3>
      <ul className="mt-1.5 flex flex-col">{children}</ul>
    </section>
  );
}

/** A drawer of many: the first few, and the rest on request. */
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
            className="label mt-1 pl-3 text-ink-2 underline-offset-4 hover:text-ink hover:underline"
          >
            {all ? "Fewer" : `All ${items.length}`}
          </button>
        </li>
      ) : null}
    </Drawer>
  );
}

function NewDatabase({ onCreate }: { onCreate: (name: string) => Promise<string | undefined> }) {
  const [open, setOpen] = useState(false);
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
      setName("");
      setOpen(false);
    }
  }
  if (!open)
    return (
      <li>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="label mt-1 flex items-center gap-1.5 pl-2.5 text-ink underline-offset-4 hover:underline"
        >
          <Plus aria-hidden className="size-3.5" strokeWidth={2} />
          New database
        </button>
      </li>
    );
  return (
    <li>
      <form onSubmit={(e) => void submit(e)} className="mt-1.5 flex flex-col gap-2 pl-2.5">
        <input
          autoFocus
          aria-label="The new database's name"
          placeholder="Najdorf prep, Club 2026…"
          maxLength={60}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
          className="rounded-[var(--radius)] border border-ink-2 bg-paper px-2 py-1 font-body text-[length:var(--text-md)] text-ink focus:border-ink focus:outline-none"
        />
        <span className="flex gap-3">
          <button
            type="submit"
            disabled={busy || !name.trim()}
            className="label rounded-[var(--radius)] border border-ink bg-ink px-2.5 py-1 text-paper disabled:opacity-50"
          >
            Create
          </button>
          <button type="button" onClick={() => setOpen(false)} className="label text-ink-2 hover:text-ink">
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
