import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { games, type FidePlayer, type ImportJob, type Site } from "../../api";
import { toApiError } from "../../api/problem";
import { Button } from "../../ui/Button";
import { PlayerPhoto } from "../../ui/PlayerPhoto";
import { ProgressBar } from "../../ui/ProgressBar";
import { SITE_NAMES, SITE_TABS, creditLine, fideName, importShare, progressLine, say } from "./format";

const MAX_PGN_BYTES = 5 << 20;
const USERNAME = /^[A-Za-z0-9_-]{2,30}$/;

/**
 * The import under way, kept while the Library is closed: the server goes on with it, and the
 * panel takes it up again when the Library opens.
 */
let underWay: string | undefined;

const finished = (job: ImportJob) => job.status === "done" || job.status === "failed";

/**
 * Follows an import to its end, calling `onStep` with each new state: over the server's event
 * stream, or, when the stream breaks (a proxy, a sleeping laptop), by asking every two seconds.
 */
async function followJob(id: string, signal: AbortSignal, onStep: (job: ImportJob) => void): Promise<ImportJob> {
  let last: ImportJob | undefined;
  try {
    for await (const step of games.follow(id, signal)) {
      last = step;
      onStep(step);
    }
    if (last && finished(last)) return last;
  } catch (e) {
    const err = toApiError(e);
    if (err.kind === "cancelled" || (err.kind === "problem" && err.status < 500)) throw e;
  }
  for (;;) {
    // Stopped while it asked: an abort already past fires no event.
    if (signal.aborted) throw { kind: "cancelled" };
    await new Promise<void>((resolve, reject) => {
      const stop = () => {
        clearTimeout(t);
        reject({ kind: "cancelled" });
      };
      const t = setTimeout(() => {
        signal.removeEventListener("abort", stop);
        resolve();
      }, 2000);
      signal.addEventListener("abort", stop, { once: true });
    });
    try {
      last = await games.job(id);
      onStep(last);
      if (finished(last)) return last;
    } catch (e) {
      const err = toApiError(e);
      if (err.kind === "problem" && err.status < 500) throw e;
      // Offline for a moment: ask again.
    }
  }
}
/**
 * Import games: a username's from Lichess or Chess.com, a FIDE player's over the board (the
 * tournaments Lichess broadcasts, found by name), followed live; or a PGN file.
 */
export function ImportPanel({
  onFiled,
  onProgress,
  suggest,
}: {
  /** Games were filed: the import ended, or a PGN file was read. */
  onFiled: () => void;
  /** An import saved more games; the catalogue may show them before it ends. */
  onProgress?: (job: ImportJob) => void;
  suggest?: string;
}) {
  const [site, setSite] = useState<Site>("lichess");
  const [username, setUsername] = useState("");
  const [chosen, setChosen] = useState<FidePlayer>();
  // An over-the-board import's years: none means every tournament Lichess has.
  const [fromYear, setFromYear] = useState<number>();
  const [toYear, setToYear] = useState<number>();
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

  // Follows an import to its end; the Library may close meanwhile and take it up again later.
  async function track(id: string, first?: ImportJob) {
    setBusy(true);
    setLine(undefined);
    if (first) setJob(first);
    follow.current?.abort();
    const stop = new AbortController();
    follow.current = stop;
    underWay = id;
    let saved = first?.saved ?? 0;
    try {
      const end = await followJob(id, stop.signal, (step) => {
        setJob(step);
        if (step.saved > saved) {
          saved = step.saved;
          onProgress?.(step);
        }
      });
      underWay = undefined;
      if (end.status === "done") onFiled();
    } catch (e) {
      const err = toApiError(e);
      if (err.kind !== "cancelled") {
        underWay = undefined;
        setJob(undefined);
        setLine(say(err));
      }
    } finally {
      if (follow.current === stop) setBusy(false);
    }
  }

  // An import still under way from before the Library closed: take it up again.
  useEffect(() => {
    const id = underWay;
    if (!id) return;
    const t = setTimeout(() => void track(id), 0);
    return () => clearTimeout(t);
    // Once, when the panel opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function start() {
    if (!valid) return;
    setBusy(true);
    setLine(undefined);
    try {
      const job =
        site === "otb" && chosen
          ? await games.startImport("otb", chosen.id, {
              ...(fromYear ? { from_year: fromYear } : {}),
              ...(toYear ? { to_year: toYear } : {}),
            })
          : await games.startImport(site, typed);
      await track(job.id, job);
    } catch (e) {
      setBusy(false);
      setLine(say(toApiError(e)));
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
        <FideSearch
          chosen={chosen}
          onChoose={setChosen}
          disabled={busy}
          onImport={() => void start()}
          years={{ from: fromYear, to: toYear }}
          onYears={(from, to) => {
            setFromYear(from);
            setToYear(to);
          }}
        />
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
      {busy && job && !finished(job) ? (
        <ProgressBar className="mt-4" value={importShare(job)} label="Import under way" />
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
/** Years a broadcast can be from: Lichess's broadcasts begin about 2020; older years are offered all the same. */
const THIS_YEAR = new Date().getFullYear();
const YEARS = Array.from({ length: THIS_YEAR - 2015 + 1 }, (_, i) => THIS_YEAR - i);

function FideSearch({
  chosen,
  onChoose,
  onImport,
  disabled,
  years,
  onYears,
}: {
  chosen?: FidePlayer;
  onChoose: (p?: FidePlayer) => void;
  onImport: () => void;
  disabled: boolean;
  years: { from?: number; to?: number };
  onYears: (from?: number, to?: number) => void;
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
        <fieldset className="mt-3">
          <legend className="label text-ink-2">Tournaments played</legend>
          <div className="mt-1.5 grid grid-cols-[auto_1fr_auto_1fr] items-center gap-2 font-mono text-[length:var(--text-sm)]">
            <label htmlFor="otb-from" className="label text-ink-2">
              From
            </label>
            <select
              id="otb-from"
              value={years.from ?? ""}
              onChange={(e) => {
                const from = e.target.value ? Number(e.target.value) : undefined;
                onYears(from, years.to !== undefined && from !== undefined && years.to < from ? from : years.to);
              }}
              className="min-w-0 border border-ink-2 bg-paper px-2 py-1.5 text-ink"
            >
              <option value="">Any</option>
              {YEARS.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            <label htmlFor="otb-to" className="label text-ink-2">
              To
            </label>
            <select
              id="otb-to"
              value={years.to ?? ""}
              onChange={(e) => {
                const to = e.target.value ? Number(e.target.value) : undefined;
                onYears(years.from !== undefined && to !== undefined && years.from > to ? to : years.from, to);
              }}
              className="min-w-0 border border-ink-2 bg-paper px-2 py-1.5 text-ink"
            >
              <option value="">Now</option>
              {YEARS.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        </fieldset>
        <p className="mt-3 font-body text-[length:var(--text-sm)] text-ink-2">
          Their finished games from the tournaments Lichess broadcasts, newest first: moves only, no engine notes.
          Lichess has broadcast most strong events only since about 2020, so older games are not there: for those, file
          a PGN.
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
          Titled and rated players' tournament games, by name (three letters or more): the events Lichess has broadcast,
          mostly since 2020.
        </p>
      )}
    </div>
  );
}
