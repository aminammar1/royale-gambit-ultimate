import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { games, type FidePlayer, type ImportJob, type Site } from "../../api";
import { toApiError } from "../../api/problem";
import { Button } from "../../ui/Button";
import { PlayerPhoto } from "../../ui/PlayerPhoto";
import { SITE_NAMES, SITE_TABS, creditLine, fideName, progressLine, say } from "./format";

const MAX_PGN_BYTES = 5 << 20;
const USERNAME = /^[A-Za-z0-9_-]{2,30}$/;

/**
 * Import games: a username's from Lichess or Chess.com, a FIDE player's over the board (the
 * tournaments Lichess broadcasts, found by name), followed live; or a PGN file.
 */
export function ImportPanel({ onFiled, suggest }: { onFiled: () => void; suggest?: string }) {
  const [site, setSite] = useState<Site>("lichess");
  const [username, setUsername] = useState("");
  const [chosen, setChosen] = useState<FidePlayer>();
  const [job, setJob] = useState<ImportJob>();
  const [line, setLine] = useState<string>();
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const follow = useRef<AbortController>(undefined);
  useEffect(() => () => follow.current?.abort(), []);

  const typed = username.trim();
  const valid = site === "otb" ? chosen !== undefined : USERNAME.test(typed);
  // "Magnus Carlsen" is a name, not a username: say what a username is, and where names go.
  const hint =
    site !== "otb" && typed.length > 0 && !USERNAME.test(typed)
      ? /\s/.test(typed)
        ? `A ${SITE_NAMES[site]} username has no spaces. To find a titled player by name, choose Over the board.`
        : "A username is 2 to 30 letters, digits, - or _."
      : undefined;

  async function start() {
    if (!valid) return;
    setBusy(true);
    setLine(undefined);
    follow.current?.abort();
    const stop = new AbortController();
    follow.current = stop;
    try {
      let current = await games.startImport(site, site === "otb" && chosen ? chosen.id : typed);
      setJob(current);
      for await (const step of games.follow(current.id, stop.signal)) {
        current = step;
        setJob(step);
      }
      if (current.status === "done") onFiled();
    } catch (e) {
      const err = toApiError(e);
      if (err.kind !== "cancelled") {
        setJob(undefined);
        setLine(say(err));
      }
    } finally {
      setBusy(false);
    }
  }

  async function readFile(e: ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0];
    e.target.value = "";
    if (!picked) return;
    if (picked.size > MAX_PGN_BYTES) {
      setLine("That file is over 5 MB. Split it, or import from the site instead.");
      return;
    }
    setBusy(true);
    setJob(undefined);
    setLine(`Reading ${picked.name}…`);
    try {
      const res = await games.save(await picked.text());
      const parts = [`${res.saved} ${res.saved === 1 ? "game" : "games"} filed`];
      if (res.duplicates) parts.push(`${res.duplicates} already here`);
      if (res.rejected.length) parts.push(`${res.rejected.length} could not be read`);
      setLine(`${parts.join(", ")}.`);
      if (res.saved) onFiled();
    } catch (err) {
      setLine(say(toApiError(err)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="import-games" className="mt-10">
      <h3 id="import-games" className="label border-b border-ink pb-2 text-ink-2">
        Import games
      </h3>
      <div role="radiogroup" aria-label="From" className="mt-3 flex">
        {(Object.keys(SITE_NAMES) as Site[]).map((s, i) => (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={site === s}
            aria-label={SITE_NAMES[s]}
            title={SITE_NAMES[s]}
            onClick={() => {
              setSite(s);
              setJob(undefined);
              setLine(undefined);
            }}
            className={`label flex-1 border px-2 py-1.5 whitespace-nowrap ${i > 0 ? "-ml-px" : ""} ${site === s ? "relative border-ink bg-ink text-paper" : "border-ink-2 text-ink hover:border-ink"}`}
          >
            {SITE_TABS[s]}
          </button>
        ))}
      </div>

      {site === "otb" ? (
        <FideSearch chosen={chosen} onChoose={setChosen} disabled={busy} onImport={() => void start()} />
      ) : (
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void start();
          }}
        >
          <input
            aria-label={`${SITE_NAMES[site]} username`}
            aria-describedby={hint ? "username-hint" : undefined}
            aria-invalid={hint ? true : undefined}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder={suggest && USERNAME.test(suggest) ? suggest : "Username"}
            maxLength={40}
            className="min-w-0 flex-1 border border-ink-2 bg-paper px-3 py-2 font-mono text-[length:var(--text-sm)] text-ink focus:border-ink focus:outline-none"
          />
          <Button type="submit" variant="primary" disabled={!valid || busy}>
            Import
          </Button>
        </form>
      )}
      {hint ? (
        <p id="username-hint" className="mt-2 font-body text-[length:var(--text-sm)] text-ink">
          {hint}
        </p>
      ) : null}
      <p className="mt-3 min-h-10 font-body text-[length:var(--text-md)] text-ink-2" role="status" aria-live="polite">
        {job ? progressLine(job) : line}
      </p>
      <input
        ref={file}
        type="file"
        accept=".pgn,application/x-chess-pgn,text/plain"
        hidden
        onChange={(e) => void readFile(e)}
      />
      <button
        type="button"
        disabled={busy}
        onClick={() => file.current?.click()}
        className="label text-ink underline-offset-4 hover:underline disabled:opacity-50"
      >
        Or file a PGN →
      </button>
    </section>
  );
}

