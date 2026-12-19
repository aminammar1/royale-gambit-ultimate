# Setup: toolchain

Latest stable of everything (ADR-17); Java uses the latest LTS. Exact versions are pinned in lockfiles. Backend services run, build and test **only in Docker** (ADR-18), so their toolchains (Go, JDK, Python/uv) live in each service's Dockerfile, not on the host.

| Tool | Used for | Install (Arch) |
| --- | --- | --- |
| Docker + Compose | every backend service, infra, checks | `pacman -S docker docker-compose` (start the daemon, add yourself to the `docker` group) |
| git, make, gh | repo, tasks, GitHub | `pacman -S git make github-cli` |
| Node + pnpm | desktop web layer (M0), the website (`website/`: Next.js 16.5, React 19.3, TypeScript 6.0, pinned in its lockfile) | `pacman -S nodejs npm`, then `npm install -g --prefix ~/.local pnpm` |
| Rust (rustup) | desktop Rust core (M0) | official installer from rustup.rs (default profile includes clippy, rustfmt) |
| Tauri Linux libraries | desktop build (M0) | `pacman -S --needed webkit2gtk-4.1 base-devel curl wget file openssl libayatana-appindicator librsvg xdotool` |

Toolchains pinned in Dockerfiles (latest stable on 2026-11-25): Go 1.27.4, Python 3.15.2 with uv 0.13.9, Temurin JDK 25 LTS; infra images Postgres 19, Redis 8.8, RabbitMQ 4.4, Mailpit 1.34. Stockfish 19 (official `stockfish-linux-x86-64-universal` release, SHA-256 pinned) is baked into the `analysis` image (2026-11-26). The desktop app bundles the same release (2026-12-09): `pnpm engine:fetch` (`apps/desktop/scripts/fetch-stockfish.mjs`, checksum per platform) puts it in `src-tauri/binaries/stockfish-<target-triple>`, gitignored; `pnpm check`, `tauri:dev` and `tauri:build` run it first, so a fresh clone needs network once.
Learn's Books (2026-12-17) add `pdfjs-dist` 6.5.438 (the PDF reader; `vite.config.ts` serves and bundles its fonts, maps and wasm decoders under `/pdfjs/`) and `tauri-plugin-dialog` 2.8.4 (the file picker, called only from the Rust core).

Compose profiles: none (infra only), `full` (all services), `obs` (OpenTelemetry collector, Jaeger, Prometheus, Grafana).

## Real email in dev

Sign-in codes go to **Mailpit** by default: open http://localhost:8025 to read them. Nothing reaches a real inbox. To send real mail from your machine, put an SMTP server in `.env` (never in `.env.example`), then `make up`:

```
MAIL_HOST=smtp.gmail.com
MAIL_PORT=587
MAIL_STARTTLS=true
MAIL_USER=you@gmail.com
MAIL_PASSWORD=<a Gmail app password: Google account → Security → App passwords>
MAIL_FROM=Royale Gambit <you@gmail.com>
```

Remove those lines to go back to Mailpit.

## Which server the desktop app talks to

The app calls one address, the gateway's. It is chosen in this order:
1. `RG_GATEWAY_URL` when the app runs (`RG_GATEWAY_URL=https://… pnpm tauri:dev`), for a developer pointing a dev build elsewhere.
2. `RG_GATEWAY_URL` when the app was built. This is how an installer gets its server: the release build sets it, and the installed app needs no setting.
3. Otherwise the local stack, `http://localhost:8080`.

The web layer calls that address itself, so it must also be in the CSP's `connect-src` in `apps/desktop/src-tauri/tauri.conf.json`. A build with an `RG_GATEWAY_URL` that is missing there stops with a message saying what to add (`build.rs`). Today's test server is `https://royalegambit.tailbe4469.ts.net`. Moving to another host means a new address there, a new build, and testers installing it again.

## The test server (ADR-21)

Friends' installers talk to a stack on the developer's own machine, published by Tailscale Funnel.

1. `make prod-env` once: writes `.env.prod` with fresh secrets. Put the Gmail app password in `MAIL_PASSWORD`, and keep a copy of the file in a password manager (the JWT key and database passwords are what the data and sign-ins depend on).
2. `make prod-up`: builds and starts it, the gateway on `127.0.0.1:8090` only. `make prod-ps`, `make prod-logs S=<service>`, `make prod-down` (data stays), `make prod-backup`.
3. `sudo tailscale funnel --bg 8090`: publishes it as `https://royalegambit.tailbe4469.ts.net`, in place of the tailnet-only `tailscale serve` of the dev gateway. `tailscale funnel status` shows it; `sudo tailscale funnel --https=443 off` takes it down.
4. After a reboot nothing needs doing: Docker and tailscaled start at boot, the containers restart on their own (`unless-stopped`) and Funnel's `--bg` setting is kept. `make prod-status` checks all three (containers, Funnel to port 8090, the public address answering) and prints the command to run for whatever is not.

The dev stack (`make up`, port 8080) can run beside it.
