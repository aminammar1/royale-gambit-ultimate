# review

Game review (M5): every move classified as Chess.com does, each side's accuracy and game rating,
the key moments; the review fills in move by move while the engine works. Contract:
`contracts/openapi/review.yaml`. Rules and formulas: `docs/ENGINE.md` (Review). Built from the
Python template, since retired: this service is now the reference for Python services.

**How it works.** `POST /v1/reviews` saves the review and a `review.requested` event in one
transaction (outbox); the relay publishes it; the worker (queue `review.jobs`) asks `analysis`
for the positions in order, `CHUNK` at a time, on the internal network, grades every move whose
two positions are known (`service/grading.py`) and saves the step, so the page fills in and a
job interrupted resumes where it stopped. A finished review publishes `review.completed`.

**Data.** `src/service/data/` holds copies of `contracts/fixtures/openings/*.tsv` (the Book
moves) and `contracts/fixtures/review/calibration.json` (the accuracy and game-rating constants);
a test keeps them equal to the contracts.

**Calibration.** `scripts/calibrate.py` fits the accuracy and game-rating constants to the
accuracies Chess.com gives archived games; see its docstring.

## Env vars
| Var | Default | |
| --- | --- | --- |
| `SERVICE_NAME` | `review` | log and trace name |
| `PORT` | `8087` | |
| `DATABASE_URL` | (required) | `postgresql+psycopg://…` |
| `RABBITMQ_URL` | (required) | `amqp://…` |
| `JWKS_URL` | (required) | auth-profile's keys |
| `JWT_ISSUER` | `royale-gambit` | |
| `ANALYSIS_URL` | (required) | `http://analysis:8084`, never the gateway |
| `RUN_WORKER` | `true` | review games in this process |
| `CHUNK` | `10` | positions per call to analysis |
| `POLL_MS` | `300` | how often a live stream looks for news |
| `MIGRATE_ON_START` | `false` | dev only |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | unset | export spans over OTLP/HTTP when set |

## Test
`make check-svc S=review` (root): ruff, mypy strict, pytest. The golden files in
`contracts/fixtures/review/` are the source of truth; the service tests run on real Postgres and
RabbitMQ (Testcontainers) with a stand-in for `analysis` that answers from those files.
