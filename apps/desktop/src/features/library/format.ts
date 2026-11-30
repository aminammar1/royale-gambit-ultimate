import type { GameSummary, ImportJob, Site, Speed } from "../../api";
import type { ApiError } from "../../api/problem";

export const SITE_NAMES: Record<Site, string> = { lichess: "Lichess", chesscom: "Chess.com", otb: "Over the board" };

/** A failure in the archive's words. */
export function say(error: ApiError): string {
  switch (error.kind) {
    case "offline":
      return "The server cannot be reached. Your archive is safe there; try again when it is back.";
    case "signedOut":
      return "Your session has ended. Sign in again to open your archive.";
    case "problem":
      return error.detail ?? error.title;
    default:
      return "Something went wrong. Try again.";
  }
}

/** The import tabs' short names, in a narrow column; SITE_NAMES says them in full. */
export const SITE_TABS: Record<Site, string> = { lichess: "Lichess", chesscom: "Chess.com", otb: "OTB" };

/**
 * A photo credit as printed: the licence's name stays, its web address (written "<https://…>"
 * in the credit) goes. "Frans Peeters, CC BY-SA 2.0 <https://…>, via Wikimedia Commons" is
 * "Frans Peeters, CC BY-SA 2.0, via Wikimedia Commons".
 */
export function creditLine(credit: string): string {
  return credit
    .replace(/\s*<[^>]*>/g, "")
    .replace(/\s+,/g, ",")
    .replace(/\s+/g, " ")
    .trim();
}

/** An over-the-board import's years, as said after its name: " from 2022 to 2024", " since 2022". */
function yearsLabel(job: ImportJob): string {
  const from = job.from_year ?? undefined;
  const to = job.to_year ?? undefined;
  if (from && to) return from === to ? ` in ${from}` : ` from ${from} to ${to}`;
  if (from) return ` since ${from}`;
  if (to) return ` up to ${to}`;
  return "";
}

/** How far an import is, 0 to 1, when that can be known: an over-the-board import's tournaments. */
export function importShare(job: ImportJob): number | undefined {
  if (job.status === "done" || job.status === "failed") return 1;
  if (job.waiting) return undefined;
  // All the tournaments found are read, but more may be found: the bar says it goes on.
  if (job.site !== "otb" || !job.to_search || (job.searched ?? 0) >= job.to_search) return undefined;
  return (job.searched ?? 0) / job.to_search;
}

/** A size on the server, as people read it: 840 KB, 3.2 MB. */
export function sizeLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  const mb = bytes / (1024 * 1024);
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

/** A FIDE name as people say it: "Carlsen, Magnus" is Magnus Carlsen; "Gukesh D" stays. */
export function fideName(name: string): string {
  const i = name.indexOf(",");
  return i > 0 ? `${name.slice(i + 1).trim()} ${name.slice(0, i).trim()}` : name;
}

