# Deployment guide

> Status: Verified 2026-12-19: all 5 containers build and report healthy; through nginx on :8080 — login, ML scoring (3/3 night-payee txns HIGH with mlStatus OK), Socket.IO events (3/3 received), Redis connected and holding rate-limit counters, SPA routes served. The single-container demo (section 3) was tested locally at 512 MB / 1 CPU.

UPI Sentinel is a **simulated** fraud-analytics prototype. Deploy it only as a demo: it holds no real payment data and must
not be connected to any real UPI/bank system.

## Architecture in Docker

```
browser ──HTTPS──► reverse proxy (TLS) ──► web (nginx: SPA + /api + /socket.io proxy) :8080
                                              │
                                              ▼
                                   backend (Express + Socket.IO)
                                    │        │          │
                                  mongo    redis      ml (FastAPI, model mounted read-only)
```
Only `web` publishes a port. Mongo, Redis and the ML service are reachable only on the Compose network.

## 1. Single VM with Docker Compose (recommended for this project)

Any Linux VM with 2 vCPU / 4 GB RAM (the RF model + SHAP is the heaviest part).

```bash
git clone <your repo> upi-sentinel && cd upi-sentinel
# The trained model is git-ignored: copy ml/artifacts/v1.2.0/ from your training machine
#   (metadata.json, metrics.json, model.joblib, iforest.joblib, reference.json)
cp .env.docker.example .env     # then fill in JWT_SECRET, ML_API_KEY, seed passwords, PUBLIC_URL
docker compose up -d --build
docker compose run --rm backend node scripts/seed.js
docker compose run --rm backend node scripts/registerModels.js v1.2.0
docker compose ps               # all services "healthy"
```

### TLS
Put a TLS-terminating proxy in front of port 8080, e.g. Caddy (automatic Let's Encrypt):
```
sentinel.example.com {
  reverse_proxy 127.0.0.1:8080
}
```
Set `PUBLIC_URL=https://sentinel.example.com` and bind web to localhost (`WEB_PORT=127.0.0.1:8080`) so it is only reachable via the proxy.
Note: the backend trusts exactly **one** proxy hop for client IPs (rate limiting / audit). With Caddy → nginx there are two;
either let Caddy be the only proxy (point it straight at the backend for `/api` and `/socket.io`) or raise `trust proxy` accordingly.

### Operations
| Task | Command |
|---|---|
| Logs | `docker compose logs -f backend ml` |
| Update | `git pull && docker compose up -d --build` |
| New model | copy `ml/artifacts/<v>/`, set `MODEL_VERSION=<v>` in `.env`, `docker compose up -d ml`, then `registerModels.js <v>` |
| Backup DB | `docker compose exec mongo mongodump --archive > backup-$(date +%F).archive` |
| Scale ML | `ML_WORKERS=4` in `.env` (≈45–50 scored txns/s measured on a 12-thread laptop with 4 workers) |

## 2. Managed platforms (alternative)
- **Database:** MongoDB Atlas free tier → set `MONGO_URI`.
- **Redis:** optional; any managed Redis → `REDIS_URL` (only needed with 2+ backend instances).
- **ML + backend:** any container host (Render, Railway, Fly.io, Azure Container Apps) using `ml/Dockerfile` and
  `backend/Dockerfile`. The ML container needs the model files: bake a private image with them, or mount a volume.
- **Frontend:** the `frontend/Dockerfile` image, or the static `dist/` on any static host with `VITE_API_BASE_URL`
  set to the backend URL at build time (then set backend `CLIENT_ORIGIN` to the frontend origin).
- WebSockets must be supported by the host for live updates (otherwise Socket.IO falls back to polling).

## 3. Free single-container demo
`deploy/Dockerfile` packs the SPA, backend, ML service and a MongoDB into one image (about 340–370 MB RAM in use). It fills itself with simulated
traffic on start. Without `MONGO_URI` the data is lost on every restart; set it (e.g. MongoDB Atlas) to keep data.
- **Render:** New → Blueprint → pick this repo (`render.yaml`). It creates two services: `upi-sentinel-live` (static frontend, never sleeps) and
  `upi-sentinel` (backend container, sleeps after 15 idle minutes). The frontend wakes the backend and shows a waiting message.
  At 0.1 CPU / 512 MB locally, the backend answered after 54 s, the model after 134 s, and the demo data finished after 314 s.
- `KEEP_AWAKE_MINUTES` is 30, which does **not** prevent sleep on Render; a value under 15 does, at about 744 of the free monthly hours.
- **Anywhere else:** `docker build -f deploy/Dockerfile -t upi-sentinel-demo . && docker run -p 7860:7860 upi-sentinel-demo`
- Set `TRUST_PROXY_HOPS` to the host's real number of proxies, and `PUBLIC_URL` to the public address.
- Admin account: set `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`. Visitors can register as analysts.

## Production checklist
- [ ] `JWT_SECRET` ≥ 32 random bytes, `ML_API_KEY` random — the backend refuses to start otherwise
- [ ] Demo passwords chosen by you, not committed; demo accounts clearly labelled
- [ ] HTTPS only; `PUBLIC_URL` / `CLIENT_ORIGIN` set to the exact origin
- [ ] Mongo/Redis/ML not exposed publicly (Compose default)
- [ ] `RATE_LIMIT_DISABLED` unset (refused in production)
- [ ] "SYNTHETIC DATA" banner visible; README states no real UPI/NPCI integration
- [ ] Backups scheduled for the Mongo volume
