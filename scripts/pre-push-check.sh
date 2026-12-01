#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."
npm --prefix frontend run lint
# The production build also compiles the TypeScript project.
npm --prefix frontend run build
QJUDGE_VERSION=ci docker compose --project-directory deploy --env-file deploy/.env.example \
    -f deploy/compose.yml -f deploy/compose.build.yml config --quiet
