#!/bin/bash
# Starts MongoDB (unless MONGO_URI is given), the ML service and the backend. If any of them exits, the container exits.
set -euo pipefail
rand() { python -c 'import secrets; print(secrets.token_hex(48))'; }
export JWT_SECRET="${JWT_SECRET:-$(rand)}" ML_API_KEY="${ML_API_KEY:-$(rand)}"
export CLIENT_ORIGIN="${PUBLIC_URL:-${RENDER_EXTERNAL_URL:-http://localhost:$PORT}}" ML_SERVICE_URL=http://127.0.0.1:8000 ML_TIMEOUT_MS="${ML_TIMEOUT_MS:-3000}"
if [ -z "${MONGO_URI:-}" ]; then
  echo "MONGO_URI not set: using a bundled database. Data is lost when the container restarts."
  mongod --dbpath /data/db --bind_ip 127.0.0.1 --wiredTigerCacheSizeGB 0.25 --quiet > /tmp/mongod.log 2>&1 &
  export MONGO_URI=mongodb://127.0.0.1:27017/upi_sentinel
fi
(cd /app/ml && exec uvicorn service.main:app --host 127.0.0.1 --port 8000 --workers "${ML_WORKERS:-1}" --no-access-log) &
for _ in $(seq 90); do
  python -c "import urllib.request as u; u.urlopen('http://127.0.0.1:8000/health')" 2>/dev/null && break
  sleep 1
done
cd /app/backend
node scripts/seed.js
node scripts/seedDemoTraffic.js || echo "demo traffic skipped"
node src/server.js &
wait -n
exit 1
