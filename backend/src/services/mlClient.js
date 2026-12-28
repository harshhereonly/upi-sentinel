/**
 * HTTP client for the FastAPI ML service with a timeout and a simple circuit breaker.
 * It never invents a score: on any failure it throws MlUnavailableError and the caller applies the fallback policy.
 */
const env = require('../config/env');
const logger = require('../config/logger');

class MlUnavailableError extends Error {
  constructor(reason) {
    super(`ML service unavailable: ${reason}`);
    this.reason = reason;
  }
}

const FAILURE_THRESHOLD = 3;
const OPEN_MS = 30_000;
const breaker = { failures: 0, openUntil: 0 };

const headers = () => ({ 'Content-Type': 'application/json', ...(env.ML_API_KEY && { 'X-Internal-Key': env.ML_API_KEY }) });

async function call(path, { method = 'GET', body } = {}) {
  if (Date.now() < breaker.openUntil) throw new MlUnavailableError('circuit open after repeated failures');
  let res;
  try {
    res = await fetch(`${env.ML_SERVICE_URL}${path}`, {
      method,
      headers: headers(),
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(env.ML_TIMEOUT_MS),
    });
  } catch (err) {
    fail(err.name === 'TimeoutError' ? `timeout after ${env.ML_TIMEOUT_MS}ms` : 'connection failed');
  }
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    const reason = `HTTP ${res.status} ${text.slice(0, 200)}`;
    // A 4xx means this request was refused, not that the service is down: do not open the circuit for everyone.
    if (res.status < 500) throw new MlUnavailableError(reason);
    fail(reason);
  }
  breaker.failures = 0;
  return res.json();
}

function fail(reason) {
  breaker.failures += 1;
  if (breaker.failures >= FAILURE_THRESHOLD) {
    breaker.openUntil = Date.now() + OPEN_MS;
    logger.warn({ reason }, 'ML circuit breaker opened');
  }
  throw new MlUnavailableError(reason);
}

// 'auto' skips SHAP for low-probability transactions; explain() computes it when someone opens the transaction.
const predict = (features) => call('/predict?explain=auto', { method: 'POST', body: features });
const explain = (features) => call('/predict?explain=always', { method: 'POST', body: features });
const modelInfo = () => call('/model/info');
const modelReference = () => call('/model/reference');

async function health() {
  try {
    const res = await fetch(`${env.ML_SERVICE_URL}/health`, { signal: AbortSignal.timeout(env.ML_TIMEOUT_MS) });
    return await res.json();
  } catch {
    return { status: 'unreachable', model_loaded: false };
  }
}

const resetBreaker = () => { breaker.failures = 0; breaker.openUntil = 0; };

module.exports = { predict, explain, modelInfo, modelReference, health, resetBreaker, MlUnavailableError };
