#!/usr/bin/env bash
# Prepares everything the regression suite needs: dependencies and the two
# builds it runs (backend/dist, frontend/.next). Safe to re-run.
#
#   ./setup.sh
#
# Then: ./run_suite.sh
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/.." && pwd)"
# The pages bake this in at build time, so the browser checks talk to the same
# API the runner starts. Change DZ_API_URL only together with DZ_API_PORT.
API_URL="${DZ_API_URL:-http://localhost:5055/api}"
CHROME="${DZ_CHROME:-/usr/bin/google-chrome}"

echo "== repo      $REPO"
echo "== commit    $(git -C "$REPO" rev-parse --short HEAD 2>/dev/null || echo 'not a git checkout')"

echo "== backend dependencies"
if [ ! -d "$REPO/backend/node_modules" ]; then
  (cd "$REPO/backend" && npm ci --no-audit --no-fund)
else
  echo "   already installed"
fi

echo "== backend build"
(cd "$REPO/backend" && npx tsc)
echo "   dist/server.js, dist/seed.js, dist/seedDemo.js"

echo "== frontend dependencies"
if [ ! -d "$REPO/frontend/node_modules" ]; then
  (cd "$REPO/frontend" && npm ci --no-audit --no-fund)
else
  echo "   already installed"
fi

echo "== frontend build (NEXT_PUBLIC_API_URL=$API_URL)"
(cd "$REPO/frontend" && NEXT_PUBLIC_API_URL="$API_URL" npm run build)

echo "== suite dependencies"
if [ ! -d "$HERE/node_modules/mongodb-memory-server" ] || [ ! -d "$HERE/node_modules/puppeteer-core" ]; then
  (cd "$HERE" && npm install --no-audit --no-fund)
else
  echo "   already installed"
fi

echo "== headless browser"
if [ -x "$CHROME" ]; then
  echo "   $CHROME"
else
  echo "   no browser at $CHROME"
  echo "   install Chrome/Chromium, or point DZ_CHROME at one, before running the ui check."
fi

echo "== ready"
echo "   ./run_suite.sh            every check"
echo "   ./run_suite.sh analytics  only files whose name contains 'analytics'"
