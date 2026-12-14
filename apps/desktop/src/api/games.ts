import type { ApiClient } from "./client";
import type { components } from "./generated/games";
import type { ApiError } from "./problem";

// The games service (contracts/openapi/games.yaml): a signed-in player's own games, saved from
// PGN or imported by username, searched for the Library.

export type GameSummary = components["schemas"]["GameSummary"];
export type Game = components["schemas"]["Game"];
export type GamePage = components["schemas"]["GamePage"];
export type ImportJob = components["schemas"]["ImportJob"];
export type PlayerStats = components["schemas"]["PlayerStats"];
export type SaveResult = components["schemas"]["SaveResult"];
export type Site = ImportJob["site"];
export type Storage = components["schemas"]["Storage"];
export type FidePlayer = components["schemas"]["FidePlayer"];
export type Account = components["schemas"]["Account"];
export type AccountRatings = components["schemas"]["AccountRatings"];
/** What an import takes besides the account: its years and its newest how many games. */
export type ImportOptions = { from_year?: number; to_year?: number; max_games?: number };
export type Speed = components["schemas"]["Speed"];
/** A database: games kept apart from the archive. */
export type Collection = components["schemas"]["Collection"];
/** The archive's drawers counted. */
export type Shelves = components["schemas"]["Shelves"];
/** A rating pool: a speed, or Chess960, rated apart whatever its clock. */
export type RatingPool = components["schemas"]["RatingPool"];
export type Sort = "newest" | "oldest" | "rating" | "longest" | "shortest";

/** A search, as the Library sets it; empty values are left out. */
export type Search = {
  q?: string;
  player?: string;
  color?: "white" | "black";
  result?: "win" | "loss" | "draw";
  eco?: string;
  source?: GameSummary["source"];
  speed?: Speed;
  variant?: GameSummary["variant"];
  /** Only the games reviewed, or only those not yet. */
  reviewed?: boolean;
  from?: string;
  to?: string;
  /** A database's games; the archive's when left out. */
  collection?: string;
  /** Newest first when left out. */
  sort?: Sort;
  limit?: number;
  cursor?: string;
};

/** The query string of a search. A result or colour needs a player: without one they are left out. */
export function searchQuery(s: Search): string {
  const params = new URLSearchParams();
  const add = (key: keyof Search, value: string | number | undefined) => {
    if (value !== undefined && value !== "") params.set(key, String(value));
  };
  add("q", s.q?.trim());
  add("player", s.player?.trim());
  if (s.player?.trim()) {
    add("color", s.color);
    add("result", s.result);
  }
  add("eco", s.eco);
  add("source", s.source);
  add("speed", s.speed);
  add("variant", s.variant);
  add("collection", s.collection);
  add("reviewed", s.reviewed === undefined ? undefined : String(s.reviewed));
  add("from", s.from);
  add("to", s.to);
  if (s.sort !== "newest") add("sort", s.sort);
  add("limit", s.limit);
  add("cursor", s.cursor);
  const text = params.toString();
  return text ? `?${text}` : "";
}

/** Whose picture: a FIDE player by id, or a Chess.com account. */
export type Picture = { fide: string; size?: "small" | "medium" } | { chesscom: string };

export function picturePath(of: Picture): string {
  return "fide" in of
    ? `/v1/players/fide/${encodeURIComponent(of.fide)}/photo?size=${of.size ?? "small"}`
    : `/v1/players/chesscom/${encodeURIComponent(of.chesscom)}/avatar`;
}

