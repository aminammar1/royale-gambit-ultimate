# Services

One section per service. The diagram for each is in `docs/diagrams/NN-<name>.md`; the API is in `contracts/openapi/<name>.yaml`. Read only the section of the service you are working on.

| Service | Stack | Milestone | One line |
| --- | --- | --- | --- |
| `gateway` | Go + Gin (no database) | P2 | The single public entry. |
| `auth-profile` | Spring Boot (Java 25 LTS, Postgres) | P2, M7, M11 | Who you are, and your profile. |
| `puzzles` | Go + Gin (Postgres) | M6, M15 | Tactics training. |
| `games` | Go + Gin (Postgres, Redis) | M8, M12 | The games database and the explorer. |
| `analysis` | Go + Gin (Redis, Stockfish) | M4 | Stockfish as a service. |
| `review` | FastAPI (Python 3.14, Postgres) | M5 | Post-game review. |
| `coach` | FastAPI (Python 3.14, Postgres) | later than v1.5 | The full AI coach (not built). The v1.5 mascot is a module in `review`. |

Not services: the champion bots (M10) and Learn (M13, M14) run in the app (ADR-22, below). What needs a server at all: sign-in and the profile (`auth-profile`), saved reviews (`review`), rated puzzles and the full puzzle set (`puzzles`), the Library, imports and the explorer (`games`), and the server engine for a client without a local one (`analysis`); later the sync of local games through the outbox (planned: M7, M9), the sync of Learn's progress across computers (v2, with the production backend) and the the full AI coach (later versions; the v1.5 mascot's sentences come from `review`).

## Shared conventions (all services)
- Path prefix `/v1/`. JSON in snake_case. Pagination with `limit` + `cursor`. Errors are `application/problem+json`.
- Health: `/health/live`, `/health/ready`. Metrics: `/metrics`. Logs: JSON with `trace_id`, `service`, `user_id`.
- Config from environment variables only (12-factor). Secrets never in git; `.env.example` lists every variable.
- Dockerfile is multi-stage, non-root, with a health check. Image is built per service in CI.
- Events: topic exchange `rg.events`, routing key = event name, payload validated against `contracts/events/<name>.schema.json`, envelope `{ id, type, occurred_at, trace_id, data }`.
- Each service README is one screen: how to run, env vars, how to test.

## Working checklist for any service
### New service (only in the milestone that needs it)
1. Write `contracts/openapi/<name>.yaml` (paths under `/v1/`, problem+json errors) and any `contracts/events/*.schema.json`. Get Amine's OK on the contract if it is big.
2. Python: copy `services/review`, the reference Python service, and drop its review code (`grading.py`, `stats.py`, `worker.py`, `scripts/`, `data/`, its routes and tables, keeping one example). Go: copy `services/analysis`, the reference Go service, and drop `internal/engine`, `internal/pool`, `internal/uci` and the Stockfish stage of its Dockerfile. Rename; keep the health, logging, tracing, error and Docker setup untouched. There are no templates any more (ADR-12): `analysis`, `review` and `auth-profile` are the references for their languages.
3. Add it to `infra/compose/docker-compose.yml` with a health check, its own database in `infra/db/`, and a gateway route.
4. Add `S=<name>` to `make check-svc`; add its path filter to CI.
5. Write the README (one screen: run, env vars, test).

### Every endpoint
- Validate input at the edge; return `application/problem+json` (`type`, `title`, `status`, `detail`, `trace_id`).
- Auth: read `sub`, `role`, `scope` from the verified JWT. Never trust a user id from the body.
- Idempotent writes where a retry is possible (`Idempotency-Key` header or natural key).
- Lists use `limit` + `cursor`. Times are UTC ISO-8601. IDs are UUIDv7.

### Events
- Envelope `{ id, type, occurred_at, trace_id, data }`; validate `data` against its schema before publish and after consume.
- Publish through an outbox table written in the same transaction as the state change.
- Consumers are idempotent (store processed event ids) and use a dead-letter queue after 3 retries.

### Calls to other services
Use the generated or hand-written client with a timeout (default 2 s, analysis 30 s), 2 retries with jitter on idempotent calls, and a circuit breaker. Propagate `traceparent`. Never go through the gateway.

