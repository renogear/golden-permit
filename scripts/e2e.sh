#!/usr/bin/env bash
# Run every browser test (test/e2e_*.py) with the setup each one needs, and fail if any fails.
#   scripts/e2e.sh                 all tests
#   scripts/e2e.sh e2e_set e2e_team only these
# Needs: Chrome at /usr/bin/google-chrome, Python Playwright (pip install playwright; no browser download needed),
# qpdf and pdftoppm (poppler-utils), and `npm run setup-ocr` done.
set -uo pipefail
cd "$(dirname "$0")/.."
LOG=${E2E_LOG_DIR:-/tmp/gp-e2e}; mkdir -p "$LOG"
PIDS=()
# each server runs in its own process group (setsid), so the whole tree stops, not just npx
cleanup() { for p in "${PIDS[@]}"; do kill -- "-$p" 2>/dev/null || kill "$p" 2>/dev/null; done; }
trap cleanup EXIT

# Fixtures the tests read from /tmp (see each test's header)
pdftoppm -png -r 140 -singlefile public/samples/Sample-Floor-Plan.pdf /tmp/demo-plan
head -c 26000000 /dev/urandom > /tmp/gp-pad.bin   # makes a 26 MB plan set
qpdf public/samples/synthetic-test-plan.pdf --add-attachment /tmp/gp-pad.bin -- /tmp/big-set.pdf

# The app, built normally, on :8771
npx vite build --logLevel warn
setsid bash -c 'cd dist && exec python3 -m http.server 8771' >"$LOG/static.log" 2>&1 & PIDS+=($!)

# The backend-mode build and the real server with billing on (fake Stripe keys, nothing leaves the machine), on :8790
VITE_BACKEND=1 npx vite build --outDir /tmp/gp-dist-backend --emptyOutDir --logLevel warn
rm -rf /tmp/gp-fs-data
GP_DATA_DIR=/tmp/gp-fs-data GP_STATIC_DIR=/tmp/gp-dist-backend PORT=8790 GP_APP_URL=http://localhost:8790 \
  STRIPE_SECRET_KEY=sk_test_fake STRIPE_WEBHOOK_SECRET=whsec_fake STRIPE_PRICE_ID=price_fake GP_FREE_SETS=1 \
  setsid npx tsx server/index.ts >"$LOG/server.log" 2>&1 & PIDS+=($!)

for i in $(seq 1 60); do
  curl -sf -o /dev/null http://localhost:8771/index.html && curl -sf -o /dev/null http://localhost:8790/ && break
  sleep 1
done

TESTS=("$@"); [ ${#TESTS[@]} -eq 0 ] && TESTS=($(ls test/e2e_*.py | xargs -n1 basename | sed 's/\.py$//'))
failed=()
for t in "${TESTS[@]}"; do
  if timeout 300 python3 "test/$t.py" >"$LOG/$t.log" 2>&1; then echo "pass  $t"; else echo "FAIL  $t (log: $LOG/$t.log)"; tail -15 "$LOG/$t.log"; failed+=("$t"); fi
done
echo "${#TESTS[@]} browser tests, ${#failed[@]} failed"
[ ${#failed[@]} -eq 0 ]
