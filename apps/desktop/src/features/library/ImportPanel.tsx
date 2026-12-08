import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { games, type FidePlayer, type ImportJob, type ImportOptions, type Site } from "../../api";
import { toApiError } from "../../api/problem";
import { settingsDb } from "../../db/settings";
import { Button } from "../../ui/Button";
import { PlayerPhoto } from "../../ui/PlayerPhoto";
import { ProgressBar } from "../../ui/ProgressBar";
import { fideName, importShare, progressLine, say, SITE_NAMES } from "./format";
import { pgnParts } from "./pgnParts";

/** The largest file read: it is filed in parts of 2,000 games (pgnParts). */
const MAX_FILE_BYTES = 300 << 20;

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
/** A username on Lichess or Chess.com: what an import by username takes. */
export const USERNAME = /^[A-Za-z0-9_-]{2,30}$/;
export type Importing = ReturnType<typeof useImport>;

/** How many of the newest games an import brings (the server takes at most 2,000). */
export const COUNTS = [50, 100, 200, 500, 1000, 2000] as const;
const THIS_YEAR = new Date().getFullYear();
/** Chess.com opened in 2007, Lichess in 2010: no account has games before. */
export const YEARS = Array.from({ length: THIS_YEAR - 2007 + 1 }, (_, i) => THIS_YEAR - i);

/** What the panel will import: an account, or a FIDE player over the board. */
export type Target = { site: "lichess" | "chesscom"; username: string } | { site: "otb"; player: FidePlayer };

/**
 * Imports: a username's games from Lichess or Chess.com, or a FIDE player's over the board (the
 * tournaments Lichess broadcasts), each limited to some years and to its newest games, followed
 * live; or a PGN file. The search box fills the form (`prefill`); the panel sends it.
 */
export function useImport({
  onFiled,
  onProgress,
}: {
  /** Games were filed: the import ended, or a PGN file was read. */
  onFiled: () => void;
  /** An import saved more games; the catalogue may show them before it ends. */
  onProgress?: (job: ImportJob) => void;
}) {
  const [job, setJob] = useState<ImportJob>();
  const [line, setLine] = useState<string>();
  const [busy, setBusy] = useState(false);
  const follow = useRef<AbortController>(undefined);
  useEffect(() => () => follow.current?.abort(), []);

  // The form.
  const [site, setSite] = useState<Site>("lichess");
  const [username, setUsername] = useState("");
  const [player, setPlayer] = useState<FidePlayer>();
  const [count, setCount] = useState<number>(500);
  const [fromYear, setFromYear] = useState<number>();
  const [toYear, setToYear] = useState<number>();
  // Bumped by a suggestion: the panel then moves to its Import button.
  const [filled, setFilled] = useState(0);

  /** Fills the form from a suggestion and moves to its Import button. */
  function prefill(t: Target) {
    setSite(t.site);
    if (t.site === "otb") setPlayer(t.player);
    else setUsername(t.username);
    setJob(undefined);
    setLine(undefined);
    setFilled((n) => n + 1);
  }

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
    // Once, when the Library opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Imports `username`'s games from `site`; over the board, `username` is the FIDE id. */
  async function start(site: Site, username: string, options?: ImportOptions) {
    setBusy(true);
    setJob(undefined);
    setLine(undefined);
    try {
      const first = await games.startImport(site, username, options);
      await track(first.id, first);
    } catch (e) {
      setBusy(false);
      setLine(say(toApiError(e)));
    }
  }

  // A file being filed part by part: games sent so far, of how many.
  const [filing, setFiling] = useState<{ done: number; total: number }>();

  /** Files a PGN file in the archive, or in a database (`into`), a part at a time. */
  async function readFile(picked: File, into?: { id: string; name: string }) {
    if (picked.size > MAX_FILE_BYTES) {
      setLine("That file is over 300 MB. Split it into smaller files first.");
      return;
    }
    setBusy(true);
    setJob(undefined);
    setLine(`Reading ${picked.name}…`);
    const where = into ? `in ${into.name}` : "in the archive";
    const tally = { saved: 0, duplicates: 0, rejected: 0 };
    try {
      const parts = pgnParts(await picked.text());
      if (parts.length === 0) {
        setLine("There is no game in that file.");
        return;
      }
      const total = parts.reduce((n, p) => n + p.games, 0);
      let done = 0;
      setFiling({ done, total });
      for (const part of parts) {
        setLine(
          `Filing ${picked.name} ${where}: ${done.toLocaleString("en-GB")} of ${total.toLocaleString("en-GB")} games…`,
        );
        const res = await games.save(part.text, into?.id);
        tally.saved += res.saved;
        tally.duplicates += res.duplicates;
        tally.rejected += res.rejected.length;
        done += part.games;
        setFiling({ done, total });
        if (res.saved) onFiled();
      }
      const said = [`${tally.saved.toLocaleString("en-GB")} ${tally.saved === 1 ? "game" : "games"} filed ${where}`];
      if (tally.duplicates) said.push(`${tally.duplicates.toLocaleString("en-GB")} already there`);
      if (tally.rejected) said.push(`${tally.rejected.toLocaleString("en-GB")} could not be read`);
      setLine(`${said.join(", ")}.`);
    } catch (err) {
      const so_far = tally.saved ? ` ${tally.saved.toLocaleString("en-GB")} games were filed before it stopped.` : "";
      setLine(say(toApiError(err)) + so_far);
    } finally {
      setFiling(undefined);
      setBusy(false);
    }
  }

  const typed = username.trim();
  const form = {
    site,
    setSite,
    username,
    setUsername,
    player,
    count,
    setCount,
    fromYear,
    setFromYear,
    toYear,
    setToYear,
    filled,
    // "Magnus Carlsen" is a name, not a username: say what a username is, and where names go.
    hint:
      site !== "otb" && typed.length > 0 && !USERNAME.test(typed)
        ? /\s/.test(typed)
          ? `A ${SITE_NAMES[site]} username has no spaces. For a titled player's tournament games, choose Over the board.`
          : "A username is 2 to 30 letters, digits, - or _."
        : fromYear && toYear && fromYear > toYear
          ? "The first year comes before the last."
          : undefined,
  };
  const ready = (site === "otb" ? player !== undefined : USERNAME.test(typed)) && form.hint === undefined;
  /** Sends the form. */
  function send() {
    if (!ready || busy) return;
    const options: ImportOptions = {
      max_games: count,
      ...(fromYear ? { from_year: fromYear } : {}),
      ...(toYear ? { to_year: toYear } : {}),
    };
    if (site === "otb" && player) {
      void start("otb", player.id, options);
      return;
    }
    void (async () => {
      // The first username filed into an empty archive is the player's own: asked before it fills.
      const st = await games.storage().catch(() => undefined);
      if (st?.games === 0) settingsDb.setMyName(typed, true);
      await start(site, typed, options);
    })();
  }

  return { job, line, busy, filing, start, readFile, prefill, form, ready, send };
}