### Data
Migrations only (Flyway, golang-migrate, Alembic); never auto-create tables at start-up in production. No cross-service foreign keys or queries.

### Tests before "done"
Unit tests for logic; integration tests with Testcontainers (real Postgres, Redis, RabbitMQ); contract check against the OpenAPI file; `make up` still starts and `/health/ready` is green; `make check-svc S=<name>` passes.

### Don't
Share a library between services (copy the template instead) · call another service's database · put business logic in the gateway · add a service, table or endpoint nobody uses yet.

## gateway
**The single public entry.** Go + Gin, a thin reverse proxy on `net/http` (no database). Milestone: P2.
- **Does:** JWT check via cached JWKS · rate limit per user and IP (Redis) · CORS · request id and trace headers · route `/v1/<service>/**` · aggregate OpenAPI docs.
- **Owns:** none
- **Events:** none
- **Calls / depends on:** auth-profile (JWKS), all services (routing)
- **Tests that matter:** Route tests per service; a request with a bad token never reaches a service; rate limit returns 429 with `Retry-After`.

## auth-profile
**Who you are, and your profile.** Spring Boot (Java 25 LTS, Postgres). Milestone: P2, M7, M11.
- **Does:** Email code or link sign-in, guest tokens, JWT + JWKS, refresh rotation, profile (username, country, settings, themes), Lichess and Chess.com linking (M11).
- **Owns:** users, identities, refresh_tokens, email_codes, profiles, settings
- **Events:** out: `user.registered`, `profile.updated`, `user.deleted` (`DELETE /v1/account`: the user, identities with the Lichess token, sign-in codes, refresh tokens and profile go in one transaction; a token issued before it can no longer write, 401)
- **Calls / depends on:** SMTP, Lichess OAuth, Chess.com OAuth
- **Tests that matter:** Code expiry and replay, attempt limits, refresh rotation reuse detection, JWKS rollover, profile sync conflict (last write wins by `updated_at`).

## puzzles
**Tactics training.** Go + Gin (Postgres). Milestone: M6, M15.
- **Does:** Next puzzle by rating and theme, attempt check, puzzle rating (Glicko-lite), daily puzzle by date, kits, kids puzzles (M15). Importer builds the table from a Lichess CSV subset.
- **Owns:** puzzles, kits, attempts, ratings
- **Events:** in: `user.registered`, `user.deleted` (queue `puzzles.user-deleted`: the user's rating, attempts, runs and sent events; a tombstone in `deleted_users` turns the user's old tokens away with 401; a failing database is retried without limit, never dead-lettered) · out: `puzzle.attempted`
- **Calls / depends on:** none
- **Tests that matter:** Solution validator incl. alternative mates, rating update fixtures, daily puzzle is deterministic per date, importer is reproducible.

