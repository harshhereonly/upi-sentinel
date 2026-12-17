/**
 * Hybrid risk engine: combines the supervised model, the anomaly detector and the rules into one 0–100 score.
 *
 * Why not use the raw probability directly? The model was trained on down-sampled, class-weighted data, so its
 * probabilities are inflated. Instead we map them through the two thresholds chosen on validation data:
 *   p < highRecallThr          → 0.00 – 0.60
 *   highRecallThr ≤ p < thr    → 0.60 – 0.85
 *   p ≥ thr (max-F1 threshold) → 0.85 – 1.00
 */
function mlComponent(p, thr, highRecallThr) {
  const lo = Math.min(highRecallThr, thr);
  if (p >= thr) return 0.85 + 0.15 * ((p - thr) / Math.max(1 - thr, 1e-9));
  if (p >= lo) return 0.6 + 0.25 * ((p - lo) / Math.max(thr - lo, 1e-9));
  return 0.6 * (p / Math.max(lo, 1e-9));
}

function ruleFloor(ruleScore, levels) {
  if (ruleScore >= (levels.ruleHighFloor ?? 85)) return 'HIGH';
  if (ruleScore >= (levels.ruleMediumFloor ?? 50)) return 'MEDIUM';
  return 'LOW';
}

function levelFor(score, levels) {
  if (score >= levels.critical) return 'CRITICAL';
  if (score >= levels.high) return 'HIGH';
  if (score >= levels.medium) return 'MEDIUM';
  return 'LOW';
}

const round = (x, d = 2) => Math.round(x * 10 ** d) / 10 ** d;
const LEVEL_ORDER = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
const maxLevel = (a, b) => (LEVEL_ORDER.indexOf(a) >= LEVEL_ORDER.indexOf(b) ? a : b);

/**
 * @param ml   ML response or null when unavailable
 * @param rules { ruleScore, triggeredRules }
 * @param cfg  active RiskConfig
 */
function combine({ ml, rules, cfg }) {
  const { weights, levels } = cfg;

  if (!ml) {
    // Fallback: rules only, and never below MEDIUM — an unscored payment needs human review, not a silent pass.
    const riskScore = round(Math.max(levels.medium, rules.ruleScore));
    const riskLevel = maxLevel(levelFor(riskScore, levels), ruleFloor(rules.ruleScore, levels));
    return { riskScore, riskLevel, mlComponent: null, mlStatus: 'UNAVAILABLE' };
  }

  const mlc = mlComponent(ml.fraud_probability, ml.threshold, ml.threshold_high_recall ?? ml.threshold);
  const total = weights.ml + weights.anomaly + weights.rules || 1;
  const raw = (weights.ml * mlc + weights.anomaly * ml.anomaly_score + weights.rules * (rules.ruleScore / 100)) / total;
  const riskScore = round(100 * Math.min(1, raw));
  let riskLevel = levelFor(riskScore, levels);
  // A model score above its validated threshold is always at least HIGH, whatever the other signals say.
  if (ml.fraud_probability >= ml.threshold) riskLevel = maxLevel(riskLevel, 'HIGH');
  // Strong behavioural evidence is never averaged away by a quiet model. One rule (max 30 pts) cannot reach
  // either floor; MEDIUM needs at least two rules, HIGH needs three or more independent patterns.
  riskLevel = maxLevel(riskLevel, ruleFloor(rules.ruleScore, levels));
  return { riskScore, riskLevel, mlComponent: round(mlc, 4), mlStatus: 'OK' };
}

module.exports = { combine, mlComponent, levelFor, ruleFloor };
