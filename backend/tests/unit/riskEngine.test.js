const { combine, mlComponent } = require('../../src/services/riskEngine');
const { evaluateRules } = require('../../src/services/ruleEngine');
const { DEFAULT_RISK_CONFIG: cfg } = require('../../src/services/riskConfigService');

const ml = (p, anomaly = 0.2) => ({ fraud_probability: p, threshold: 0.99, threshold_high_recall: 0.75, anomaly_score: anomaly });
const noRules = { ruleScore: 0, triggeredRules: [] };

describe('riskEngine', () => {
  it('maps probability through validated thresholds monotonically', () => {
    expect(mlComponent(0, 0.99, 0.75)).toBe(0);
    expect(mlComponent(0.75, 0.99, 0.75)).toBeCloseTo(0.6);
    expect(mlComponent(0.99, 0.99, 0.75)).toBeCloseTo(0.85);
    expect(mlComponent(1, 0.99, 0.75)).toBeCloseTo(1);
    const xs = [0, 0.2, 0.5, 0.75, 0.9, 0.99, 0.995, 1].map((p) => mlComponent(p, 0.99, 0.75));
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
  });

  it('model above threshold is always at least HIGH', () => {
    expect(['HIGH', 'CRITICAL']).toContain(combine({ ml: ml(0.991, 0), rules: noRules, cfg }).riskLevel);
  });

  it('a single rule (max 30 pts) cannot reach MEDIUM or HIGH when the model is quiet', () => {
    expect(combine({ ml: ml(0.0, 0), rules: { ruleScore: 30, triggeredRules: [] }, cfg }).riskLevel).toBe('LOW');
  });

  it('two rules force at least MEDIUM, three or more independent patterns force HIGH', () => {
    expect(combine({ ml: ml(0.0, 0), rules: { ruleScore: 55, triggeredRules: [] }, cfg }).riskLevel).toBe('MEDIUM');
    expect(combine({ ml: ml(0.0, 0), rules: { ruleScore: 85, triggeredRules: [] }, cfg }).riskLevel).toBe('HIGH');
  });

  it('ML unavailable falls back to rules with a MEDIUM floor', () => {
    const r = combine({ ml: null, rules: noRules, cfg });
    expect(r.mlStatus).toBe('UNAVAILABLE');
    expect(r.riskLevel).toBe('MEDIUM');
  });
});

describe('ruleEngine', () => {
  const base = { features: { hour_of_day: 14, is_new_receiver_for_sender: 0, sender_prev_txn_count: 10 },
    context: { amount: 1000, senderPrevMean: 900, velocityCount: 1, distinctReceivers: 1, receiverDistinctSenders: 1 } };

  it('a large amount by itself triggers nothing for a known sender and receiver', () => {
    const r = evaluateRules({ ...base, context: { ...base.context, amount: 900000 } }, cfg.rules);
    expect(r.triggeredRules).toHaveLength(0);
  });

  it('amount spike only counts with a new receiver', () => {
    const r = evaluateRules({ features: { ...base.features, is_new_receiver_for_sender: 1 }, context: { ...base.context, amount: 9000 } }, cfg.rules);
    expect(r.triggeredRules.map((x) => x.code)).toContain('NEW_RECEIVER_AMOUNT_SPIKE');
  });

  it('caps rule score at 100', () => {
    const r = evaluateRules({ features: { hour_of_day: 2, is_new_receiver_for_sender: 1, sender_prev_txn_count: 0 },
      context: { amount: 90000, senderPrevMean: null, velocityCount: 20, distinctReceivers: 20, receiverDistinctSenders: 20 } }, cfg.rules);
    expect(r.ruleScore).toBe(100);
  });
});
