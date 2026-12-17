/**
 * Re-implements ml/src/features.py from MongoDB history, using ONLY transactions initiated before this one.
 * Must stay in sync with the model's feature_spec (see GET /api/model/versions).
 * Also computes extra "context" counts used by the rule engine (not model inputs).
 */
const Transaction = require('../models/Transaction');
const { TYPE_TO_MODEL } = require('../models/constants');

const HOUR_MS = 3600 * 1000;
const istHour = (date) =>
  Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Kolkata' }).format(date));

async function buildFeatures(txn, ruleCfg) {
  const t = txn.initiatedAt;
  const amount = txn.amountPaise / 100;
  const before = { $lt: t };
  const since = (min) => ({ $gte: new Date(t.getTime() - min * 60000), $lt: t });

  const [senderAgg, pairExists, receiverAgg, velocityCount, fanOutReceivers, fanInSenders] = await Promise.all([
    Transaction.aggregate([
      { $match: { senderVpa: txn.senderVpa, initiatedAt: before } },
      { $group: { _id: null, n: { $sum: 1 }, sum: { $sum: '$amountPaise' }, last: { $max: '$initiatedAt' } } },
    ]),
    Transaction.exists({ senderVpa: txn.senderVpa, receiverVpa: txn.receiverVpa, initiatedAt: before }),
    Transaction.aggregate([
      { $match: { receiverVpa: txn.receiverVpa, initiatedAt: before } },
      { $group: { _id: null, n: { $sum: 1 }, sum: { $sum: '$amountPaise' } } },
    ]),
    Transaction.countDocuments({ senderVpa: txn.senderVpa, initiatedAt: since(ruleCfg.velocityWindowMin) }),
    Transaction.distinct('receiverVpa', { senderVpa: txn.senderVpa, initiatedAt: since(ruleCfg.fanOutWindowMin) }),
    Transaction.distinct('senderVpa', { receiverVpa: txn.receiverVpa, initiatedAt: since(ruleCfg.fanInWindowMin) }),
  ]);

  const s = senderAgg[0] || { n: 0, sum: 0, last: null };
  const r = receiverAgg[0] || { n: 0, sum: 0 };
  const prevMean = s.n ? s.sum / 100 / s.n : null;

  const features = {
    type: TYPE_TO_MODEL[txn.type],
    log_amount: Math.log1p(amount),
    hour_of_day: istHour(t),
    sender_prev_txn_count: s.n,
    sender_prev_mean_amount_log: Math.log1p(prevMean ?? 0),
    amount_to_sender_mean: prevMean ? Math.min(amount / prevMean, 1000) : -1,
    hours_since_sender_last_txn: s.last ? (t - s.last) / HOUR_MS : -1,
    is_new_receiver_for_sender: pairExists ? 0 : 1,
    receiver_prev_in_count: r.n,
    receiver_prev_in_amount_log: Math.log1p(r.sum / 100),
  };

  // Counts INCLUDE the current transaction so "N in window" reads naturally.
  const otherSenders = new Set(fanInSenders);
  otherSenders.add(txn.senderVpa);
  const receivers = new Set(fanOutReceivers);
  receivers.add(txn.receiverVpa);
  const context = {
    amount,
    senderPrevMean: prevMean,
    velocityCount: velocityCount + 1,
    distinctReceivers: receivers.size,
    receiverDistinctSenders: otherSenders.size,
  };
  return { features, context };
}

module.exports = { buildFeatures, istHour };
