# QJudge Environment Matrix

## Environments

| Environment | How | Intended use |
| --- | --- | --- |
| `dev` | `qjudge-dc.sh dev` (`deploy/compose.yml` + `deploy/compose.build.yml` + `compose.dev.yml`, env `deploy/.env`) | local development, Storybook, database-free tests |
| CI | `.github/workflows/ci.yml`, `e2e.yml` | database-backed backend tests, integration tests, E2E |
| Production | `deploy/qjudge` (`deploy/compose.yml` + `deploy/compose.build.yml`, addons under `deploy/addons/`) | self-hosted installs |

## Dev

The Compose project name is `COMPOSE_PROJECT_NAME` from `deploy/.env`; keep the existing value so the dev volumes are reused. Validate the env file with `deploy/qjudge check`. The dev network is project-local, so worktrees with their own `deploy/.env` and project name do not collide except on published ports.

| Role | Services |
| --- | --- |
| Web/API | `backend`, `frontend` (Vite on 5173), `storybook` |
| AI runtime | `ai-service`, `ai-worker` (embedded beat, single replica) |
| Data | `postgres`, `pgbouncer`, `redis`, `minio` |
| Workers | `celery` (queues `high_priority,default`), `integrity-resident`, `integrity-reconciler` |
| MCP | `qjudge-mcp` (host port 9002) |
| One-off | `storage-init` |
| Profiles | `livekit` (`live-monitoring`, reads `.tmp/livekit/dev.json`), `cloudflared` (`tunnel`) |

Dev `backend` and `ai-service` apply their migrations when they start; the workers wait until they are healthy. The judge image comes from GHCR (`DOCKER_IMAGE_JUDGE`).

```bash
# Runtime
.codex/skills/qjudge-env-compose-owner/scripts/qjudge-dc.sh dev up -d --build
.codex/skills/qjudge-env-compose-owner/scripts/qjudge-dc.sh dev ps
./scripts/dev/check-dev-services.sh

# First start on a new checkout: keys before the first up, bucket after it
.codex/skills/qjudge-env-compose-owner/scripts/qjudge-dc.sh dev build
docker pull --platform linux/amd64 ghcr.io/quan0715/qjudge/judge:latest
deploy/qjudge secrets --image qjudge/backend:dev
.codex/skills/qjudge-env-compose-owner/scripts/qjudge-dc.sh dev up -d
.codex/skills/qjudge-env-compose-owner/scripts/qjudge-dc.sh dev run --rm storage-init

# Database-free backend tests
.codex/skills/qjudge-env-compose-owner/scripts/qjudge-dc.sh dev exec -T backend \
  python -m pytest -q --ds=config.settings.test <test path>

# Database-free AI-service tests (PostgreSQL integration tests run in CI)
.codex/skills/qjudge-env-compose-owner/scripts/qjudge-dc.sh dev exec -T ai-service python -m pytest -q <test path>

# Frontend checks
.codex/skills/qjudge-env-compose-owner/scripts/qjudge-dc.sh dev exec -T frontend npm run lint
.codex/skills/qjudge-env-compose-owner/scripts/qjudge-dc.sh dev exec -T frontend npm run typecheck
.codex/skills/qjudge-env-compose-owner/scripts/qjudge-dc.sh dev exec -T frontend npm run test

# Storybook
.codex/skills/qjudge-env-compose-owner/scripts/qjudge-dc.sh dev exec -T storybook npm run build-storybook
```

Never run `dev down -v`: it deletes the dev database and MinIO data.

## CI

| Job | Runs |
| --- | --- |
| Backend Unit Tests | backend `pytest` against a GitHub service PostgreSQL |
| Judge Tests | judge and submission tests with the judge image |
| Integration Tests | `ci/e2e-stack.sh`, then `npm run test:api` and MCP integration tests |
| MCP Server Tests | `mcp-server` `pytest tests` (integration tests skip without a backend) |
| AI Service Tests | AI unit and PostgreSQL persistence tests |
| Integrity Service Tests | `integrity-service` `pytest` on the runner Python, as root for the secret bootstrap tests |
| `e2e.yml` | every PR to `main`, PRs to `dev` changing `.github/workflows/e2e*.yml`, `.github/actions/` or `ci/`, and manual dispatch: all Playwright groups (auth, exam, contest, coding, agent); coding calls `e2e-coding.yml`; agent sets `E2E_OVERLAY=ci/compose.agent.yml` (real OAuth and MCP, scripted model) |

