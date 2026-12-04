import { useEffect } from "react";
import { create } from "zustand";
import { games } from "../../api";
import { useSession } from "../../api/auth/session";
import { settingsDb, useSettings } from "../../db/settings";
import { useIdentities } from "../account/identities";
import { refreshMyGames, type MyGame } from "./myGames";

// The player's accounts kept up to date (Amine, 2026-12-04): a Lichess account linked to theirs
// brings its newest 300 games the first time, so the Profile has enough to say something true;
// after that, each run of the app brings what is new on every account their games came from.

/** Games read from an account the first time. */
export const FIRST_IMPORT = 300;
/** Games read again on each run of the app; the games service keeps only the new ones. */
export const TOP_UP = 100;

export type SyncSite = "lichess" | "chesscom";
export type Target = { site: SyncSite; username: string; first: boolean };

const keyOf = (site: SyncSite, username: string) => `${site}|${username.toLowerCase()}`;

/** The accounts to bring up to date: every one the player's imports came from, and their linked Lichess. */
export function syncTargets(lichess: string | undefined, list: readonly MyGame[]): Target[] {
  const out = new Map<string, Target>();
  for (const g of list) {
    if ((g.source === "lichess" || g.source === "chesscom") && g.account && !out.has(keyOf(g.source, g.account)))
      out.set(keyOf(g.source, g.account), { site: g.source, username: g.account, first: false });
  }
  if (lichess && !out.has(keyOf("lichess", lichess)))
    out.set(keyOf("lichess", lichess), { site: "lichess", username: lichess, first: true });
  return [...out.values()];
}

export type SyncLine = {
  site: SyncSite;
  username: string;
  status: "running" | "done" | "failed";
  fetched: number;
  saved: number;
};

/** What each account's import is doing, for the Profile's dateline. */
export const useAccountSync = create<{ lines: Record<string, SyncLine> }>(() => ({ lines: {} }));

const started = new Set<string>();

function put(key: string, line: SyncLine) {
  useAccountSync.setState((s) => ({ lines: { ...s.lines, [key]: line } }));
}

/** Imports each target once per run of the app; new games make every page read them again. */
export function syncAccounts(targets: readonly Target[]): void {
  for (const t of targets) {
    const key = keyOf(t.site, t.username);
    if (started.has(key)) continue;
    started.add(key);
    const line = { site: t.site, username: t.username, fetched: 0, saved: 0 };
    put(key, { ...line, status: "running" });
    void (async () => {
      try {
        let job = await games.startImport(t.site, t.username, { max_games: t.first ? FIRST_IMPORT : TOP_UP });
        if (job.status !== "done" && job.status !== "failed") {
          for await (const j of games.follow(job.id)) {
            job = j;
            put(key, { ...line, status: "running", fetched: j.fetched, saved: j.saved });
          }
        }
        put(key, {
          ...line,
          status: job.status === "done" ? "done" : "failed",
          fetched: job.fetched,
          saved: job.saved,
        });
        if (job.saved > 0) refreshMyGames();
      } catch {
        // Offline, signed out or too many imports at once: tried again on the next run of the app.
        started.delete(key);
        put(key, { ...line, status: "failed" });
      }
    })();
  }
}

/**
 * Keeps the signed-in player's accounts up to date while a page of their games is open: their
 * linked Lichess name counts as one of their own, and every account is imported once a run.
 */
export function useAccountSyncOnOpen(list: readonly MyGame[], loading: boolean): void {
  const signedIn = useSession((s) => s.status === "signedIn");
  const lichess = useIdentities((s) => s.list?.find((i) => i.provider === "lichess")?.label);
  const names = useSettings((s) => s.myNames);
  const marked = !!lichess && names.some((n) => n.toLowerCase() === lichess.toLowerCase());

  useEffect(() => {
    if (signedIn && lichess && !marked) settingsDb.setMyName(lichess, true);
  }, [signedIn, lichess, marked]);

  useEffect(() => {
    if (!signedIn || loading || (lichess && !marked)) return;
    syncAccounts(syncTargets(lichess, list));
  }, [signedIn, loading, lichess, marked, list]);
}
