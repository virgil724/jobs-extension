#!/usr/bin/env bash
# Repo-specific part of the Stitch PR pipeline (jobs-extension).
#   ci.sh setup  install dependencies (pnpm via corepack, as pinned in package.json)
#   ci.sh check  the merge gate; exit 0 = pass. Writes $RUNNER_TEMP/stitch-ci.md
# Gate: `pnpm run build` (vue-tsc --noEmit + vite build) passes. There is no test suite.
set -uo pipefail
out="${RUNNER_TEMP:-/tmp}/stitch-ci.md"
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0

case "${1:-}" in
setup)
  set -e
  corepack enable
  pnpm install --frozen-lockfile
  ;;
check)
  log="${RUNNER_TEMP:-/tmp}/stitch-build.log"
  pnpm run build >"$log" 2>&1
  rc=$?
  {
    echo "### Gate: jobs-extension"
    if [ "$rc" = 0 ]; then
      echo "- build (vue-tsc + vite): pass"
    else
      echo "- build (vue-tsc + vite): **FAIL**"; echo; echo '```'; tail -40 "$log"; echo '```'
    fi
  } >"$out"
  cat "$out"
  exit $rc
  ;;
*)
  echo "usage: $0 setup|check" >&2; exit 2
  ;;
esac
