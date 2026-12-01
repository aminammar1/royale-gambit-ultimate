import { Search as SearchIcon, X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { games, type FidePlayer } from "../../api";
import { PlayerPhoto } from "../../ui/PlayerPhoto";
import { fideName, playersLike, SITE_NAMES } from "./format";
import { USERNAME } from "./ImportPanel";

/** What a suggestion under the search box does when chosen. */
export type Choice =
  | { kind: "archive"; name: string; mine?: boolean }
  | { kind: "fide"; player: FidePlayer }
  | { kind: "import"; site: "chesscom" | "lichess"; username: string };

type Row = { key: string; group: string; choice: Choice };

/**
 * The Library's one search box, as on the chess sites: its words search the catalogue as they
 * are typed, and the list under it offers players: the player's own names, those already in the archive, titled players
 * from FIDE's list (their tournament games are imported), and the words as a Lichess or Chess.com
 * username to import. The player chosen shows as a tag in the box, and the words then search
 * their games.
 */
export function PlayerSearch({
  text,
  onText,
  player,
  onClearPlayer,
  onChoose,
  mine,
}: {
  text: string;
  onText: (text: string) => void;
  /** The player whose games the catalogue shows, as the tag in the box. */
  player?: string;
  onClearPlayer: () => void;
  onChoose: (choice: Choice) => void;
  /** The player's own names, offered first ("My games"), even before a word is typed. */
  mine: readonly string[];
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const q = text.trim();

  // The archive's players and FIDE's titled players whose names hold the words; both answer `q`.
  const [archive, setArchive] = useState<{ q: string; names: string[] }>();
  const [fide, setFide] = useState<{ q: string; items: FidePlayer[] }>();
  useEffect(() => {
    if (q.length < 2) return;
    let live = true;
    const wait = setTimeout(() => {
      games
        .search({ q, limit: 100 })
        .then((page) => live && setArchive({ q, names: playersLike(page.items, q) }))
        .catch(() => live && setArchive({ q, names: [] }));
      if (q.length >= 3) {
        games
          .searchFide(q)
          .then((items) => live && setFide({ q, items: items.slice(0, 4) }))
          .catch(() => live && setFide({ q, items: [] }));
      }
    }, 250);
    return () => {
      live = false;
      clearTimeout(wait);
    };
  }, [q]);

  const lower = q.toLowerCase();
  const isMine = (name: string) => mine.some((n) => n.toLowerCase() === name.toLowerCase());
  const rows: Row[] = [
    ...mine
      .filter((name) => name.toLowerCase().includes(lower) && name.toLowerCase() !== player?.toLowerCase())
      .map((name): Row => ({ key: `m:${name}`, group: "My games", choice: { kind: "archive", name, mine: true } })),
    ...(q.length < 2
      ? []
      : [
          ...(archive?.q === q ? archive.names.filter((n) => !isMine(n)) : []).map((name): Row => ({
            key: `a:${name}`,
            group: "In your archive",
            choice: { kind: "archive", name },
          })),
          ...(fide?.q === q ? fide.items : []).map((p): Row => ({
            key: `f:${p.id}`,
            group: "Titled players",
            choice: { kind: "fide", player: p },
          })),
          ...(USERNAME.test(q)
            ? (["chesscom", "lichess"] as const).map((site): Row => ({
                key: `i:${site}`,
                group: "Import a username",
                choice: { kind: "import", site, username: q },
              }))
            : []),
        ]),
  ];
  const shown = open && rows.length > 0;
  const at = active < rows.length ? active : -1;

  function choose(row: Row) {
    setOpen(false);
    setActive(-1);
    onChoose(row.choice);
  }

  return (
    <div className="relative">
      <label className="flex items-center gap-4 border-2 border-ink bg-paper px-5 py-3.5 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ink">
        <SearchIcon aria-hidden className="size-6 shrink-0 text-ink-2" strokeWidth={1.5} />
        <span className="sr-only">Search a player, an opening or an event</span>
        {player ? (
          <span className="label flex shrink-0 items-center gap-1.5 border border-ink bg-ink py-1 pr-1 pl-2.5 text-paper">
            {player}
            <button
              type="button"
              onClick={onClearPlayer}
              aria-label={`Show every player's games, not only ${player}'s`}
              className="hover:opacity-70"
            >
              <X aria-hidden className="size-4" strokeWidth={1.75} />
            </button>
          </span>
        ) : null}
        <input
          type="search"
          role="combobox"
          aria-expanded={shown}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={shown && at >= 0 ? `${id}-${at}` : undefined}
          value={text}
          onChange={(e) => {
            onText(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={(e) => {
            if (e.key === "Backspace" && text === "" && player) onClearPlayer();
            if (!shown) return;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const step = e.key === "ArrowDown" ? 1 : -1;
              // Down and up go round the suggestions and the box itself (-1).
              setActive(((at + 1 + step + rows.length + 1) % (rows.length + 1)) - 1);
            } else if (e.key === "Enter") {
              // Enter on no suggestion keeps the words as a search of the catalogue.
              const row = rows[at];
              if (row) {
                e.preventDefault();
                choose(row);
              } else setOpen(false);
            } else if (e.key === "Escape") setOpen(false);
          }}
          placeholder={player ? `Search ${player}'s games: an opening, an event…` : "A player, a username, an opening…"}
          maxLength={100}
          className="w-full min-w-0 bg-transparent font-body text-[length:var(--text-2xl)] text-ink outline-none placeholder:text-ink-2/70"
        />
      </label>
      {shown ? (
        <ul
          id={`${id}-list`}
          role="listbox"
          aria-label="Players"
          // Keep the box focused while a suggestion is clicked.
          onMouseDown={(e) => e.preventDefault()}
          className="absolute inset-x-0 top-full z-20 max-h-[28rem] overflow-y-auto border-2 border-t-0 border-ink bg-paper"
        >
          {rows.map((row, i) => (
            <li key={row.key} role="presentation">
              {i === 0 || rows[i - 1]?.group !== row.group ? (
                <p role="presentation" className="label border-b border-rule px-5 pt-3 pb-1.5 text-ink-2">
                  {row.group}
                </p>
              ) : null}
              <div
                id={`${id}-${i}`}
                role="option"
                aria-selected={i === at}
                onClick={() => choose(row)}
                onMouseEnter={() => setActive(i)}
                className={`flex cursor-pointer items-center gap-3 border-b border-rule px-5 py-2.5 ${i === at ? "bg-paper-2" : ""}`}
              >
                <RowBody choice={row.choice} />
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function RowBody({ choice }: { choice: Choice }) {
  switch (choice.kind) {
    case "archive":
      return (
        <>
          <PlayerPhoto name={choice.name} className="size-8" />
          <span className="font-label text-[length:var(--text-md)] text-ink">{choice.name}</span>
          <span className="label ml-auto text-ink-2">{choice.mine ? "Your games" : "Their games"}</span>
        </>
      );
    case "fide": {
      const p = choice.player;
      return (
        <>
          <PlayerPhoto name={p.name} of={p.photo ? { fide: p.id } : undefined} className="size-8" />
          <span className="min-w-0">
            <span className="block truncate font-label text-[length:var(--text-md)] text-ink">
              {p.title ? <span className="font-mono text-ink-2">{p.title} </span> : null}
              {fideName(p.name)}
            </span>
            <span className="numeric text-[length:var(--text-xs)] text-ink-2">
              {[p.federation, p.standard ? `${p.standard} classical` : undefined].filter(Boolean).join(" · ")}
            </span>
          </span>
          <span className="label ml-auto shrink-0 text-ink-2">Import tournament games</span>
        </>
      );
    }
    case "import":
      return (
        <>
          <span aria-hidden className="grid size-8 place-items-center border border-ink-2 font-mono text-ink-2">
            ↓
          </span>
          <span className="font-label text-[length:var(--text-md)] text-ink">
            {choice.username} <span className="text-ink-2">on {SITE_NAMES[choice.site]}</span>
          </span>
          <span className="label ml-auto text-ink-2">Import their games</span>
        </>
      );
  }
}
