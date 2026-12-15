# Decisions (ADRs)

Locked decisions for Royale Gambit Ultimate. If a task conflicts with one, stop and ask; do not work around it. Last reviewed: 2026-11-26.

## ADR-01: Microservices from the start (Amine's decision)
**Decision.** The backend is built as separate services from the first milestone that needs one, in one monorepo, behind one gateway. There is no "monolith first" phase. This replaces the earlier modular-monolith plan.
**Services.** gateway, auth-profile, puzzles, learn, games, analysis, bots, review, coach (see `SERVICES.md`).
**How the cost stays under control.** One repo and one `make up`; a shared template per language; contracts written first; each service is built in the milestone that needs it, never ahead; a service with no job yet does not exist yet.
**Reopen when.** Never without Amine.

## ADR-02: Client stack
Tauri 2 + React + TypeScript strict + **Vite** + Tailwind v4 + shadcn/ui + Motion + Zustand. pnpm, Vitest. Not Next.js: its server features cannot run inside Tauri.

## ADR-03: Chess rules are never hand-written, in any language
chess.js in the client (the only rules engine there), python-chess in Python services, a maintained chess library in Go. Services mostly pass FEN and UCI strings through. All implementations are checked against the same golden files in `contracts/fixtures/` (perft positions, PGNs, review cases). Position key everywhere: EPD. *Amended 2026-12-01 (Amine's decision, Chess960 / Freestyle games):* in the client, chessops (`src/chess/chess960.ts`) is the rules for Chess960 games only; chess.js stays the only rules engine for standard chess. No maintained Go library knows Chess960 castling, so `analysis` takes a 960 position with the moves since its last castling or change of castling rights (all that repetition needs; a castling move among them is refused), checks the board and replays those moves with the Go library (castling rights set aside, then kept only where king and rook stand on their back rank and lost when either moves), then searches with `UCI_Chess960`; a Chess960 FEN pasted on its own (castling named by file, or a shuffled start) is read with chessops; `games` files 960 games from their tags and the text of their main line without replaying them (no opening, never in My games).

## ADR-04: Board component
`react-chessboard` v5, themed (square colors, pieces, arrows, highlights). Placeholder pieces until Amine's own print-style SVG set arrives.

## ADR-05: Engine runs in two places, on purpose
- **Local Stockfish sidecar** (Rust, UCI) powers the Analysis page: instant, offline, free.
- **`analysis` service** (Go) runs a Stockfish pool for server flows: review, bots, coach, and later mobile. It caches results per position.
Both normalize scores to White's view once. The latest stable Stockfish release (pinned and checksum-verified when M3 starts), one build per OS/arch. The web layer never gets shell or process permissions. *Amended 2026-11-26 (Amine's decision):* until M3 ships the local sidecar, the Analysis page runs on the `analysis` service through the gateway (a guest gets a guest token), so the server engine can be tried from the app; M3 makes the local engine the default and keeps the server one as the fallback when no local engine runs. *Amended 2026-12-15 (v1.3):* the champion bots play on the local engine (a `bot` slot with `UCI_Elo` and `Skill Level`), offline; there is no `bots` service until a server flow needs one (mobile, M18).

## ADR-06: Data stores
SQLite locally (Rust, `rusqlite`). PostgreSQL in the cloud with **one database per service**. Redis for rebuildable data only (cache, rate limits). RabbitMQ for events and jobs. No MongoDB. A service never reads another service's tables.

## ADR-07: Puzzles
The `puzzles` service imports a curated subset (about 50 to 100k, balanced by rating band and theme) of the Lichess puzzle CSV with a reproducible script. Progress and ratings live in the service.

