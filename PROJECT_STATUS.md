# Project Status

## Completed phases
- Phase 1 — Project planning (docs/PHASE_1_PLAN.md)
- Phase 2 — Development environment (verified 2026-12-16: backend↔MongoDB, Vite proxy, FastAPI health, tests pass)

## Current phase
- Awaiting approval to start Phase 3 — Dataset & ML

## Files created
- Root: README.md, PROJECT_STATUS.md, .gitignore, docker-compose.yml (mongo only, optional), docs/PHASE_1_PLAN.md
- backend: package.json, .env.example, src/{app.js, server.js}, src/config/{env,db,logger}.js,
  src/utils/ApiError.js, src/middleware/errorHandler.js, src/routes/health.routes.js, tests/integration/health.test.js
- frontend: Vite React template, vite.config.js (Tailwind + /api proxy), .env.example, src/index.css,
  src/api/client.js, src/App.jsx (temporary env-check screen)
- ml: requirements.txt, requirements.lock.txt, service/main.py, service/tests/test_health.py, folder skeleton

## Files modified
- README.md, PROJECT_STATUS.md

## Dependencies installed
- System: MongoDB Server 9.0.9 (Windows service "MongoDB"), Python 3.12.10 (winget)
- backend: express, mongoose, dotenv, zod, helmet, cors, pino, pino-http; dev: nodemon, jest, supertest
- frontend: react, react-router-dom, axios, recharts, socket.io-client, lucide-react, tailwindcss, @tailwindcss/vite
- ml (.venv, py3.12): pandas, numpy, scikit-learn 1.10, xgboost 3.4.1, imbalanced-learn, shap 0.54.1,
  matplotlib, seaborn, joblib, jupyter, fastapi, uvicorn, pydantic, pytest, httpx

## Known issues
- MongoDB listens on 127.0.0.1 only (not ::1) → always use 127.0.0.1 in MONGO_URI, not "localhost"
- Project is inside OneDrive: sync may slow/lock node_modules and .venv
- PaySim CSV not yet downloaded (needed for Phase 3)

## Next steps
- Phase 3: place PaySim at ml/data/raw/paysim.csv, EDA notebook, feature engineering, chronological split, model training
