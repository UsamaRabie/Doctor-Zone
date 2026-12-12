#!/usr/bin/env bash
# Doctor-Zone regression suite.
#
#   ./run_suite.sh              every file, each on its own fresh environment
#   ./run_suite.sh analytics    only files whose name contains "analytics"
#   ./run_suite.sh --verbose    also print every PASS/FAIL line
#
# Each file gets a throwaway MongoDB, the base seed, the API on :5055 and, for
# the browser file, the production frontend on :3000. Nothing touches a real
# database or a real account. One summary line per file, then a total.
set -u

HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/.." && pwd)"

API_PORT="${DZ_API_PORT:-5055}"
WEB_PORT="${DZ_WEB_PORT:-3000}"
MONGO_PORT="${DZ_MONGO_PORT:-27099}"
URI_FILE="${DZ_MONGO_URI_FILE:-/tmp/doctor-zone-mongo-uri.txt}"
ADMIN_PASSWORD="${DZ_ADMIN_PASSWORD:-FirstPass123!}"
JWT_SECRET="${DZ_JWT_SECRET:-regression-suite-secret-0123456789}"
# Files whose number needs seedDemo layered on the base seed.
DEMO_FILES=" 06 "

VERBOSE=0
FILTER=""
for arg in "$@"; do
  case "$arg" in
    --verbose|-v) VERBOSE=1 ;;
    -*) echo "unknown option: $arg"; exit 2 ;;
    *) FILTER="$arg" ;;
  esac
done

# The clinic's clock decides what "past" means, and the checks have to agree with
# the server about it.
export TZ=Africa/Cairo

export DZ_REPO="$REPO"
export DZ_API_PORT="$API_PORT"
export DZ_WEB_PORT="$WEB_PORT"
export DZ_MONGO_URI_FILE="$URI_FILE"
export DZ_WEB_URL="http://localhost:$WEB_PORT"
export TEST_ADMIN_PASSWORD="$ADMIN_PASSWORD"
export DZ_ADMIN_PASSWORD="$ADMIN_PASSWORD"

MONGO_PID=""
API_PID=""
WEB_PID=""
RESULTS=()
FAILED_FILES=0
TOTAL_PASS=0
TOTAL_CHECKS=0

stop_env() {
  for pid in "$API_PID" "$WEB_PID" "$MONGO_PID"; do
    if [ -n "$pid" ]; then kill "$pid" 2>/dev/null; fi
  done
  wait 2>/dev/null
  MONGO_PID=""
  API_PID=""
  WEB_PID=""
  # Give the ports back before the next file claims them.
  local i
  for i in $(seq 1 40); do
    if ! curl -sf -m 1 "http://127.0.0.1:$API_PORT/api/health" >/dev/null 2>&1; then break; fi
    sleep 0.25
  done
}
trap 'stop_env' EXIT INT TERM

preflight() {
  if [ ! -f "$REPO/backend/dist/server.js" ] || [ ! -f "$REPO/backend/dist/seed.js" ]; then
    echo "backend is not built. Run ./setup.sh first."
    exit 2
  fi
  if [ ! -d "$HERE/node_modules/mongodb-memory-server" ]; then
    echo "suite dependencies are missing. Run ./setup.sh first."
    exit 2
  fi
}

start_mongo() {
  local log="$1"
  rm -f "$URI_FILE"
  node "$HERE/lib/mongo.js" >"$log" 2>&1 &
  MONGO_PID=$!
  local i
  for i in $(seq 1 120); do
    if [ -s "$URI_FILE" ]; then return 0; fi
    if ! kill -0 "$MONGO_PID" 2>/dev/null; then break; fi
    sleep 0.5
  done
  echo "   mongo did not start, see $log"
  return 1
}

seed_db() {
  local name="$1" demo="$2" uri="$3"
  if ! ( cd "$REPO/backend" && MONGODB_URI="$uri" JWT_SECRET="$JWT_SECRET" \
        SEED_ADMIN_PASSWORD="$ADMIN_PASSWORD" TZ=Africa/Cairo node dist/seed.js ) \
        >"/tmp/dz-$name-seed.log" 2>&1; then
    echo "   seed failed, see /tmp/dz-$name-seed.log"
    return 1
  fi
  if [ -n "$demo" ]; then
    if ! ( cd "$REPO/backend" && MONGODB_URI="$uri" JWT_SECRET="$JWT_SECRET" TZ=Africa/Cairo \
          node dist/seedDemo.js ) >"/tmp/dz-$name-seeddemo.log" 2>&1; then
      echo "   seedDemo failed, see /tmp/dz-$name-seeddemo.log"
      return 1
    fi
  fi
}

start_api() {
  local log="$1" uri="$2" i
  pushd "$REPO/backend" >/dev/null
  MONGODB_URI="$uri" JWT_SECRET="$JWT_SECRET" PORT="$API_PORT" \
    NODE_ENV=test TZ=Africa/Cairo FRONTEND_URL="http://localhost:$WEB_PORT" \
    node dist/server.js >"$log" 2>&1 &
  API_PID=$!
  popd >/dev/null
  for i in $(seq 1 80); do
    if curl -sf -m 2 "http://127.0.0.1:$API_PORT/api/health" >/dev/null; then return 0; fi
    if ! kill -0 "$API_PID" 2>/dev/null; then break; fi
    sleep 0.5
  done
  echo "   API did not answer on :$API_PORT, see $log"
  return 1
}