## ADR-08: Game review lives in the `review` service
It asks `analysis` for every position, converts to win probability, classifies moves (Lichess-style thresholds), computes accuracy and key moments. The formulas are in `docs/ENGINE.md`. Golden files in `contracts/fixtures/review/` define the expected numbers. Offline review (local Stockfish) is a possible later addition, not part of the plan. *Amended 2026-12-07 (Amine's decision):* the classes are Chess.com's (Brilliant, Great, Best, Excellent, Good, Book, Inaccuracy, Mistake, Miss, Blunder, Forced) with its published bands on the win% scale, not Lichess's thresholds; accuracy keeps lila's shape with constants fitted to the accuracies Chess.com's public API gives for archived games (`method` names which), plus a game-rating estimate fitted on the same games; the review streams each move's class as it is computed, so a game fills in while the engine works. *Amended 2026-12-09 (Amine's decision):* the Analysis page grades live in the app, from the local engine: a TypeScript copy of the review math (`apps/desktop/src/chess/grading.ts`) held to the same golden cases (`contracts/fixtures/review/cases.json`) and the same calibration (`calibration.json`, depth and lines included) as `review`. A change to the math changes both copies and the shared cases together; `review` stays the record for saved reviews. *Amended 2026-12-14 (Amine's request):* when the review server cannot be reached, the Review page reviews the game on the local engine with the same copy of the math (its own engine slot, `review`); such a review is shown, not saved, and the server's stays the record (`docs/ENGINE.md`).

## ADR-09: Identity grows in steps
Guest token and local player profile (the "federation registration" card) first, then email code or link, then Lichess OAuth (PKCE, no app registration), then Chess.com OAuth (**needs an approved application: apply early**). Guest mode always stays available. Details in `ARCHITECTURE.md`.

## ADR-10: Visual direction
Framed portraits and faded halftone only on Welcome, Home and Profile mastheads, plus the small Hall of Champions thumbnail in the nav (amended 2026-11-24 to match the boards). The logo bitmap is the only gradient allowed. Nav section letters are permanent IDs (A Home … G Profile; H Library, I Bots, J Learn added later). Night Edition is its own warm palette, not an inversion. One accent, "editor's red", always paired with a glyph or text. *Amended 2026-12-08 (Amine's decision):* review classes have their own colours (blues for the finds, greens for sound moves, yellow to burgundy for errors), on review marks only and always with their sign (`DESIGN.md`). Kids mode is a theme and animation layer on the same components. Tokens: `DESIGN.md`.

## ADR-11: Communication between parts
Client to gateway only (REST + SSE). Service to service: REST for questions (timeout, retry, circuit breaker), RabbitMQ events for facts and long jobs (at-least-once, idempotent consumers, outbox pattern). No service calls another through the gateway. Errors are RFC 9457 problem+json. See `ARCHITECTURE.md`.

## ADR-12: Languages per service
**Go + Gin** for `gateway`, `puzzles`, `learn`, `games`, `analysis` (Amine's choice: small fast services, easy concurrency and process pools). **FastAPI** (Python 3.14, uv) for `bots`, `review`, `coach` (python-chess, LLM libraries). **Spring Boot** (Java 25 LTS) only for `auth-profile`, where mature security libraries (OAuth2 client, JWT, session handling) save the most work; it can move to Go later if Amine wants a single backend language besides Python. The Go template uses Gin, pgx + sqlc, golang-migrate, `log/slog`, OpenTelemetry, testcontainers-go and golang-jwt with a cached JWKS. Each language has one template service that the others copy, so the conventions are written once. *Amended 2026-11-25 (Amine's decision):* the Java template was retired once `auth-profile` was built from it, since no other Spring service is planned; `services/auth-profile` is now the reference for Spring conventions. *Amended 2026-11-26 (Amine's decision):* the Go template was retired the same way once `analysis` was built from it; `services/analysis` is the reference for Go conventions (a new Go service copies it and drops the engine packages), and template images are no longer published. Only the Python template remains, until `review` is built from it. *Amended 2026-12-08 (Amine's decision):* the Python template was retired too, `review` having been built from it; `services/review` is the reference for Python conventions, and no templates remain. The gateway is a thin custom Go service (about 300 lines on `net/http` reverse proxy); if it ever outgrows that, replace it with Traefik or KrakenD without touching the services.

## ADR-13: Contracts and tests
OpenAPI per service and JSON Schema per event in `contracts/`, written before code. The desktop API client is generated from OpenAPI. CI checks each service against its own contract (Schemathesis) and runs a compose smoke test of all services. Unit tests for logic, integration tests with Testcontainers (Postgres, Redis, RabbitMQ).

## ADR-14: Monorepo, local run, CI
One repo. `make up` runs infra and services in Docker Compose; the desktop app runs natively. CI runs per changed path. Deployment target (EC2 or a simpler platform) is chosen in M16, not before; an AWS emulator only if a design needs one.

## ADR-15: Local-first client
Local actions write to SQLite first; an outbox syncs in the background. Features that need a service show a clear offline state and never block the board. Guests get low server quotas and keep their data on the device.

## ADR-16: Known risks to design around
- **Explorer (M12):** the Lichess explorer API needs an OAuth token on every request, so the explorer comes after sign-in (M11); because `auth-profile` owns the token and `games` may not read its database, the client sends the user's token per request or `games` asks `auth-profile` over its API. Decide at M12. The `games` service also builds its own stats; cache by EPD and fall back gracefully.
- **YouTube (M14):** embeds can fail with Error 153 from the `tauri://` origin. Spike first; record the choice as a new ADR.
- **Kids mode (M15):** no child data leaves the device until consent rules for the target countries are written in `docs/PRIVACY.md`.

## ADR-17: Versions
Use the latest **stable** release of every tool, runtime and library when its milestone starts; for Java use the latest LTS. Pin exact versions in lockfiles, `pom.xml`, `go.mod`, `Cargo.lock` and `pnpm-lock.yaml`, and record the toolchain in `docs/SETUP.md`. Version numbers written elsewhere in the docs are examples, not requirements. Look up current APIs with Context7.

## ADR-18: Everything runs in Docker (amended 2026-11-25, Amine's decision)
Services run **only** in Docker; nobody installs Go, Java or Python on the host to run or test them. The host needs Docker, git and make (plus Node, pnpm and Rust for the desktop app from M0).
- `make up` starts infrastructure and every service (`--profile full`); `make watch` rebuilds a service's container when its files change (Compose watch). `make infra` starts only Postgres, Redis, RabbitMQ and Mailpit, for when you need the backing stores and nothing else.
- Checks run in containers too: each service Dockerfile has a `toolchain` stage, and `make check-svc S=<name>` runs the service's `make check` inside that image with the source mounted and the Docker socket shared, so Testcontainers works. The same image versions are used to build, test and run.
- Config is environment variables only (port, database URL and, for the gateway, `UPSTREAM_<SERVICE>_URL`), so the same image runs in Compose, CI and production.

## ADR-19: The opening explorer's data and the Lichess token (2026-11-28, Amine's decision)
The explorer (M12) answers from lichess's opening explorer, through the `games` service. Its **masters** database needs no token, so every player has it, guests included. Its **lichess** database needs the player's own Lichess token (this settles ADR-16): `auth-profile`, which already keeps it from the Lichess sign-in, gives it to `games` on `GET /internal/v1/users/{id}/lichess-token`, a route the gateway never routes, guarded by a shared secret (`INTERNAL_TOKEN`) compared in constant time. `games` calls it directly with a timeout, retries and a breaker, keeps the token ten minutes in memory, and never sends it to the app. Without a Lichess sign-in the lichess database answers 403 `lichess-needed`. Answers are cached in Redis by position (rebuildable, ADR-06).


## ADR-20: Players' pictures and over-the-board games come through `games` (2026-11-30, Amine's request)
Players' photos (the FIDE photos Lichess keeps, each shown with its credit, and Chess.com avatars) and FIDE's list (Lichess's copy) are read by `games` on `/v1/players`, never by the app: the app talks only to the gateway, the player's address is not shown to those sites, and pictures are fetched only from the hosts the sites' own answers name (`image.lichess.org`, `images.chesscomfiles.com`), never from a URL a request gives. Answers and pictures are cached in Redis (rebuildable, ADR-06). Over-the-board games are imported on request from the tournaments Lichess broadcasts, filtered by the player's FIDE id; they are the player's own archive like any import, kept until they delete them. No collection of games is bundled with the app. *Amended 2026-12-01 (Amine's decision):* `games` keeps a shared, server-side index of Lichess's broadcast database (database.lichess.org, monthly files, CC BY-SA 4.0: about 1.3 million over-the-board games since 2020, moves only, a few GB in Postgres). It is loaded month by month, oldest first, so it never has a gap, and checked daily. An over-the-board import copies the player's games from it (by FIDE id, or by name when a game has none) and crawls the broadcast API only for tournaments played after its last month. `BROADCAST_DB_URL` empty turns it off. TWIC ("free for personal use only") and PGN Mentor (no licence) were ruled out.

## ADR-21: Test deployment on a home machine behind Tailscale Funnel (2026-12-10)
Pulled forward from M16 (ADR-14) so friends can test the installed app; M16 still chooses the real host. Free hosting only: the stack runs on the developer's own machine with `make prod-up`, and `tailscale funnel` publishes the gateway as `https://royalegambit.tailbe4469.ts.net` (a fixed name with HTTPS, baked into the installers). An Oracle Cloud Always Free VM is the next step if the home machine is not enough; a new host means a new build.
- **Same images as dev**, laid over by `infra/compose/docker-compose.prod.yml` under its own project name (`royale-gambit-test`), so its containers and volumes stay apart from dev's and `make down` leaves it running.
- **Secrets** live only in `.env.prod` at the repository root (never committed), made once by `make prod-env` from `infra/compose/test-server.env.example`: a database password per service (set by `init-databases.sh` from `DB_PASSWORD_<database>`), the RabbitMQ user `rg` (no `guest`), `INTERNAL_TOKEN`, and a persistent RS256 key for the access tokens. The Gmail app password for sign-in codes is the one value typed by hand. A missing value stops `up` with its name.
- **One door:** only the gateway is published, on `127.0.0.1:${GATEWAY_PORT}` (8090), for tailscaled; no other port, not even on localhost.
- **Client addresses:** tailscaled replaces `X-Forwarded-For` with the player's address, so the gateway believes that header from one peer only, the compose network's own gateway address (`TRUSTED_PROXIES`, a fixed `172.31.250.0/24` network). Without it every player would share one per-address budget.
- **Backups:** `make prod-backup` dumps every database into `backups/` (outside git).
**Known limits, to settle before a public release:** Lichess tokens are stored unencrypted in `auth-profile`, the installers are unsigned, and the server is down whenever the home machine is.
