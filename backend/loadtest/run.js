/**
 * Load test (local only). Run against a backend started with a separate DB and RATE_LIMIT_DISABLED=true:
 *   node loadtest/run.js [baseUrl]
 * Creates its own throwaway analyst, then measures:
 *   1. GET  /api/health             — HTTP baseline
 *   2. GET  /api/transactions       — authenticated read (Mongo query + JWT + user lookup)
 *   3. POST /api/transactions       — full scoring path (features → ML service → rules → alerts → DB)
 * Results are written to loadtest/results.json. Numbers depend on the machine; report them as measured, not as capacity claims.
 */
const autocannon = require('autocannon');
const fs = require('fs');
const path = require('path');

const base = process.argv[2] || 'http://127.0.0.1:5000';
const DURATION = Number(process.env.LT_DURATION || 20);

const run = (opts) => new Promise((resolve, reject) => {
  const inst = autocannon({ duration: DURATION, ...opts }, (err, r) => (err ? reject(err) : resolve(r)));
  autocannon.track(inst, { renderProgressBar: false, renderResultsTable: false });
});

const summary = (name, conns, r) => ({
  name, connections: conns, durationSec: DURATION,
  requests: r.requests.total, rps: Math.round(r.requests.average),
  latencyMs: { p50: r.latency.p50, p90: r.latency.p90, p99: r.latency.p99, max: r.latency.max },
  non2xx: r.non2xx, errors: r.errors, timeouts: r.timeouts,
});

(async () => {
  const email = `load${Date.now()}@test.local`;
  const password = 'LoadTest12345';
  const reg = await fetch(`${base}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Load tester', email, password }) });
  const { data } = await reg.json();
  const auth = { authorization: `Bearer ${data.token}`, 'content-type': 'application/json' };
  let i = 0;
  const results = [];

  results.push(summary('GET /api/health', 50, await run({ url: `${base}/api/health`, connections: 50 })));
  results.push(summary('GET /api/transactions', 50, await run({ url: `${base}/api/transactions?limit=20`, connections: 50, headers: auth })));
  for (const conns of [10, 50]) {
    results.push(summary('POST /api/transactions (scored)', conns, await run({
      url: `${base}/api/transactions`, connections: conns, method: 'POST', headers: auth,
      setupClient: (client) => client.setBody(JSON.stringify({ senderVpa: `lt${i++ % 500}@simbank`, receiverVpa: `lr${i % 97}@demopay`, amount: 100 + (i % 5000), type: 'P2P' })),
      requests: [{ setupRequest: (req) => ({ ...req, body: JSON.stringify({ senderVpa: `lt${i++ % 500}@simbank`, receiverVpa: `lr${(i * 7) % 997}@demopay`, amount: 100 + (i % 5000), type: 'P2P' }) }) }],
    })));
  }
  const health = await (await fetch(`${base}/api/health?deep=1`)).json();
  const out = { measuredAt: new Date().toISOString(), base, node: process.version, results, mlAfterTest: health.data.ml };
  fs.writeFileSync(path.join(__dirname, 'results.json'), JSON.stringify(out, null, 2));
  console.table(results.map((r) => ({ test: r.name, conns: r.connections, rps: r.rps, p50: r.latencyMs.p50, p99: r.latencyMs.p99, non2xx: r.non2xx, errors: r.errors })));
})().catch((e) => { console.error(e); process.exit(1); });