const TABS: Record<Site, string> = { lichess: "Lichess", chesscom: "Chess.com", otb: "OTB" };
const field =
  "rounded-[var(--radius)] border border-ink-2 bg-paper px-2 py-1.5 font-mono text-[length:var(--text-sm)] text-ink focus:border-ink focus:outline-none";

/**
 * The import panel (board: Import games): where from, whose games, how many and which years;
 * then the import under way, or the last one's outcome; and the way to file a PGN.
 */
export function ImportPanel({ imports, into }: { imports: Importing; into?: { id: string; name: string } }) {
  const { job, line, busy, readFile, form, ready, send } = imports;
  const file = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const { site, player } = form;
  useEffect(() => {
    if (!form.filled) return;
    button.current?.scrollIntoView({ block: "nearest" });
    button.current?.focus({ preventScroll: true });
  }, [form.filled]);
  return (
    <section aria-labelledby="import-games">
      <h3 id="import-games" className="label border-b border-ink pb-2 text-ink-2">
        Import games
      </h3>
      <form
        className="mt-3"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <div role="radiogroup" aria-label="Import from" className="flex">
          {(Object.keys(TABS) as Site[]).map((s, i) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={site === s}
              aria-label={SITE_NAMES[s]}
              title={SITE_NAMES[s]}
              onClick={() => form.setSite(s)}
              className={`label flex-1 border px-1.5 py-1.5 whitespace-nowrap ${i > 0 ? "-ml-px" : ""} ${site === s ? "relative border-ink bg-ink text-paper" : "border-ink-2 text-ink hover:border-ink"}`}
            >
              {TABS[s]}
            </button>
          ))}
        </div>

        {site === "otb" ? (
          player ? (
            <div className="mt-3 flex items-center gap-3 border border-ink p-2.5">
              <PlayerPhoto name={player.name} of={player.photo ? { fide: player.id } : undefined} className="size-11" />
              <div className="min-w-0">
                <p className="truncate font-label text-[length:var(--text-md)] font-semibold text-ink">
                  {player.title ? <span className="font-mono text-ink-2">{player.title} </span> : null}
                  {fideName(player.name)}
                </p>
                <p className="font-mono text-[length:var(--text-xs)] text-ink-2">
                  {[player.federation, player.standard ? `${player.standard} classical` : undefined]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
            </div>
          ) : (
            <p className="mt-3 font-body text-[length:var(--text-sm)] text-ink-2">
              Type a titled player&apos;s name in the search box and choose them under &ldquo;Over the board&rdquo;:
              their games from the tournaments Lichess broadcasts (since about 2020).
            </p>
          )
        ) : (
          <input
            aria-label={`${SITE_NAMES[site]} username`}
            aria-describedby={form.hint ? "import-hint" : undefined}
            aria-invalid={form.hint && !USERNAME.test(form.username.trim()) ? true : undefined}
            value={form.username}
            onChange={(e) => form.setUsername(e.target.value)}
            placeholder="Username"
            maxLength={40}
            className={`mt-3 w-full ${field}`}
          />
        )}

        <div className="mt-3 grid grid-cols-[4rem_minmax(0,1fr)] items-center gap-x-2 gap-y-2">
          <label htmlFor="import-count" className="label text-ink-2">
            Games
          </label>
          <select
            id="import-count"
            value={form.count}
            onChange={(e) => form.setCount(Number(e.target.value))}
            className={field}
          >
            {COUNTS.map((n) => (
              <option key={n} value={n}>
                Newest {n.toLocaleString("en-GB")}
              </option>
            ))}
          </select>
          <span id="import-years" className="label text-ink-2">
            Years
          </span>
          <span className="flex items-center gap-1.5" role="group" aria-labelledby="import-years">
            <YearPick label="First year" empty="Any" value={form.fromYear} onChange={form.setFromYear} />
            <span className="font-mono text-[length:var(--text-sm)] text-ink-2">to</span>
            <YearPick label="Last year" empty="Now" value={form.toYear} onChange={form.setToYear} />
          </span>
        </div>
        {form.hint ? (
          <p id="import-hint" className="mt-2 font-body text-[length:var(--text-sm)] text-ink">
            {form.hint}
          </p>
        ) : null}
        <Button ref={button} type="submit" variant="primary" disabled={!ready || busy} className="mt-3 w-full">
          {busy && job && !finished(job) ? "Importing…" : "Import"}
        </Button>
      </form>

      {busy && job && !finished(job) ? (
        <ProgressBar className="mt-4" value={importShare(job)} label="Import under way" />
      ) : null}
      {imports.filing && !into ? (
        <ProgressBar className="mt-4" value={imports.filing.done / imports.filing.total} label="Filing the PGN file" />
      ) : null}
      <p className="mt-3 font-body text-[length:var(--text-md)] text-ink-2" role="status" aria-live="polite">
        {job
          ? progressLine(job)
          : ((into && line?.includes(into.name) ? undefined : line) ??
            "Choose a Lichess or Chess.com account in the search box, or type a username here: yours, or an opponent's to prepare against them.")}
      </p>
      <input
        ref={file}
        type="file"
        accept=".pgn,application/x-chess-pgn,text/plain"
        hidden
        onChange={(e: ChangeEvent<HTMLInputElement>) => {
          const picked = e.target.files?.[0];
          e.target.value = "";
          if (picked) void readFile(picked, into);
        }}
      />
      {into ? null : (
        <button
          type="button"
          disabled={busy}
          onClick={() => file.current?.click()}
          className="label mt-3 text-ink underline-offset-4 hover:underline disabled:opacity-50"
        >
          Or file a PGN →
        </button>
      )}
    </section>
  );
}

function YearPick({
  label,
  empty,
  value,
  onChange,
}: {
  label: string;
  empty: string;
  value?: number;
  onChange: (year?: number) => void;
}) {
  return (
    <select
      aria-label={label}
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value ? Number(e.target.value) : undefined)}
      className={`min-w-0 flex-1 ${field}`}
    >
      <option value="">{empty}</option>
      {YEARS.map((y) => (
        <option key={y} value={y}>
          {y}
        </option>
      ))}
    </select>
  );
}