/** Find a FIDE-rated player by name; the one chosen is imported. */
function FideSearch({
  chosen,
  onChoose,
  onImport,
  disabled,
}: {
  chosen?: FidePlayer;
  onChoose: (p?: FidePlayer) => void;
  onImport: () => void;
  disabled: boolean;
}) {
  const [name, setName] = useState("");
  const [found, setFound] = useState<{ q: string; items: FidePlayer[]; error?: string }>();
  const q = name.trim();

  useEffect(() => {
    if (q.length < 3) return;
    let live = true;
    const wait = setTimeout(() => {
      games
        .searchFide(q)
        .then((items) => live && setFound({ q, items }))
        .catch((e: unknown) => live && setFound({ q, items: [], error: say(toApiError(e)) }));
    }, 300);
    return () => {
      live = false;
      clearTimeout(wait);
    };
  }, [q]);

  const answer = found?.q === q ? found : undefined;

  if (chosen) {
    return (
      <div className="mt-3 border border-ink p-3">
        <div className="flex gap-3">
          <PlayerPhoto name={chosen.name} of={chosen.photo ? { fide: chosen.id } : undefined} className="size-14" />
          <div className="min-w-0">
            <p className="truncate font-label text-[length:var(--text-md)] font-semibold text-ink">
              {chosen.title ? <span className="font-mono text-ink-2">{chosen.title} </span> : null}
              {fideName(chosen.name)}
            </p>
            <p className="font-mono text-[length:var(--text-sm)] text-ink-2">
              {[chosen.federation, chosen.standard ? `${chosen.standard} classical` : undefined]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <button
              type="button"
              onClick={() => onChoose(undefined)}
              className="label mt-1 text-ink-2 underline-offset-4 hover:text-ink hover:underline"
            >
              Another player
            </button>
          </div>
        </div>
        {chosen.photo?.credit ? (
          <p className="mt-1.5 font-mono text-[length:var(--text-xs)] text-ink-2">
            Photo: {creditLine(chosen.photo.credit)}
          </p>
        ) : null}
        <p className="mt-3 font-body text-[length:var(--text-sm)] text-ink-2">
          Their finished games from the tournaments Lichess broadcasts, newest first: moves only, no engine notes.
        </p>
        <Button variant="primary" className="mt-3 w-full" disabled={disabled} onClick={onImport}>
          Import their games
        </Button>
      </div>
    );
  }

  return (
    <div className="mt-3">
      <input
        type="search"
        aria-label="A titled player's name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="A player's name: Carlsen, Hou Yifan…"
        maxLength={60}
        className="w-full border border-ink-2 bg-paper px-3 py-2 font-body text-[length:var(--text-md)] text-ink focus:border-ink focus:outline-none"
      />
      {q.length >= 3 ? (
        answer ? (
          answer.error ? (
            <p className="mt-2 font-body text-[length:var(--text-sm)] text-ink">{answer.error}</p>
          ) : answer.items.length === 0 ? (
            <p className="mt-2 font-body text-[length:var(--text-sm)] text-ink-2">No FIDE-rated player by that name.</p>
          ) : (
            <ul aria-label="FIDE players" className="mt-2 max-h-72 overflow-y-auto border-t border-rule">
              {answer.items.map((p) => (
                <li key={p.id} className="border-b border-rule">
                  <button
                    type="button"
                    onClick={() => onChoose(p)}
                    className="flex w-full items-center gap-3 py-2 text-left hover:bg-paper-2"
                  >
                    <PlayerPhoto name={p.name} of={p.photo ? { fide: p.id } : undefined} className="size-9" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-label text-[length:var(--text-sm)] text-ink">
                        {p.title ? <span className="font-mono text-ink-2">{p.title} </span> : null}
                        {fideName(p.name)}
                      </span>
                      <span className="numeric text-[length:var(--text-xs)] text-ink-2">
                        {[p.federation, p.year ? `b. ${p.year}` : undefined, p.standard ?? undefined]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )
        ) : (
          <p className="mt-2 font-body text-[length:var(--text-sm)] text-ink-2">Looking in FIDE's list…</p>
        )
      ) : (
        <p className="mt-2 font-body text-[length:var(--text-sm)] text-ink-2">
          Titled and rated players' tournament games, by name. Three letters or more.
        </p>
      )}
    </div>
  );
}