// The Library's small print: what an index card says, and whose archive a search is about.

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** The day a game was played, as the board prints it: "17 NOV", with the year when it is not this one. */
export function cardDate(iso: string | null | undefined, now = new Date()): string {
  if (!iso) return "Undated";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Undated";
  const day = `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  return d.getUTCFullYear() === now.getUTCFullYear() ? day : `${day} ${d.getUTCFullYear()}`;
}

/** Moves, not half-moves: 81 plies is 41 moves. */
export const SPEED_NAMES: Record<Speed, string> = {
  bullet: "Bullet",
  blitz: "Blitz",
  rapid: "Rapid",
  classical: "Classical",
  correspondence: "Correspondence",
};

/** The catalogue's count: every match when all are shown, else how many of them: "30 of 1,284 cards". */
export function countLabel(shown: number, total: number): string {
  const cards = `${total.toLocaleString("en-GB")} ${total === 1 ? "card" : "cards"}`;
  return shown < total ? `${shown.toLocaleString("en-GB")} of ${cards}` : cards;
}

/** The players' ratings as the card prints them, White's first: "2882 – 2805"; "" when neither is known. */
export function ratingsLabel(g: Pick<GameSummary, "white_elo" | "black_elo">): string {
  if (g.white_elo == null && g.black_elo == null) return "";
  return `${g.white_elo ?? "?"} – ${g.black_elo ?? "?"}`;
}

export function movesLabel(plies: number): string {
  const moves = Math.ceil(plies / 2);
  if (moves === 0) return "No moves";
  return moves === 1 ? "1 move" : `${moves} moves`;
}

/** A result as printed: 1–0, 0–1, ½–½, or * for a game not finished. */
export function resultLabel(result: string): string {
  if (result === "1/2-1/2") return "½–½";
  return result.replace("-", "–");
}

/**
 * The player a search is about: of the names in the games found, the one in most games, among
 * those that contain the search (any case). With no search, the one in most games, who is
 * usually the archive's owner. Nobody when no name matches.
 */
export function guessPlayer(found: readonly GameSummary[], search: string): string | undefined {
  const q = search.trim().toLowerCase();
  const count = new Map<string, { name: string; n: number }>();
  for (const g of found) {
    for (const name of [g.white, g.black]) {
      if (name === "?" || (q && !name.toLowerCase().includes(q))) continue;
      const key = name.toLowerCase();
      const seen = count.get(key);
      count.set(key, { name: seen?.name ?? name, n: (seen?.n ?? 0) + 1 });
    }
  }
  let best: { name: string; n: number } | undefined;
  for (const c of count.values()) if (!best || c.n > best.n) best = c;
  // With no search, a name in a single game is no archive's owner.
  if (!best || (!q && best.n < 2)) return undefined;
  return best.name;
}

/** An import as one line, from queued to its end. */
export function progressLine(job: ImportJob): string {
  const from =
    job.site === "otb"
      ? `${job.player ? fideName(job.player) : `FIDE player ${job.username}`}'s tournament games`
      : `${job.username} on ${SITE_NAMES[job.site]}`;
  const counts = `${job.fetched} ${job.fetched === 1 ? "game" : "games"} read (${job.saved} new${job.duplicates ? `, ${job.duplicates} already here` : ""})`;
  const host = job.site === "chesscom" ? "Chess.com" : "Lichess";
  switch (job.status) {
    case "queued":
      return `Waiting to read ${from}…`;
    case "running":
      if (job.waiting) return `Waiting for another ${host} import to finish, then ${from}…`;
      if (job.site === "otb" && job.to_search) {
        const searched = job.searched ?? 0;
        return searched < job.to_search
          ? `Reading ${from}: ${searched} of ${job.to_search} tournaments found so far, ${counts}…`
          : `Reading ${from}: ${job.to_search} tournaments read, looking for more; ${counts}…`;
      }
      return `Reading ${from}: ${counts}…`;
    case "done":
      if (job.fetched === 0) {
        return job.site === "otb"
          ? `No finished games of ${job.player ? fideName(job.player) : `FIDE player ${job.username}`} in the tournaments Lichess broadcasts${yearsLabel(job)}${job.to_search ? ` (${job.to_search} searched)` : ""}. Lichess's broadcasts begin about 2020; for older games, file a PGN.`
          : `${SITE_NAMES[job.site]} has no games for ${job.username}.`;
      }
      if (job.site === "otb" && job.saved) {
        return `Filed ${job.saved} new ${job.saved === 1 ? "game" : "games"} from ${from}${yearsLabel(job)}${job.duplicates ? ` (${job.duplicates} already here)` : ""}, from ${job.to_search ?? 0} tournaments Lichess broadcast. Broadcasts begin about 2020: older games need a PGN file.`;
      }
      return job.saved
        ? `Filed ${job.saved} new ${job.saved === 1 ? "game" : "games"} from ${from}${job.duplicates ? ` (${job.duplicates} already here)` : ""}.`
        : `Nothing new from ${from}: all ${job.duplicates} ${job.duplicates === 1 ? "game is" : "games are"} already here.`;
    case "failed":
      return job.error ?? `The import of ${from} failed. Try again.`;
  }
}
