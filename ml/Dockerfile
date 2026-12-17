# Inference service only. The trained model is NOT baked in: it is mounted read-only at /app/artifacts
# (models are large, git-ignored, and versioned separately from code).
FROM python:3.12-slim AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /app
COPY requirements-serve.txt .
RUN pip install -r requirements-serve.txt
COPY src/__init__.py src/config.py src/explain.py src/features.py ./src/
COPY service ./service
RUN useradd --system --uid 10001 ml && mkdir -p /app/artifacts && chown -R ml /app
USER ml
ENV ML_ENV=production MODEL_VERSION=v1.1.0
EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=5s --start-period=40s --retries=3 \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/health').status==200 else 1)"
CMD ["sh", "-c", "uvicorn service.main:app --host 0.0.0.0 --port 8000 --workers ${ML_WORKERS:-2}"]
