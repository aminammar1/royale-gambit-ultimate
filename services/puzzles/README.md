# puzzles (Go + Gin)

Tactics training (M6, ADR-07). Contract: `contracts/openapi/puzzles.yaml`. Event out: `puzzle.attempted`,
through an outbox. Consumes nothing: a player's rating row is made at their first attempt.

- **Puzzles:** a balanced subset of the Lichess puzzle database (CC0), built into the binary as
  `seed/puzzles.csv.zst` and loaded at start, once per seed (by SHA-256). Same seed, same puzzle numbers.
- **Checking:** the player's moves are replayed with `corentings/chess` (ADR-03); any checkmating move
  solves a puzzle, even off the line (alternative mates). Only the first attempt at a puzzle counts and
  is stored; sending it again answers the same; later tries are checked and change nothing.
- **Rating:** Glicko-1 against the puzzle's Lichess rating, start 1500 / deviation 100 (about 26 points a puzzle at first, 7 when settled), deviation kept
  in [50, 350], provisional above 75; a deviation stored before is brought down to 100 at the next attempt (`contracts/fixtures/puzzles/rating.json`). A hint or the solution
  makes the attempt unrated; a hint also ends the streak.
- **Daily puzzle:** a popular puzzle from 1200 to 2000, picked by an FNV hash of the date.

## Building the puzzle set
Download `lichess_db_puzzle.csv.zst` from https://database.lichess.org/#puzzles into `data/raw/`, then:

```sh
docker run --rm -u $(id -u):$(id -g) -v $PWD:/repo -w /repo/services/puzzles -v rg-cache:/cache \
  -e HOME=/cache/home -e GOMODCACHE=/cache/go/mod -e GOCACHE=/cache/go/build rg-toolchain/puzzles \
  go run ./cmd/build-puzzles -in /repo/data/raw/lichess_db_puzzle.csv.zst \
  -seed seed/puzzles.csv.zst -starter /repo/apps/desktop/src/features/puzzles/starter.json
```

(`make check-svc S=puzzles` builds the `rg-toolchain/puzzles` image first.) About 47,000 puzzles, played
300+ times, popularity 80+, an even share per 200-point band and motif; every line checked legal. The
starter pack is the app's offline set (20 per band, 600 to 2400: 180 puzzles). The set built on
2026-12-04 from the Lichess file of 2026-12-01 is committed (46,724 puzzles, 2.9 MB). The tests
never use it: they load `internal/testdata/sample.csv.zst`, the builder's seed from the five
hand-checked puzzles of `contracts/fixtures/puzzles/sample.csv` (a build test keeps the two equal).
A new seed loaded into a database that already has puzzles is numbered after them.

## Run (Docker only)
`make up` starts it on `localhost:8086`, behind the gateway at `/v1/puzzles`. Every route needs a token
(a guest's is fine):

```sh
T=$(curl -s -X POST localhost:8080/v1/auth/guest | jq -r .access_token)
curl -s -H "Authorization: Bearer $T" localhost:8080/v1/puzzles/next
curl -s -H "Authorization: Bearer $T" localhost:8080/v1/puzzles/smp01/attempts -d '{"moves":["d1d8"]}'
curl -s -H "Authorization: Bearer $T" localhost:8080/v1/puzzles/me
```

## Env vars
| Var | Default | |
| --- | --- | --- |
| `PORT` | `8086` | |
| `DATABASE_URL` | (required) | `postgres://puzzles:puzzles@postgres:5432/puzzles?sslmode=disable` |
| `RABBITMQ_URL` | (required) | `amqp://rg:rg@rabbitmq:5672/` |
| `JWKS_URL` | (required) | auth-profile's `/.well-known/jwks.json` |
| `JWT_ISSUER` | `royale-gambit` | |
| `MIGRATE_ON_START` | `false` | apply the migrations at start (compose: true) |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | unset | export spans over OTLP/HTTP when set |

## Test
`make check-svc S=puzzles` runs gofmt, `go vet` and `go test -race` in the `toolchain` stage: the
validator against `contracts/fixtures/puzzles/sample.csv` (alternative mates, underpromotion), Glicko
against `rating.json`, the importer twice on the same input (same bytes), and the HTTP API against real
Postgres (Testcontainers), with every event checked against `contracts/events/`.
