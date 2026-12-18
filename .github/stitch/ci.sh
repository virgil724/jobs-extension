#!/usr/bin/env bash
# Repo-specific part of the Stitch PR pipeline (jobs-extension).
#   ci.sh setup  install dependencies (pnpm via corepack, as pinned in package.json)
#   ci.sh check  the merge gate; exit 0 = pass. Writes $RUNNER_TEMP/stitch-ci.md
# Gate: `pnpm run build` (vue-tsc --noEmit + vite build) passes, and `pnpm test` (Vitest) passes if package.json has a test script.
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
  build_rc=$?
  tlog="${RUNNER_TEMP:-/tmp}/stitch-test.log"
  has_test=$(node -p "Boolean(require('./package.json').scripts?.test)")
  test_rc=0
  [ "$has_test" = true ] && { CI=true pnpm test >"$tlog" 2>&1; test_rc=$?; }
  rc=0
  {
    echo "### Gate: jobs-extension"
    if [ "$build_rc" = 0 ]; then
      echo "- build (vue-tsc + vite): pass"
    else
      echo "- build (vue-tsc + vite): **FAIL**"; echo; echo '```'; tail -40 "$log"; echo '```'; rc=1
    fi
    if [ "$has_test" != true ]; then
      echo "- tests: none (no test script)"
    elif [ "$test_rc" = 0 ]; then
      echo "- tests (vitest): pass ($(sed 's/\x1b\[[0-9;]*m//g' "$tlog" | grep -Eo 'Tests +[0-9]+ passed' | tail -1))"
    else
      echo "- tests (vitest): **FAIL**"; echo; echo '```'; tail -60 "$tlog"; echo '```'; rc=1
    fi
  } >"$out"
  cat "$out"
  exit $rc
  ;;
*)
  echo "usage: $0 setup|check" >&2; exit 2
  ;;
esac