start_web() {
  local log="$1" i
  pushd "$REPO/frontend" >/dev/null
  PORT="$WEB_PORT" npx next start >"$log" 2>&1 &
  WEB_PID=$!
  popd >/dev/null
  for i in $(seq 1 80); do
    if curl -sf -m 2 "http://localhost:$WEB_PORT/login" >/dev/null; then return 0; fi
    if ! kill -0 "$WEB_PID" 2>/dev/null; then break; fi
    sleep 0.5
  done
  echo "   frontend did not answer on :$WEB_PORT, see $log"
  return 1
}

run_file() {
  local file="$1"
  local base dir name prefix demo out code summary detail
  base="$(basename "$file")"
  dir="$(basename "$(dirname "$file")")"
  name="${base%.test.js}"
  prefix="${base%%-*}"
  demo=""
  case "$DEMO_FILES" in *" $prefix "*) demo="demo" ;; esac

  printf '%-46s ' "$dir/$base"
  out="/tmp/dz-$name.out"

  if ! start_mongo "/tmp/dz-$name-mongo.log"; then
    echo "environment failed (mongo)"; RESULTS+=("$dir/$base|environment failed (mongo)"); FAILED_FILES=$((FAILED_FILES+1)); stop_env; return
  fi
  local uri
  uri="$(cat "$URI_FILE")"
  if ! seed_db "$name" "$demo" "$uri"; then
    echo "environment failed (seed)"; RESULTS+=("$dir/$base|environment failed (seed)"); FAILED_FILES=$((FAILED_FILES+1)); stop_env; return
  fi
  if ! start_api "/tmp/dz-$name-api.log" "$uri"; then
    echo "environment failed (api)"; RESULTS+=("$dir/$base|environment failed (api)"); FAILED_FILES=$((FAILED_FILES+1)); stop_env; return
  fi
  if [ "$dir" = "ui" ]; then
    if ! start_web "/tmp/dz-$name-web.log"; then
      echo "environment failed (frontend)"; RESULTS+=("$dir/$base|environment failed (frontend)"); FAILED_FILES=$((FAILED_FILES+1)); stop_env; return
    fi
  fi

  node "$file" >"$out" 2>&1
  code=$?
  stop_env

  summary="$(grep -E '^(SUMMARY: [0-9]+/[0-9]+|===== [0-9]+/[0-9]+)' "$out" | tail -1 | sed -E 's/^SUMMARY: //; s/^===== //; s/ checks passed =====//; s/ claims verified//')"
  if [ -z "$summary" ]; then
    summary="crashed (exit $code), see $out"
    FAILED_FILES=$((FAILED_FILES+1))
  else
    local passed total
    passed="${summary%%/*}"
    total="$(echo "$summary" | sed -E 's#^[0-9]+/([0-9]+).*#\1#')"
    case "$passed$total" in
      *[!0-9]*) : ;;
      *) TOTAL_PASS=$((TOTAL_PASS+passed)); TOTAL_CHECKS=$((TOTAL_CHECKS+total)) ;;
    esac
    if [ "$code" -ne 0 ] || [ "$passed" != "$total" ]; then
      FAILED_FILES=$((FAILED_FILES+1))
    fi
  fi

  echo "$summary"
  if [ "$VERBOSE" -eq 1 ]; then
    sed 's/^/     /' "$out"
  else
    grep -E '^FAIL \|' "$out" | sed 's/^/     /'
    grep -E 'crashed|HARNESS ERROR|VERIFY ERROR' "$out" | sed 's/^/     /'
  fi
  RESULTS+=("$dir/$base|$summary")
}

preflight

FILES=()
while IFS= read -r f; do
  if [ -z "$FILTER" ] || [[ "$(basename "$f")" == *"$FILTER"* ]]; then
    FILES+=("$f")
  fi
done < <(ls "$HERE"/api/*.test.js "$HERE"/ui/*.test.js 2>/dev/null | sort)

if [ "${#FILES[@]}" -eq 0 ]; then
  echo "no check files matched '${FILTER}'. Files live in tests/api and tests/ui."
  exit 2
fi

echo "Doctor-Zone regression suite, $(git -C "$REPO" rev-parse --short HEAD 2>/dev/null || echo 'working tree')"
echo "API :$API_PORT  web :$WEB_PORT  mongo :$MONGO_PORT  ${#FILES[@]} file(s)"
echo

for file in "${FILES[@]}"; do
  run_file "$file"
done

echo
if [ "$FAILED_FILES" -eq 0 ]; then
  echo "ALL GREEN: $TOTAL_PASS/$TOTAL_CHECKS checks passed across ${#FILES[@]} file(s)"
  exit 0
fi
echo "FAILURES: $FAILED_FILES of ${#FILES[@]} file(s) did not come back green ($TOTAL_PASS/$TOTAL_CHECKS checks passed)"
for row in "${RESULTS[@]}"; do
  case "$row" in *"|"*) : ;; esac
done
exit 1
