const { ml, setup, teardown, reset, makeUser, api, txn } = require('../helpers');
const Transaction = require('../../src/models/Transaction');

beforeAll(setup);
afterAll(teardown);
beforeEach(reset);

describe('transaction → alert → case workflow', () => {
  let analyst;
  beforeAll(async () => { analyst = await makeUser('ANALYST'); });

  it('validates transaction input', async () => {
    const a = api(analyst.token);
    expect((await a.post('/api/transactions', txn({ amount: -5 }))).status).toBe(400);
    expect((await a.post('/api/transactions', txn({ receiverVpa: 'alice@simbank' }))).status).toBe(400);
    expect((await a.post('/api/transactions', txn({ senderVpa: 'not-a-vpa' }))).status).toBe(400);
    expect((await a.post('/api/transactions', txn({ initiatedAt: new Date(Date.now() + 3600e3).toISOString() }))).status).toBe(400);
  });

  it('scores a low-risk transaction without creating an alert', async () => {
    const res = await api(analyst.token).post('/api/transactions', txn());
    expect(res.status).toBe(201);
    const t = res.body.data.transaction;
    expect(t.status).toBe('ASSESSED');
    expect(t.amount).toBe(1500);
    expect(t.assessment.riskLevel).toBe('LOW');
    expect(t.assessment.modelVersion).toBe('test-model');
    expect(res.body.data.alert).toBeNull();
  });

  it('high model score → HIGH/CRITICAL + HIGH_RISK alert with explanation stored', async () => {
    ml.mode = 'high';
    const res = await api(analyst.token).post('/api/transactions', txn({ receiverVpa: 'mule1@demopay', amount: 45000 }));
    const t = res.body.data.transaction;
    expect(['HIGH', 'CRITICAL']).toContain(t.assessment.riskLevel);
    expect(t.assessment.explanation[0].feature).toBe('hour_of_day');
    expect(res.body.data.alert.type).toBe('HIGH_RISK');
  });

  it('ML down → never silently legitimate: MEDIUM+, UNAVAILABLE, review alert', async () => {
    ml.mode = 'error';
    const res = await api(analyst.token).post('/api/transactions', txn({ receiverVpa: 'shop@demopay' }));
    const t = res.body.data.transaction;
    expect(t.assessment.mlStatus).toBe('UNAVAILABLE');
    expect(t.assessment.fraudProbability).toBeNull();
    expect(t.assessment.riskLevel).not.toBe('LOW');
    expect(res.body.data.alert.type).toBe('MODEL_UNAVAILABLE');
  });

  it('ML timeout is handled the same way', async () => {
    ml.mode = 'slow';
    const res = await api(analyst.token).post('/api/transactions', txn({ receiverVpa: 'slow@demopay' }));
    expect(res.body.data.transaction.assessment.mlStatus).toBe('UNAVAILABLE');
    expect(res.body.data.transaction.assessment.mlError).toMatch(/timeout/);
  });

  it('velocity rule fires from real history, and features use only past transactions', async () => {
    const a = api(analyst.token);
    const base = Date.now() - 5 * 60e3;
    let last;
    for (let i = 0; i < 5; i++) {
      last = await a.post('/api/transactions', txn({ senderVpa: 'burst@simbank', receiverVpa: `p${i}@demopay`, amount: 500,
        initiatedAt: new Date(base + i * 30e3).toISOString() }));
    }
    const t = last.body.data.transaction;
    expect(t.features.sender_prev_txn_count).toBe(4);
    expect(t.assessment.triggeredRules.map((r) => r.code)).toEqual(expect.arrayContaining(['VELOCITY_BURST', 'FAN_OUT']));
    // Two rules (55 pts) with a quiet model -> MEDIUM: reviewed, but not alerted.
    expect(t.assessment.riskLevel).toBe('MEDIUM');
  });

  it('lists with filters, pagination and analysis endpoint', async () => {
    const a = api(analyst.token);
    const list = await a.get('/api/transactions?riskLevel=high,critical&limit=5');
    expect(list.status).toBe(200);
    expect(list.body.data.every((t) => ['HIGH', 'CRITICAL'].includes(t.assessment.riskLevel))).toBe(true);
    expect(list.body.meta.limit).toBe(5);
    expect((await a.get('/api/transactions?riskLevel=EXTREME')).status).toBe(400);
    const id = list.body.data[0]._id;
    const an = await a.get(`/api/transactions/${id}/analysis`);
    expect(an.body.data.alert).not.toBeNull();
    expect((await a.get('/api/transactions/123')).status).toBe(400);
    expect((await a.get('/api/transactions/507f1f77bcf86cd799439011')).status).toBe(404);
  });

  it('alert lifecycle enforces valid transitions and keeps history', async () => {
    const a = api(analyst.token);
    const alerts = await a.get('/api/alerts?type=HIGH_RISK');
    const id = alerts.body.data[0]._id;
    const ack = await a.patch(`/api/alerts/${id}`, { status: 'ACKNOWLEDGED', assignedTo: analyst.user._id, note: 'Looking into it' });
    expect(ack.status).toBe(200);
    expect((await a.patch(`/api/alerts/${id}`, { status: 'OPEN' })).status).toBe(409); // analyst cannot reopen
    const full = await a.get(`/api/alerts/${id}`);
    expect(full.body.data.history.map((h) => h.action)).toEqual(expect.arrayContaining(['CREATED', 'STATUS_CHANGED', 'ASSIGNED', 'NOTE_ADDED']));
  });

  it('case: escalates alerts, requires disposition, labels transactions, feeds confirmed-fraud metrics', async () => {
    const a = api(analyst.token);
    const alerts = await a.get('/api/alerts?type=HIGH_RISK');
    const alertId = alerts.body.data[0]._id;
    const created = await a.post('/api/cases', { title: 'Suspected mule account', alertIds: [alertId], priority: 'HIGH' });
    expect(created.status).toBe(201);
    expect((await a.post('/api/cases', { title: 'dup', alertIds: [alertId] })).status).toBe(409);
    const caseId = created.body.data._id;
    expect((await a.get(`/api/alerts/${alertId}`)).body.data.status).toBe('ESCALATED');

    const noDisp = await a.patch(`/api/cases/${caseId}`, { status: 'CLOSED' });
    expect(noDisp.status).toBe(400);
    const closed = await a.patch(`/api/cases/${caseId}`, { status: 'CLOSED', disposition: 'CONFIRMED_FRAUD', findings: 'Receiver is a mule' });
    expect(closed.status).toBe(200);
    expect((await a.patch(`/api/cases/${caseId}`, { priority: 'LOW' })).status).toBe(409);

    const t = await Transaction.findById(created.body.data.transactions[0]);
    expect(t.label.outcome).toBe('CONFIRMED_FRAUD');
    expect((await a.get(`/api/alerts/${alertId}`)).body.data.status).toBe('RESOLVED');

    const ov = (await a.get('/api/analytics/overview')).body.data;
    expect(ov.confirmedFraud).toBe(1);
    expect(ov.flaggedTransactions).toBeGreaterThanOrEqual(1);
    const perf = (await a.get('/api/analytics/model-performance')).body.data;
    expect(perf.online.confusionMatrix.tp).toBe(1);
  });

  it('simulator, dry-run predict and analytics endpoints respond', async () => {
    const a = api(analyst.token);
    const sim = await a.post('/api/transactions/simulate', { scenario: 'mule', count: 9 });
    expect(sim.status).toBe(201);
    expect(sim.body.data.created).toBe(9);
    const lastMule = sim.body.data.transactions[8];
    expect(lastMule.assessment.triggeredRules.map((r) => r.code)).toContain('MULE_FAN_IN');

    const before = await Transaction.countDocuments();
    const dry = await a.post('/api/fraud/predict', txn({ receiverVpa: 'dry@demopay' }));
    expect(dry.body.data.stored).toBe(false);
    expect(await Transaction.countDocuments()).toBe(before);

    for (const url of ['/api/fraud/analytics', '/api/analytics/trends?days=7', '/api/analytics/risk-distribution', '/api/model/versions', '/api/model/performance']) {
      expect((await a.get(url)).status).toBe(200);
    }
  });
});

describe('explanations on demand', () => {
  it('fills a missing explanation when the transaction is opened, and stores it', async () => {
    const Transaction = require('../../src/models/Transaction');
    const { token } = await makeUser('ANALYST');
    const { body } = await api(token).post('/api/transactions', txn());
    const id = body.data.transaction._id;
    await Transaction.updateOne({ _id: id }, { $set: { 'assessment.explanation': [] } });
    const res = await api(token).get(`/api/transactions/${id}/analysis`);
    expect(res.status).toBe(200);
    expect(res.body.data.assessment.explanation.length).toBeGreaterThan(0);
    expect((await Transaction.findById(id)).assessment.explanation.length).toBeGreaterThan(0);
  });
});
