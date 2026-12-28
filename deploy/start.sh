#!/bin/bash
# Starts MongoDB (unless MONGO_URI is given), the ML service and the backend. If any of them exits, the container exits.
# The site opens as soon as the database is ready; the model and the demo data finish loading behind it.
set -euo pipefail
rand() { python -c 'import secrets; print(secrets.token_hex(48))'; }
wait_port() { until (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; do sleep 0.5; done; }
export JWT_SECRET="${JWT_SECRET:-$(rand)}" ML_API_KEY="${ML_API_KEY:-$(rand)}"
export CLIENT_ORIGIN="${PUBLIC_URL:-${RENDER_EXTERNAL_URL:-http://localhost:$PORT}}" ML_SERVICE_URL=http://127.0.0.1:8000 ML_TIMEOUT_MS="${ML_TIMEOUT_MS:-3000}"
pids=()
if [ -z "${MONGO_URI:-}" ]; then
  echo "MONGO_URI not set: using a bundled database. Data is lost when the container restarts."
  mongod --dbpath /data/db --bind_ip 127.0.0.1 --wiredTigerCacheSizeGB 0.25 --quiet > /tmp/mongod.log 2>&1 &
  pids+=($!)
  export MONGO_URI=mongodb://127.0.0.1:27017/upi_sentinel
  wait_port 27017
fi
cd /app/backend
node scripts/seed.js
node src/server.js &
pids+=($!)
wait_port "$PORT"
echo "site open after ${SECONDS}s"
(cd /app/ml && exec uvicorn service.main:app --host 127.0.0.1 --port 8000 --workers "${ML_WORKERS:-1}" --no-access-log) &
pids+=($!)
(
  wait_port 8000
  echo "model ready after ${SECONDS}s"
  nice -n 10 node scripts/seedDemoTraffic.js || echo "demo traffic skipped"
  echo "demo data ready after ${SECONDS}s"
) &
wait -n "${pids[@]}" || true
echo "a service stopped; exiting so the host restarts the container"
exit 1