export function createGamesApi(api: ApiClient) {
  return {
    search: (s: Search) => api.get<GamePage>(`/v1/games${searchQuery(s)}`),
    get: (id: string) => api.get<Game>(`/v1/games/${encodeURIComponent(id)}`),
    /** Saves one or many games from PGN; bad ones come back in `rejected`. */
    save: (pgn: string, collection?: string) =>
      api.post<SaveResult>("/v1/games", collection ? { pgn, collection_id: collection } : { pgn }),
    /** The archive's drawers: the player's own games (`names`) by source and opening, the players. */
    /** country (a Country code) keeps that country's players only. */
    shelves: (names: readonly string[], country?: string) =>
      api.get<Shelves>(
        `/v1/games/shelves?names=${encodeURIComponent(names.slice(0, 20).join(","))}${country ? `&country=${encodeURIComponent(country)}` : ""}`,
      ),
    collections: async () => (await api.get<{ collections: Collection[] }>("/v1/collections")).collections,
    createCollection: (name: string) => api.post<Collection>("/v1/collections", { name }),
    renameCollection: (id: string, name: string) =>
      api.patch<Collection>(`/v1/collections/${encodeURIComponent(id)}`, { name }),
    /** Deletes a database and its games; how many games went. */
    removeCollection: async (id: string) =>
      (await api.del<{ deleted: number }>(`/v1/collections/${encodeURIComponent(id)}`))?.deleted ?? 0,
    stats: (player: string) => api.get<PlayerStats>(`/v1/games/stats?player=${encodeURIComponent(player)}`),
    /** How many games the archive holds, and the space they take on the server. */
    storage: () => api.get<Storage>("/v1/games/storage"),
    /** Deletes one game. */
    remove: async (id: string) => {
      await api.del(`/v1/games/${encodeURIComponent(id)}`);
    },
    /** Deletes every game of one player (either colour); how many went. */
    removePlayer: async (player: string) =>
      (await api.del<{ deleted: number }>(`/v1/games?player=${encodeURIComponent(player)}`))?.deleted ?? 0,
    /** Deletes the whole archive; how many games went. */
    removeAll: async () => (await api.del<{ deleted: number }>("/v1/games?all=true"))?.deleted ?? 0,
    /** Lichess and Chess.com accounts a username may name (3 characters or more), to pick one to import. */
    accounts: async (q: string) =>
      (await api.get<{ items: Account[] }>(`/v1/players/accounts?q=${encodeURIComponent(q)}`)).items,
    /** An account's ratings at each speed as its site shows them, with their history (Lichess only). */
    ratings: (site: "lichess" | "chesscom", username: string) =>
      api.get<AccountRatings>(`/v1/players/ratings?site=${site}&username=${encodeURIComponent(username)}`),
    /** FIDE-rated players whose name holds `q` (3 letters or more), for an over-the-board import. */
    searchFide: async (q: string) =>
      (await api.get<{ items: FidePlayer[] }>(`/v1/players/fide?q=${encodeURIComponent(q)}`)).items,
    /** One FIDE-rated player, with their photo's credit. */
    fide: (id: string) => api.get<FidePlayer>(`/v1/players/fide/${encodeURIComponent(id)}`),
    /** A picture, through the server: a FIDE player's photo or a Chess.com account's avatar. */
    picture: (of: Picture, signal?: AbortSignal) => api.blob(picturePath(of), signal),
    /** One import, as it stands. */
    job: (id: string) => api.get<ImportJob>(`/v1/imports/${encodeURIComponent(id)}`),
    /** Queues an import, or gives back the same one already running. */
    startImport: (site: Site, username: string, options?: ImportOptions) =>
      api.post<ImportJob>("/v1/imports", { site, username, ...options }),
    /** The import as it goes: each step, then the finished job. Abort `signal` to stop following. */
    async *follow(id: string, signal?: AbortSignal): AsyncGenerator<ImportJob> {
      for await (const e of api.stream(`/v1/imports/${encodeURIComponent(id)}`, signal)) {
        if (e.event === "error") {
          const p = JSON.parse(e.data) as { type?: string; title?: string; detail?: string; status?: number };
          const type = p.type ?? "about:blank";
          throw {
            kind: "problem",
            status: p.status ?? 500,
            problemType: type.slice(type.lastIndexOf("/") + 1),
            title: p.title ?? "Error",
            detail: p.detail,
          } satisfies ApiError;
        }
        if (e.event !== "progress" && e.event !== "done") continue;
        const job = JSON.parse(e.data) as ImportJob;
        yield job;
        if (e.event === "done") return;
      }
    },
  };
}

export type GamesApi = ReturnType<typeof createGamesApi>;
