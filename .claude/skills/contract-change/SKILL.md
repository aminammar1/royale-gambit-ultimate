---
name: contract-change
description: Use when changing an API endpoint, request/response shape or event payload of a service.
---

# Contract change

Contract first (CLAUDE.md hard rule). Order:

1. **Contract.** Edit `contracts/openapi/<service>.yaml` or `contracts/events/<name>.schema.json`.
   - Breaking (removed/renamed field, narrowed type, new required input, changed meaning)? Add a `/v2/` path; keep `/v1/` working.
   - Events: keep the envelope (`contracts/events/envelope.schema.json`); consumers stay idempotent.
2. **Fixtures.** Update or add golden files in `contracts/fixtures/` if the change shows there.
3. **Client types.** In `apps/desktop`: `pnpm gen:api` (never edit `src/api/generated/` by hand), then fix `src/api/*` and their tests.
4. **Service.** Failing test first, then handler, store, migration (a new numbered file; never edit one already on main), problem+json errors.
5. **Gateway.** If a route was added, check `services/gateway` routes it.
6. **Verify.** `make check-svc S=<service>`, `make smoke` (contract check), `make check-desktop` if the client changed. Then `make down`.
7. If chess data, PGN or review numbers changed: ask the `chess-correctness-reviewer` agent.

Commit the contract with the code that implements it, conventional message.
