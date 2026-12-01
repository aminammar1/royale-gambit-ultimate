import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { games, type ImportJob, type Site } from "../../api";
import { toApiError } from "../../api/problem";
import { ProgressBar } from "../../ui/ProgressBar";
import { importShare, progressLine, say } from "./format";

const MAX_PGN_BYTES = 5 << 20;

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

/**
 * Imports, started from the search box: a username's games from Lichess or Chess.com, or a FIDE
 * player's over the board (the tournaments Lichess broadcasts), followed live; or a PGN file.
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
  async function start(site: Site, username: string) {
    setBusy(true);
    setJob(undefined);
    setLine(undefined);
    try {
      const first = await games.startImport(site, username);
      await track(first.id, first);
    } catch (e) {
      setBusy(false);
      setLine(say(toApiError(e)));
    }
  }

  async function readFile(picked: File) {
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

  return { job, line, busy, start, readFile };
}

/** The import under way, or the last one's outcome; and the way to file a PGN. */
export function ImportStatus({ imports }: { imports: Importing }) {
  const { job, line, busy, readFile } = imports;
  const file = useRef<HTMLInputElement>(null);
  return (
    <section aria-labelledby="import-games">
      <h3 id="import-games" className="label border-b border-ink pb-2 text-ink-2">
        Imports
      </h3>
      {busy && job && !finished(job) ? (
        <ProgressBar className="mt-4" value={importShare(job)} label="Import under way" />
      ) : null}
      <p className="mt-3 font-body text-[length:var(--text-md)] text-ink-2" role="status" aria-live="polite">
        {job
          ? progressLine(job)
          : (line ??
            "Type your Lichess or Chess.com username in the search box to import your games, an opponent's to prepare against them, or a titled player's name for their tournament games.")}
      </p>
      <input
        ref={file}
        type="file"
        accept=".pgn,application/x-chess-pgn,text/plain"
        hidden
        onChange={(e: ChangeEvent<HTMLInputElement>) => {
          const picked = e.target.files?.[0];
          e.target.value = "";
          if (picked) void readFile(picked);
        }}
      />
      <button
        type="button"
        disabled={busy}
        onClick={() => file.current?.click()}
        className="label mt-3 text-ink underline-offset-4 hover:underline disabled:opacity-50"
      >
        File a PGN →
      </button>
    </section>
  );
}
