# Royale Gambit Ultimate: root tasks. See CLAUDE.md and ADR-18.
SHELL := /bin/bash
COMPOSE := docker compose --env-file .env -f infra/compose/docker-compose.yml
# Every service folder that has a Makefile.
SERVICES := $(patsubst %/Makefile,%,$(wildcard services/*/Makefile))
# S=<name> is services/<name>.
svc = $(wildcard services/$(S))

.PHONY: help env infra up watch down logs check check-svc fmt-svc check-desktop smoke ps clean \
	prod-env prod-up prod-down prod-logs prod-ps prod-backup prod-status reset-user-data

help:
	@grep -E '^## ' Makefile | sed 's/## //'

## env            create .env from .env.example (once)
env: .env
.env:
	cp .env.example .env

## infra          only postgres, redis, rabbitmq, mailpit (no services)
# `up --wait` reads a one-shot container's exit as a failure when nothing depends on it, so the
# database init runs on its own once the stores are healthy.
infra: .env
	$(COMPOSE) up -d --wait postgres redis rabbitmq mailpit
	$(COMPOSE) run --rm postgres-init

## up             infra + every service in Docker (PROFILES="full obs" to add observability)
PROFILES ?= full
up: .env
	$(COMPOSE) $(addprefix --profile ,$(PROFILES)) up -d --build --wait
	@$(COMPOSE) ps --format 'table {{.Service}}\t{{.Status}}'

## watch          like up, and rebuild a service container when its files change
watch: .env
	$(COMPOSE) $(addprefix --profile ,$(PROFILES)) watch

## down           stop everything
down: .env
	$(COMPOSE) --profile '*' down

## logs S=<svc>   follow logs of one compose service
logs: .env
	$(COMPOSE) --profile '*' logs -f $(S)

## ps             list running containers
ps: .env
	$(COMPOSE) --profile '*' ps

## prod-env       the test server's .env.prod, with fresh secrets (once; ADR-21)
## prod-up        start the test server: the gateway on 127.0.0.1:GATEWAY_PORT, for tailscale funnel
## prod-down      stop the test server (its data stays in its own volumes)
## prod-logs S=<svc>  follow one test-server service
## prod-ps        list the test server's containers
## prod-backup    dump the test server's databases into backups/ (outside git)
## prod-status    after a reboot: is the test server up, published, and answering? says what to run if not
# Its own project name: its containers and volumes are apart from dev's, and `make down` leaves it.
PROD := docker compose -p royale-gambit-test --env-file .env.prod -f infra/compose/docker-compose.yml \
	-f infra/compose/docker-compose.prod.yml --profile full
prod-env: .env.prod
.env.prod:
	sh infra/compose/prod-env.sh infra/compose/test-server.env.example .env.prod
prod-up:
	@test -f .env.prod || { echo "No .env.prod: run make prod-env, then add the Gmail app password."; exit 1; }
	$(PROD) up -d --build --wait
	@$(PROD) ps --format 'table {{.Service}}\t{{.Status}}'
prod-down:
	$(PROD) down
prod-logs:
	$(PROD) logs -f $(S)
prod-ps:
	$(PROD) ps
PROD_URL := https://royalegambit.tailbe4469.ts.net
prod-status:
	@test -f .env.prod || { echo "No .env.prod: run make prod-env, then add the Gmail app password."; exit 1; }
	@$(PROD) ps --format 'table {{.Service}}\t{{.Status}}'
	@port=$$(sed -n 's/^GATEWAY_PORT=//p' .env.prod); \
	if tailscale funnel status 2>/dev/null | grep -q "Funnel on"; then \
		tailscale funnel status 2>/dev/null | grep -q "127.0.0.1:$$port" \
			&& echo "Funnel: on, to 127.0.0.1:$$port" \
			|| echo "Funnel: on but NOT to port $$port. Run: sudo tailscale serve reset && sudo tailscale funnel --bg $$port"; \
	else echo "Funnel: off. Run: sudo tailscale funnel --bg $$port"; fi
	@curl -fsS -o /dev/null -m 10 $(PROD_URL)/health/ready \
		&& echo "Public $(PROD_URL): answering" \
		|| echo "Public $(PROD_URL): NOT answering. Containers down? Run: make prod-up"
prod-backup:
	@# The dumps hold players' emails and sign-in tokens: readable by you only.
	umask 077; mkdir -p backups && chmod 700 backups && \
		$(PROD) exec -T postgres pg_dumpall -U postgres | gzip > backups/royale-gambit-$$(date +%Y%m%d-%H%M).sql.gz
	@ls -lh backups | tail -n 1

## check          every check (all services + desktop)
check: $(addprefix check-,$(SERVICES)) check-desktop
check-services/%:
	@$(MAKE) --no-print-directory in-toolchain DIR=services/$*

## check-svc S=<svc>   one service's checks
check-svc:
	@test -n "$(svc)" || { echo "unknown service S=$(S)"; exit 1; }
	@$(MAKE) --no-print-directory in-toolchain DIR=$(svc)

## fmt-svc S=<svc>     apply the service's formatter (same toolchain image as the checks)
fmt-svc:
	@test -n "$(svc)" || { echo "unknown service S=$(S)"; exit 1; }
	@$(MAKE) --no-print-directory in-toolchain DIR=$(svc) TARGET=fmt

# Runs `make check` for DIR inside the `toolchain` stage of its Dockerfile (ADR-18): source
# mounted, your uid, the Docker socket shared so Testcontainers can start databases, and one
# cache volume for Go modules, uv and Maven.
TOOLCHAIN_IMAGE = rg-toolchain/$(subst _,,$(subst /,-,$(subst services/,,$(DIR))))
DOCKER_GID := $(shell stat -c %g /var/run/docker.sock 2>/dev/null)
in-toolchain:
	docker build -q --target toolchain -t $(TOOLCHAIN_IMAGE) $(DIR) >/dev/null
	docker run --rm -u 0 -v rg-cache:/cache $(TOOLCHAIN_IMAGE) sh -c 'mkdir -p /cache/home && chown -R $(shell id -u):$(shell id -g) /cache/home /cache' 
	docker run --rm -u $(shell id -u):$(shell id -g) --group-add $(DOCKER_GID) \
	  -v $(abspath $(DIR)):/src -w /src -v rg-cache:/cache -v $(abspath contracts):/contracts:ro \
	  -v /var/run/docker.sock:/var/run/docker.sock --add-host host.docker.internal:host-gateway \
	  -e TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal \
	  -e HOME=/cache/home -e GOMODCACHE=/cache/go/mod -e GOCACHE=/cache/go/build \
	  -e UV_CACHE_DIR=/cache/uv -e UV_PROJECT_ENVIRONMENT=/cache/venv/$(notdir $(TOOLCHAIN_IMAGE)) \
	  -e MAVEN_USER_HOME=/cache/home/.m2 -e MAVEN_OPTS=-Duser.home=/cache/home \
	  $(TOOLCHAIN_IMAGE) make $(or $(TARGET),check)

## check-desktop  the client checks (from M0)
check-desktop:
	@if [ -f apps/desktop/package.json ]; then cd apps/desktop && pnpm check; else echo "apps/desktop not created yet (M0): skipped"; fi

## clean          free disk: the desktop's Rust build and WebKit cache, unused Docker build cache, dangling images, unnamed volumes, the Go/uv/Maven caches (rg-cache volume and build cache mounts)
# The next `pnpm tauri:dev` rebuilds the Rust side once (about a minute). Named volumes (the
# databases, the toolchain caches, other projects') are never touched: `docker volume prune` without
# --all removes only unnamed volumes no container uses, which every Testcontainers database leaves.
clean:
	cd apps/desktop/src-tauri && cargo clean
	rm -rf apps/desktop/node_modules/.vite "$$HOME/.local/share/dev.royalegambit.ultimate/WebKitCache"
	-docker builder prune -f
	-docker builder prune -f --filter type=exec.cachemount
	-docker image prune -f
	-docker volume prune -f
	-docker volume rm rg-cache
	@df -h /

## reset-user-data  delete this computer's app data (settings, card, local games, progress, coach) and the saved sign-in, to start fresh (Linux)
# Only ~/.local/share/dev.royalegambit.ultimate and the keychain's refresh token. Never the
# .bak folders beside it, never a server's data: the account on the server comes back at sign-in.
APP_DATA := $(HOME)/.local/share/dev.royalegambit.ultimate
reset-user-data:
	@# [r]: the pattern never matches this shell's own command line.
	@if pgrep -f '[r]oyale-gambit-desktop' >/dev/null; then echo "Quit the app first."; exit 1; fi
	@echo "This deletes $(APP_DATA) and the saved sign-in (keychain: dev.royalegambit.desktop / refresh-token)."
	@read -r -p "Type yes to go on: " answer && [ "$$answer" = yes ] || { echo "Nothing deleted."; exit 1; }
	rm -rf -- "$(APP_DATA)"
	-secret-tool clear service dev.royalegambit.desktop username refresh-token
	@echo "Done. The next start is a first run."

## smoke          start infra and services in Docker, check health and the contracts, then stop
SMOKE = GAMES_LICHESS_URL=http://127.0.0.1:9 GAMES_BROADCAST_DB_URL= GAMES_CHESSCOM_URL=http://127.0.0.1:9 GAMES_EXPLORER_URL=http://127.0.0.1:9 $(COMPOSE) --profile full
smoke: .env
	$(SMOKE) up -d --build --wait || { $(SMOKE) ps; $(SMOKE) logs --tail 40; $(SMOKE) down; exit 1; }
	./scripts/smoke.sh; status=$$?; $(SMOKE) down; exit $$status