`ci/e2e-stack.sh` runs `deploy/qjudge init --non-interactive` (origin `http://localhost:8080`, bundled storage), `addon storage up|init`, `upgrade <HEAD>`, restarts with `ci/compose.e2e.yml` (test settings, asynchronous Celery, fake AI adapters), seeds with `seed_e2e_data`, and exports the stack's compose command as `QJ_DC`. Extra `--set KEY=VALUE` arguments override the `init` defaults.

A local fresh-install run is only for when the user asks: create a separate worktree (`git worktree add --detach <dir> HEAD`), run `<dir>/ci/e2e-stack.sh --set COMPOSE_PROJECT_NAME=qjudge-e2e`, and point Playwright or Vitest at `http://localhost:8080`. Bundled storage needs ports 9000/9001, which dev MinIO also uses, and a `127.0.0.1 minio` hosts entry; otherwise pass external storage with `--set`. Clean up with `docker compose -p qjudge-e2e down -v` and `docker compose -p qjudge-e2e-storage down -v` only, then remove the worktree.

## Production

```bash
deploy/qjudge init        # create deploy/.env (refuses to overwrite)
deploy/qjudge check       # validate deploy/.env
deploy/qjudge addon storage up|init
deploy/qjudge addon media init|up
deploy/qjudge ingress [--nginx]
deploy/qjudge upgrade <ref>
deploy/qjudge rollback
deploy/qjudge agent up    # (re)build and start the host agent; refuses while a release holds the lock
deploy/qjudge secrets [--image IMAGE]   # create missing AI OAuth and Integrity keys; existing keys are kept
```

The project name is `COMPOSE_PROJECT_NAME` (default `qjudge`); addons run as `<project>-storage` and `<project>-media`. Inspect with `docker compose -p <project> ps|logs|exec`. `upgrade` backs up both databases to `deploy/backups/`, records versions in `deploy/.version`, and never restores the database automatically. Before the switch step it starts `postgres`, `pgbouncer` and `redis` with `--no-recreate`, so Compose changes to them apply at the switch. The public guide is `frontend/public/docs/zh-TW/deployment*.md`.

- Host agent: container `<project>-agent` (its own project, `deploy/agent/compose.yml`) runs web-triggered upgrades from `/system/version`. Every successful `upgrade` and `rollback` rebuilds it; the first upgrade from a CLI that predates the agent does not, so run `deploy/qjudge agent up` once after it (CD checks out first and is fine).
- Release lock: `deploy/.release.lock` serializes web, terminal and CD releases (`Another upgrade or rollback is running`). Never run `deploy/qjudge` with `sudo`; the lock and repository must belong to the account whose UID the agent runs as.
- Agent job log: `deploy/.agent/job.log` (job state in `deploy/.agent/job.json`).
- Agent preconditions: `origin` over HTTPS (no ssh client in the image, `HOME=/tmp`, host `~/.gitconfig` not visible), repository owned by the deploying user, Docker socket at `/var/run/docker.sock`, Docker Hub reachable for the first agent build.
- Agent Docker CLI: pinned in `deploy/agent/Dockerfile` (`docker:<x.y.z>-cli`); keep its Compose major at or above the hosts' and bump the exact tag when the hosts upgrade Docker.

## Operational notes

- Judge and integrity coverage may require Docker socket access and the relevant worker services. A passing Celery-eager unit test is not evidence of a live Docker judge or integrity worker lifecycle.
- Use service names, not container names, with Compose.
- Compose management commands such as `up`, `down`, `ps`, `logs`, and `config` run through the wrapper; service-dependent application commands run through `exec -T`; service-independent static checks may run on a matching host runtime.
