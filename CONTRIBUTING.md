# Contributing to Royale Gambit Ultimate

Contributions are welcome: bug reports, ideas and pull requests.

1. **Open an issue first** for anything larger than a small fix, so we can agree on the approach.
2. **Read the docs that apply:**
   - [`docs/ROADMAP.md`](docs/ROADMAP.md): what is being built and in what order.
   - [`docs/DECISIONS.md`](docs/DECISIONS.md): the decisions that are settled.
   - [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): the rules between the parts.
   - [`docs/SERVICES.md`](docs/SERVICES.md): the section of the service you touch, and its working checklist.
   - [`docs/DESIGN.md`](docs/DESIGN.md): for UI work, the tokens and the newspaper look.
3. **Contract first.** An API or event change starts in `contracts/`. Breaking changes get a new `/v2/` path.
4. **Follow the house rules:**
   - Every service has health endpoints, JSON logs, `problem+json` errors and config from environment variables.
   - Integration tests use Testcontainers, not mocks of the database or broker.
   - The UI uses the design tokens only: no new colours, no shadows.
   - TypeScript stays strict, and Rust code has no `unwrap()` outside tests.
5. **Keep it green.** Run the check for what you changed (`make check-svc S=<name>` or `pnpm check`) before opening a pull request.
6. **Commits** follow [Conventional Commits](https://www.conventionalcommits.org) (`feat(review): …`, `fix(desktop): …`), one logical step each. Pull requests use the [template](.github/pull_request_template.md): why, what changed, how it was verified, risk.

Never commit secrets: real values live in your own `.env`, which git ignores. [`.env.example`](.env.example) only holds development defaults.

## Running it

How to run the app and the services from source is in the [README](README.md#run-it-from-source) and [`docs/SETUP.md`](docs/SETUP.md).

## Licence

By contributing you agree that your work is released under the project's licence, the [GNU GPL v3.0 or later](LICENSE).
