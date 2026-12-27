#!/usr/bin/env bash
# Run from frontend, using the same Playwright options for every CI group.
set -euo pipefail

case "${1:-}" in
  auth)
    args=(
      --no-deps
      tests/e2e/auth.e2e.spec.ts
      tests/e2e/password-recovery.e2e.spec.ts
      tests/e2e/pending-actions-classroom-join.e2e.spec.ts
      tests/e2e/pending-actions-register-redirect.e2e.spec.ts
    )
    ;;
  exam)
    args=(
      --no-deps
      tests/e2e/exam-full-lifecycle.e2e.spec.ts
      tests/e2e/exam-login-dual-device.e2e.spec.ts
      tests/e2e/resident-integrity.e2e.spec.ts
    )
    ;;
  contest)
    args=(
      --no-deps
      tests/e2e/contest-create.e2e.spec.ts
      tests/e2e/contest-problem-editor.e2e.spec.ts
      tests/e2e/classroom-settings.e2e.spec.ts
    )
    ;;
  coding)
    args=(
      tests/e2e/coding-submissions.e2e.spec.ts
      --no-deps
    )
    ;;
  agent)
    args=(
      --no-deps
      tests/e2e/agent-workspace.e2e.spec.ts
    )
    ;;
  *)
    echo "Expected an E2E group (auth, exam, contest, coding, agent)" >&2
    exit 2
    ;;
esac

if [[ -n "${E2E_GREP:-}" ]]; then
  args+=(--grep "$E2E_GREP")
fi
exec npm run test:e2e -- "${args[@]}"
