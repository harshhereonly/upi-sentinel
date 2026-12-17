/**
 * Transaction-graph analysis: accounts are nodes, payments are directed edges (sender → receiver).
 * Surfaces structures that single-transaction scoring misses:
 *  - fan-in hubs (many distinct senders → one receiver): possible mule / collection accounts
 *  - fan-out hubs (one sender → many new receivers): possible account takeover or layering
 *  - ego network of any account for investigation
 */
const Transaction = require('../models/Transaction');

const FLAGGED = ['HIGH', 'CRITICAL'];
const flaggedExpr = { $cond: [{ $in: ['$assessment.riskLevel', FLAGGED] }, 1, 0] };

async function hubs(hours, limit = 15) {
  const since = new Date(Date.now() - hours * 3600e3);
  const match = { $match: { initiatedAt: { $gte: since } } };
  const side = (key, other) => [
    match,
    { $group: { _id: `$${key}`, counterparties: { $addToSet: `$${other}` }, txns: { $sum: 1 }, amountPaise: { $sum: '$amountPaise' },
      flagged: { $sum: flaggedExpr }, maxRisk: { $max: '$assessment.riskScore' }, first: { $min: '$initiatedAt' }, last: { $max: '$initiatedAt' } } },
    { $project: { _id: 0, vpa: '$_id', distinct: { $size: '$counterparties' }, txns: 1, amount: { $divide: ['$amountPaise', 100] }, flagged: 1, maxRisk: 1, first: 1, last: 1 } },
    { $match: { distinct: { $gte: 3 } } },
    { $sort: { distinct: -1, flagged: -1 } },
    { $limit: limit },
  ];
  const [fanIn, fanOut, totals] = await Promise.all([
    Transaction.aggregate(side('receiverVpa', 'senderVpa')),
    Transaction.aggregate(side('senderVpa', 'receiverVpa')),
    Transaction.aggregate([match, { $group: { _id: null, edges: { $sum: 1 }, senders: { $addToSet: '$senderVpa' }, receivers: { $addToSet: '$receiverVpa' } } },
      { $project: { _id: 0, edges: 1, senders: { $size: '$senders' }, receivers: { $size: '$receivers' }, accounts: { $size: { $setUnion: ['$senders', '$receivers'] } } } }]),
  ]);
  const spanMin = (h) => Math.max(1, Math.round((new Date(h.last) - new Date(h.first)) / 60000));
  return {
    hours,
    totals: totals[0] || { edges: 0, senders: 0, receivers: 0, accounts: 0 },
    fanIn: fanIn.map((h) => ({ ...h, spanMinutes: spanMin(h) })),
    fanOut: fanOut.map((h) => ({ ...h, spanMinutes: spanMin(h) })),
  };
}

async function egoNetwork(vpa, hours) {
  const since = new Date(Date.now() - hours * 3600e3);
  const edgeGroup = (match, from, to) => Transaction.aggregate([
    { $match: { ...match, initiatedAt: { $gte: since } } },
    { $group: { _id: { from: `$${from}`, to: `$${to}` }, txns: { $sum: 1 }, amountPaise: { $sum: '$amountPaise' }, maxRisk: { $max: '$assessment.riskScore' },
      flagged: { $sum: flaggedExpr }, confirmed: { $sum: { $cond: [{ $eq: ['$label.outcome', 'CONFIRMED_FRAUD'] }, 1, 0] } }, last: { $max: '$initiatedAt' } } },
    { $sort: { amountPaise: -1 } },
    { $limit: 40 },
  ]);
  const [incoming, outgoing] = await Promise.all([
    edgeGroup({ receiverVpa: vpa }, 'senderVpa', 'receiverVpa'),
    edgeGroup({ senderVpa: vpa }, 'senderVpa', 'receiverVpa'),
  ]);
  const edges = [...incoming, ...outgoing].map((e) => ({ from: e._id.from, to: e._id.to, txns: e.txns, amount: e.amountPaise / 100,
    maxRisk: e.maxRisk, flagged: e.flagged, confirmed: e.confirmed, last: e.last }));
  const counterparties = [...new Set(edges.flatMap((e) => [e.from, e.to]).filter((v) => v !== vpa))];
  // Degree of each counterparty across the whole window: shows whether a neighbour is itself a hub.
  const degrees = await Transaction.aggregate([
    { $match: { initiatedAt: { $gte: since }, $or: [{ senderVpa: { $in: counterparties } }, { receiverVpa: { $in: counterparties } }] } },
    { $project: { pair: [{ k: '$senderVpa', dir: 'out' }, { k: '$receiverVpa', dir: 'in' }] } },
    { $unwind: '$pair' }, { $match: { 'pair.k': { $in: counterparties } } },
    { $group: { _id: '$pair.k', in: { $sum: { $cond: [{ $eq: ['$pair.dir', 'in'] }, 1, 0] } }, out: { $sum: { $cond: [{ $eq: ['$pair.dir', 'out'] }, 1, 0] } } } },
  ]);
  const deg = Object.fromEntries(degrees.map((d) => [d._id, { in: d.in, out: d.out }]));
  return {
    vpa,
    hours,
    summary: {
      inbound: { counterparties: incoming.length, txns: incoming.reduce((s, e) => s + e.txns, 0), amount: incoming.reduce((s, e) => s + e.amountPaise, 0) / 100 },
      outbound: { counterparties: outgoing.length, txns: outgoing.reduce((s, e) => s + e.txns, 0), amount: outgoing.reduce((s, e) => s + e.amountPaise, 0) / 100 },
    },
    nodes: [{ id: vpa, role: 'focus' }, ...counterparties.map((id) => ({ id, role: incoming.some((e) => e._id.from === id) ? 'sender' : 'receiver', degree: deg[id] || { in: 0, out: 0 } }))],
    edges,
  };
}

module.exports = { hubs, egoNetwork };
