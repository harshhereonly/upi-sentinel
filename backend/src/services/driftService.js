/**
 * Drift monitoring with the Population Stability Index (PSI).
 * Compares the inputs and scores of recent live transactions with the model's TRAINING distribution
 * (ml/artifacts/<version>/reference.json, served by the ML service).
 *
 *   PSI = Σ (live% − train%) · ln(live% / train%)      <0.10 stable · 0.10–0.25 moderate · >0.25 significant
 *
 * Bin rule mirrors ml/src/reference.py: bin index = number of cut points strictly below the value.
 */
const Transaction = require('../models/Transaction');
const ModelVersion = require('../models/ModelVersion');
const mlClient = require('./mlClient');
const ApiError = require('../utils/ApiError');

const EPS = 1e-4;
const refCache = new Map();

const binIndex = (cuts, v) => cuts.reduce((n, c) => n + (c < v ? 1 : 0), 0);
const status = (psi) => (psi == null ? 'n/a' : psi < 0.1 ? 'STABLE' : psi < 0.25 ? 'MODERATE' : 'SIGNIFICANT');

function psi(expected, actual) {
  return expected.reduce((s, e, i) => {
    const a = Math.max(actual[i], EPS);
    const x = Math.max(e, EPS);
    return s + (a - x) * Math.log(a / x);
  }, 0);
}

function compareNumeric(ref, values) {
  const counts = new Array(ref.cuts.length + 1).fill(0);
  for (const v of values) counts[binIndex(ref.cuts, v)] += 1;
  const live = counts.map((c) => c / values.length);
  const value = psi(ref.proportions, live);
  return { psi: Math.round(value * 1000) / 1000, status: status(value), bins: ref.proportions.map((p, i) => ({
    bin: i === 0 ? `≤ ${ref.cuts[0]}` : i === ref.cuts.length ? `> ${ref.cuts.at(-1)}` : `${ref.cuts[i - 1]} – ${ref.cuts[i]}`, train: p, live: live[i],
  })) };
}

function compareCategorical(ref, values) {
  const cats = Object.keys(ref.proportions);
  const live = cats.map((c) => values.filter((v) => v === c).length / values.length);
  const value = psi(cats.map((c) => ref.proportions[c]), live);
  return { psi: Math.round(value * 1000) / 1000, status: status(value), bins: cats.map((c, i) => ({ bin: c, train: ref.proportions[c], live: live[i] })) };
}

async function getReference(version) {
  if (refCache.has(version)) return refCache.get(version);
  let ref;
  try {
    ref = await mlClient.modelReference();
  } catch (err) {
    throw new ApiError(503, 'ML_UNAVAILABLE', `Cannot load reference distribution: ${err.reason || err.message}`);
  }
  if (ref.version !== version) throw new ApiError(409, 'MODEL_MISMATCH', `ML service serves ${ref.version} but ${version} is active`);
  refCache.set(version, ref);
  return ref;
}

async function computeDrift(window) {
  const active = await ModelVersion.findOne({ isActive: true }).lean();
  if (!active) throw new ApiError(404, 'NOT_FOUND', 'No active model');
  const txns = await Transaction.find({ 'assessment.modelVersion': active.version, 'assessment.mlStatus': 'OK' })
    .select('features assessment.fraudProbability assessment.anomalyScore initiatedAt').sort({ initiatedAt: -1 }).limit(window).lean();
  const base = { modelVersion: active.version, window, sampleSize: txns.length,
    thresholds: { stable: '< 0.10', moderate: '0.10 – 0.25', significant: '> 0.25' } };
  if (txns.length < 50) return { ...base, insufficientData: true, message: 'Need at least 50 ML-scored transactions for a meaningful PSI.' };

  const ref = await getReference(active.version);
  const features = Object.entries(ref.features).map(([name, r]) => {
    const values = txns.map((t) => t.features?.[name]).filter((v) => v !== undefined && v !== null);
    return { feature: name, ...(r.categorical ? compareCategorical(r, values) : compareNumeric(r, values)) };
  }).sort((a, b) => b.psi - a.psi);
  const scores = Object.entries(ref.scores).map(([name, r]) => ({
    score: name, ...compareNumeric(r, txns.map((t) => (name === 'fraud_probability' ? t.assessment.fraudProbability : t.assessment.anomalyScore))),
  }));
  const worst = Math.max(...features.map((f) => f.psi));
  return {
    ...base,
    from: txns.at(-1).initiatedAt,
    to: txns[0].initiatedAt,
    overall: status(worst),
    features,
    scores,
    note: 'Live traffic is simulated UPI-style data while the model was trained on PaySim, so some drift is expected by design.',
  };
}

module.exports = { computeDrift, psi, binIndex };
