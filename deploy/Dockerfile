# Whole demo in ONE container for free hosts (Hugging Face Spaces, Render, ...). Build from the repo root:
#   docker build -f deploy/Dockerfile -t upi-sentinel-demo .
# For a normal multi-container deployment use docker-compose.yml instead.
FROM node:24-slim AS web
WORKDIR /w
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM node:24-slim AS api
WORKDIR /b
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev

FROM mongo:7 AS mongo

FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 ML_ENV=production NODE_ENV=production \
    MODEL_VERSION=v1.2.0 PORT=7860 ARTIFACTS_DIR=/app/ml/artifacts STATIC_DIR=/app/web HOME=/tmp
RUN apt-get update && apt-get install -y --no-install-recommends libstdc++6 libcurl4 libssl3 liblzma5 && rm -rf /var/lib/apt/lists/*
COPY ml/requirements-serve.txt /tmp/req.txt
# The active model is a scikit-learn forest; leaving xgboost out saves several hundred MB.
RUN grep -v '^xgboost' /tmp/req.txt > /tmp/r.txt && pip install -r /tmp/r.txt
COPY --from=api /usr/local/bin/node /usr/local/bin/node
COPY --from=mongo /usr/bin/mongod /usr/local/bin/mongod
WORKDIR /app
COPY ml/src ./ml/src
COPY ml/service ./ml/service
COPY ml/artifacts/v1.2.0 ./ml/artifacts/v1.2.0
COPY backend/package.json ./backend/
COPY backend/src ./backend/src
COPY backend/scripts ./backend/scripts
COPY --from=api /b/node_modules ./backend/node_modules
COPY --from=web /w/dist ./web
COPY deploy/start.sh ./start.sh
RUN useradd --uid 1000 app && mkdir -p /data/db && chown -R app /data
USER app
EXPOSE 7860
CMD ["bash", "/app/start.sh"]
