import { Search as SearchIcon, X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { games, type Account, type FidePlayer } from "../../api";
import { PlayerPhoto } from "../../ui/PlayerPhoto";
import { fideName, playersLike, SITE_NAMES } from "./format";
import { USERNAME } from "./ImportPanel";

/** What a suggestion under the search box does when chosen. */
export type Choice =
  | { kind: "archive"; name: string; mine?: boolean }
  | { kind: "fide"; player: FidePlayer }
  | { kind: "account"; account: Account };

type Row = { key: string; group: string; choice: Choice };

/**
 * The Library's one search box, as on the chess sites: its words search the catalogue as they
 * are typed, and the list under it previews players: the player's own names, those already in
 * the archive, the Lichess and Chess.com accounts the words may name (with their titles and, on
 * Chess.com, their names: a titled player's usernames differ between the sites), and titled
 * players from FIDE's list for their tournament games. The player chosen shows as a tag in the
 * box, and the words then search their games.
 */
export function PlayerSearch({
  text,
  onText,
  player,
  onClearPlayer,
  onChoose,
  mine,
  within,
}: {
  text: string;
  onText: (text: string) => void;
  /** The player whose games the catalogue shows, as the tag in the box. */
  player?: string;
  onClearPlayer: () => void;
  onChoose: (choice: Choice) => void;
  /** The player's own names, offered first ("My games"), even before a word is typed. */
  mine: readonly string[];
  /** The database the catalogue shows, searched by the box's words. */
  within?: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const q = text.trim();

  // The archive's players and FIDE's titled players whose names hold the words; both answer `q`.
  const [archive, setArchive] = useState<{ q: string; names: string[] }>();
  const [fide, setFide] = useState<{ q: string; items: FidePlayer[] }>();
  // Accounts on the sites; `failed` when neither site answered (the words are offered as a username).
  const [accounts, setAccounts] = useState<{ q: string; items: Account[]; failed?: boolean }>();
  // With a player chosen, the words search their games: the sites are not asked.
  const lookUp = q.length >= 3 && !player;
  const asUsername = lookUp && USERNAME.test(q);
  useEffect(() => {
    if (q.length < 2) return;
    let live = true;
    const wait = setTimeout(() => {
      games
        .search({ q, limit: 100 })
        .then((page) => live && setArchive({ q, names: playersLike(page.items, q) }))
        .catch(() => live && setArchive({ q, names: [] }));
      if (asUsername) {
        games
          .accounts(q)
          .then((items) => live && setAccounts({ q, items }))
          .catch(() => live && setAccounts({ q, items: [], failed: true }));
      }
      if (lookUp) {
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
  }, [q, lookUp, asUsername]);
  const found = accounts?.q === q ? accounts : undefined;
  const site = (s: Account["site"]): Account[] =>
    found?.failed
      ? [{ site: s, username: q, title: null, name: null }]
      : (found?.items ?? []).filter((a) => a.site === s);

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
          ...(["chesscom", "lichess"] as const).flatMap((s) =>
            (asUsername ? site(s) : []).map((account): Row => ({
              key: `${s}:${account.username}`,
              group: `On ${SITE_NAMES[s]}`,
              choice: { kind: "account", account },
            })),
          ),
          ...(lookUp && fide?.q === q ? fide.items : []).map((p): Row => ({
            key: `f:${p.id}`,
            group: "Over the board · titled players",
            choice: { kind: "fide", player: p },
          })),
        ]),
  ];
  // Still asking the sites: said under the list, so a short list is not taken for all there is.
  const asking = lookUp && ((asUsername && !found) || fide?.q !== q);
  const shown = open && (rows.length > 0 || asking);
  const at = active < rows.length ? active : -1;

  function choose(row: Row) {
    setOpen(false);
    setActive(-1);
    onChoose(row.choice);
  }

  return (
    <div className="relative">
      <label className="flex h-[2.125rem] items-center gap-2 rounded-[var(--radius)] border border-ink bg-paper px-2.5 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ink">
        <SearchIcon aria-hidden className="size-4 shrink-0 text-ink-2" strokeWidth={1.6} />
        <span className="sr-only">Search a player, an opening or an event</span>
        {player ? (
          <span className="label flex max-w-[45%] shrink-0 items-center gap-1 rounded-[var(--radius)] bg-ink py-0.5 pr-0.5 pl-2 text-paper">
            <span className="truncate">{player}</span>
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
          placeholder={
            within
              ? `Search ${within}: a player, an opening, an event…`
              : player
                ? `Search ${player}'s games: an opening, an event…`
                : "Player, username, opening or event"
          }
          maxLength={100}
          className="w-full min-w-0 bg-transparent font-body text-[length:var(--text-md)] text-ink outline-none placeholder:text-ink-2/70"
        />
      </label>
      {shown ? (
        <ul
          id={`${id}-list`}
          role="listbox"
          aria-label="Players"
          // Keep the box focused while a suggestion is clicked.
          onMouseDown={(e) => e.preventDefault()}
          className="absolute top-full left-0 z-20 mt-1 max-h-[28rem] w-[max(100%,28rem)] overflow-y-auto rounded-[var(--radius)] border border-ink bg-paper"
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
          {asking ? (
            <li role="presentation" className="label px-5 py-2.5 text-ink-2">
              Looking on Lichess, Chess.com and FIDE&apos;s list…
            </li>
          ) : null}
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
          <span className="label ml-auto shrink-0 text-ink-2">Tournament games →</span>
        </>
      );
    }
    case "account": {
      const a = choice.account;
      return (
        <>
          <PlayerPhoto
            name={a.name ?? a.username}
            of={a.site === "chesscom" ? { chesscom: a.username } : undefined}
            className="size-8"
          />
          <span className="min-w-0">
            <span className="block truncate font-label text-[length:var(--text-md)] text-ink">
              {a.title ? <span className="font-mono text-ink-2">{a.title} </span> : null}
              {a.username}
            </span>
            <span className="block truncate text-[length:var(--text-xs)] text-ink-2">
              {[a.name, SITE_NAMES[a.site]].filter(Boolean).join(" · ")}
            </span>
          </span>
          <span className="label ml-auto shrink-0 text-ink-2">Import →</span>
        </>
      );
    }
  }
}
