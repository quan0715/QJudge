#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
AUDIT_SCRIPT="${SCRIPT_DIR}/audit-carbon-practices.js"
SCOPE="staged"
ROOT="frontend/src"
FORMAT="text"

usage() {
  printf '%s\n' \
    'Usage: check-carbon-style.sh [--staged | --all] [--root <path>] [--format text|json|markdown]' \
    '' \
    '  --staged         Block Carbon internals, !important, invalid spacing or type variables, and token fallbacks (default).' \
    '  --all            Audit the complete root and fail on blocking findings.' \
    '  --root <path>    Source root for --all (default: frontend/src).' \
    '  --format <type>  Output format for --all (default: text).' \
    '  --help           Show this help.'
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --staged)
      SCOPE="staged"
      shift
      ;;
    --all)
      SCOPE="all"
      shift
      ;;
    --root)
      ROOT="${2:?--root requires a path}"
      shift 2
      ;;
    --format)
      FORMAT="${2:?--format requires text, json, or markdown}"
      shift 2
      ;;
    --help|-h)
      usage
      exit 0
      ;;
    *)
      printf 'Unknown option: %s\n' "$1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

args=(--root "$ROOT" --format "$FORMAT" --profile strict)
if [[ "$SCOPE" == "staged" ]]; then
  args+=(--staged)
fi
exec node "$AUDIT_SCRIPT" "${args[@]}"