## learn (not a service)
**Planned as a Go service, built in the app instead** (ADR-22 amended). Milestones: M13, M14.
- **Where:** `apps/desktop/src/features/learn/` (the Path's course, Videos, Books) and the Rust core: the local tables `learn_progress`, `learn_videos`, `learn_books`, the YouTube player page (`src-tauri/src/video.rs`, ADR-23) and the PDF reader's file access (`src-tauri/src/books.rs`).
- **Offline:** the Path and Books work with no network; videos need the internet (YouTube), never the backend. No gateway route, no server database, no events.
- **Tests that matter:** every lesson position and line legal (chess.js, `course.test.ts`), every practice puzzle checked by Stockfish (`scripts/learn-check.mjs`, `accepted.json`), the Rust checks on saved videos and books.
- **Progress sync across computers** comes in v2 with the production backend; a `learn` service is built then, contract first, only if the sync needs one.

## games
**The games database and the explorer.** Go + Gin (Postgres, RabbitMQ; Redis from M12). Port 8085. Milestone: M8, M12.
- **Does:** Save, search and delete each player's games (PGN + indexed fields), import by username from Chess.com and Lichess, or a FIDE player's over-the-board games from the index of Lichess's broadcast database and its broadcasts since (worker, at most 2,000 an import, standard chess), dedupe by game hash (the site's id, else players + day + moves), ECO tagging from the CC0 lichess-org/chess-openings table; explorer stats per EPD (M12); FIDE player search and players' pictures, proxied and cached (`/v1/players`).
- **Owns:** games, import_jobs, outbox, processed_events; position_stats (M12)
- **Events:** in: `import.requested` (its own worker's queue `games.import-requested`, three retries then `.dead`), `review.completed` (queue `games.review-completed`: a review naming one of the owner's games files its accuracies on it, `GameSummary.review`), `user.deleted` (queue `games.user-deleted`: the user's games, imports, databases, explorer index, views, sent events and cached Lichess token; a running import saves nothing more; tombstone and retries as in puzzles) · out: `game.saved`, `game.imported`, `import.requested`, `games.deleted`
- **Calls / depends on:** Chess.com API, Lichess API (public, User-Agent names the project's page, one fetch at a time per site, at most 3 live imports a player, a stalled import ended after 15 minutes); auth-profile's JWKS to read `sub`; lichess's opening explorer (masters without a token, the lichess database with the player's own Lichess token from auth-profile's `/internal` route, shared secret, never through the gateway, ADR-19); Redis for explorer answers
- **Tests that matter:** PGN edge cases (`*` results, comments, illegal moves, variants, the library's panics), import dedupe, rate-limit handling, the full import through Postgres and RabbitMQ, events against their schemas; stats query performance on a large fixture and cache fallback (M12).

## analysis
**Stockfish as a service.** Go + Gin (Redis, Stockfish). Milestone: M4.
- **Does:** Pool of Stockfish processes, priority queue (live over batch), single and batch evaluation, SSE stream for live analysis, result cache. Scores are normalized to White.
- **Owns:** none (Redis cache only)
- **Events:** none
- **Calls / depends on:** Redis
- **Tests that matter:** UCI parser tests, perspective normalization, cache key (EPD + depth + multipv + engine version), pool restart on crash, no zombie processes, load test.

## bots (not a service)
**Planned as a FastAPI service, built in the app instead** (ADR-22). Milestone: M10.
- **Where:** `apps/desktop/src/features/bots/` (roster, opening lines, the move, draw answers) and the Rust engine's `bot` slot (`docs/ENGINE.md`, Champion bots). Games are saved in SQLite with the bot's id.
- **Works offline;** no route in the gateway, no database, no events.
- **Tests that matter:** every book line legal (chess.js), the options the `bot` slot sends and refuses, the strength run (`scripts/bot-strength.mjs`, `docs/bots/champions.md`).
- **A server version** waits for a flow that needs it (a mobile client without a local engine, M18).

## review
**Post-game review.** FastAPI (Python 3.14, Postgres). Milestone: M5.
- **Does:** Create review job from PGN (with the Library game's id when it comes from there), analyze every position through `analysis`, win probability, classification, accuracy, game rating, phases, key moments, progress over SSE, cancel; a player's reviews summed up (`GET /v1/reviews/stats`).
- **Coach module (M17, v1.5):** `GET /v1/reviews/{id}/coach?name=&piece=&side=` picks a template sentence for each key moment from the move's class and whose move it was (`coach.py`, sentences in `data/coach.json`, at least three per class and voice), with the move, the better move and the mascot's name filled in. Computed on read from the graded moves, so stored reviews do not change and a new name needs no new review. No language model.
- **Owns:** reviews, outbox
- **Events:** in: `review.requested`, `user.deleted` (queue `review.users`: the user's reviews and sent events; tombstone and retries as in puzzles) · out: `review.completed` (with `game_id` when the review names a Library game)
- **Calls / depends on:** analysis (the client sends the PGN, so review never calls games)
- **Tests that matter:** Win%/accuracy/classification against hand-computed golden files in `contracts/fixtures/review/`, cancel leaves no running work, job retry and idempotency.

## coach
**Personalized advice (later).** FastAPI (Python 3.14, Postgres). The full AI coach, after v1.5 (ROADMAP v1.5, Later versions); whether it is this service, part of `review` or partly in the app is decided then. Not built.
- **Does:** Weakness stats from events, weekly plan, explanations written by an LLM. Every claim cites a game and move; no advice without data; cost cap per user.
- **Owns:** weakness_stats, advice, plans, usage
- **Events:** in: `review.completed`, `puzzle.attempted`
- **Calls / depends on:** review, puzzles, games, LLM API
- **Tests that matter:** Citations resolve to real games and moves, cost cap enforced, same input gives stable structure.

