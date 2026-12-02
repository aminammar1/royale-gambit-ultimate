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

/** A name as an index card prints it, as chess columns do: "Mendonca, Leon Luke" is Mendonca, L. */
export function cardName(name: string): string {
  const [surname = "", given = ""] = name.split(",").map((p) => p.trim());
  return given ? `${surname}, ${given[0]}.` : name;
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
 * The players a search box's words name: of the names in the games found, those that contain
 * the words (any case), most games first, at most `max`. "kings" in a library of kingside_tal's
 * games is kingside_tal; an opening's words name nobody.
 */
export function playersLike(found: readonly GameSummary[], search: string, max = 4): string[] {
  const q = search.trim().toLowerCase();
  if (!q) return [];
  const count = new Map<string, { name: string; n: number }>();
  for (const g of found) {
    for (const name of [g.white, g.black]) {
      if (name === "?" || !name.toLowerCase().includes(q)) continue;
      const key = name.toLowerCase();
      const seen = count.get(key);
      count.set(key, { name: seen?.name ?? name, n: (seen?.n ?? 0) + 1 });
    }
  }
  return [...count.values()]
    .sort((a, b) => b.n - a.n)
    .slice(0, max)
    .map((c) => c.name);
}

/** A game as one player saw it: whom they played, with which colour, and how it went. */
export type Side = {
  color: "White" | "Black";
  opponent: string;
  outcome: "Won" | "Lost" | "Drawn" | "Unfinished";
  /** The player's rating, then the opponent's, as the card prints them: "3195 vs 2850"; "" when neither is known. */
  ratings: string;
};

/** `g` from `player`'s side (case ignored); nothing when they did not play it. */
export function sideOf(g: GameSummary, player: string): Side | undefined {
  const p = player.toLowerCase();
  const white = g.white.toLowerCase() === p;
  if (!white && g.black.toLowerCase() !== p) return undefined;
  const won = white ? "1-0" : "0-1";
  const outcome =
    g.result === won ? "Won" : g.result === "1/2-1/2" ? "Drawn" : g.result === "*" ? "Unfinished" : "Lost";
  const mine = white ? g.white_elo : g.black_elo;
  const theirs = white ? g.black_elo : g.white_elo;
  return {
    color: white ? "White" : "Black",
    opponent: white ? g.black : g.white,
    outcome,
    ratings: mine == null && theirs == null ? "" : `${mine ?? "?"} vs ${theirs ?? "?"}`,
  };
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
          : `${SITE_NAMES[job.site]} has no games for ${job.username}${yearsLabel(job)}.`;
      }
      if (job.site === "otb" && job.saved) {
        return `Filed ${job.saved} new ${job.saved === 1 ? "game" : "games"} from ${from}${yearsLabel(job)}${job.duplicates ? ` (${job.duplicates} already here)` : ""}, from ${job.to_search ?? 0} tournaments Lichess broadcast. Broadcasts begin about 2020: older games need a PGN file.`;
      }
      return job.saved
        ? `Filed ${job.saved} new ${job.saved === 1 ? "game" : "games"} from ${from}${yearsLabel(job)}${job.duplicates ? ` (${job.duplicates} already here)` : ""}.`
        : `Nothing new from ${from}: all ${job.duplicates} ${job.duplicates === 1 ? "game is" : "games are"} already here.`;
    case "failed":
      return job.error ?? `The import of ${from} failed. Try again.`;
  }
}

/**
 * The first day, YYYY-MM-DD, of the last `days` days: the last 7 are today and the 6 before.
 * In UTC, as the server reads `from` and as the cards print their dates.
 */
export function sinceDay(days: number, today = new Date()): string {
  return new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - (days - 1)))
    .toISOString()
    .slice(0, 10);
}
