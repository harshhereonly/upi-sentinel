const router = require('express').Router();
const crypto = require('crypto');
const { z } = require('zod');
const FraudCase = require('../models/FraudCase');
const Alert = require('../models/Alert');
const Transaction = require('../models/Transaction');
const User = require('../models/User');
const { CASE_STATUS, PRIORITIES, DISPOSITIONS } = require('../models/constants');
const validate = require('../middleware/validate');
const { idParams, objectId, csvEnum } = require('../validators/common');
const { paginationSchema, pageMeta } = require('../utils/pagination');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { audit } = require('../services/auditService');
const bus = require('../services/eventBus');

const caseRef = () => `CASE-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
const DISPOSITION_TO_OUTCOME = { CONFIRMED_FRAUD: 'CONFIRMED_FRAUD', FALSE_POSITIVE: 'LEGITIMATE', INCONCLUSIVE: 'UNKNOWN' };

async function checkAssignee(id) {
  if (id && !(await User.exists({ _id: id, isActive: true }))) throw new ApiError(400, 'INVALID_ASSIGNEE', 'Assignee not found or inactive');
}

router.post('/', validate({ body: z.object({
  title: z.string().trim().min(3).max(140),
  alertIds: z.array(objectId).min(1).max(50),
  assignedTo: objectId.optional(),
  priority: z.enum(PRIORITIES).default('MEDIUM'),
  note: z.string().trim().min(1).max(2000).optional(),
}).strict() }), asyncHandler(async (req, res) => {
  const { title, alertIds, assignedTo, priority, note } = req.body;
  await checkAssignee(assignedTo);
  const ids = [...new Set(alertIds)];
  const alerts = await Alert.find({ _id: { $in: ids } });
  if (alerts.length !== ids.length) throw new ApiError(400, 'INVALID_ALERTS', 'One or more alerts do not exist');
  const linked = alerts.filter((a) => a.case);
  if (linked.length) throw new ApiError(409, 'ALERT_ALREADY_IN_CASE', 'Some alerts already belong to a case', linked.map((a) => a._id));

  const by = req.user._id;
  const fc = await FraudCase.create({
    caseRef: caseRef(), title, priority, assignedTo, createdBy: by,
    alerts: ids, transactions: alerts.map((a) => a.transaction),
    notes: note ? [{ author: by, text: note }] : [],
    history: [{ action: 'CREATED', to: 'OPEN', by }],
  });
  for (const a of alerts) {
    a.case = fc._id;
    if (['OPEN', 'ACKNOWLEDGED'].includes(a.status)) {
      a.history.push({ action: 'STATUS_CHANGED', from: a.status, to: 'ESCALATED', by });
      a.status = 'ESCALATED';
    }
    a.history.push({ action: 'LINKED_TO_CASE', to: fc.caseRef, by });
    await a.save();
  }
  await audit({ req, action: 'CASE_CREATED', entityType: 'FraudCase', entityId: fc._id, after: { title, alertIds: ids, priority } });
  bus.emit('case:updated', fc.toJSON());
  res.status(201).json({ success: true, data: fc });
}));

router.get('/', validate({ query: z.object({
  ...paginationSchema,
  status: csvEnum(CASE_STATUS).optional(),
  assignedTo: z.union([z.literal('me'), objectId]).optional(),
  disposition: z.enum(DISPOSITIONS).optional(),
}) }), asyncHandler(async (req, res) => {
  const { page, limit, status, assignedTo, disposition } = req.query;
  const filter = {};
  if (status) filter.status = { $in: status };
  if (assignedTo) filter.assignedTo = assignedTo === 'me' ? req.user._id : assignedTo;
  if (disposition) filter.disposition = disposition;
  const [items, total] = await Promise.all([
    FraudCase.find(filter).select('-notes -history').populate('assignedTo', 'name').populate('createdBy', 'name')
      .sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    FraudCase.countDocuments(filter),
  ]);
  res.json({ success: true, data: items, meta: pageMeta(page, limit, total) });
}));

router.get('/:id', validate(idParams), asyncHandler(async (req, res) => {
  const fc = await FraudCase.findById(req.params.id)
    .populate('alerts', 'type severity status createdAt')
    .populate('transactions', '-features')
    .populate('assignedTo', 'name email').populate('createdBy', 'name')
    .populate('notes.author', 'name').populate('history.by', 'name');
  if (!fc) throw new ApiError(404, 'NOT_FOUND', 'Case not found');
  res.json({ success: true, data: fc });
}));

router.patch('/:id', validate({ ...idParams, body: z.object({
  status: z.enum(CASE_STATUS).optional(),
  assignedTo: objectId.nullable().optional(),
  priority: z.enum(PRIORITIES).optional(),
  note: z.string().trim().min(1).max(2000).optional(),
  findings: z.string().trim().max(5000).optional(),
  disposition: z.enum(DISPOSITIONS).optional(),
}).strict().refine((b) => Object.keys(b).length > 0, 'nothing to update') }), asyncHandler(async (req, res) => {
  const fc = await FraudCase.findById(req.params.id);
  if (!fc) throw new ApiError(404, 'NOT_FOUND', 'Case not found');
  const body = req.body;
  const by = req.user._id;
  const onlyNote = Object.keys(body).every((k) => k === 'note');
  if (fc.status === 'CLOSED' && !onlyNote) throw new ApiError(409, 'CASE_CLOSED', 'Closed cases can only receive notes');
  if (body.status === 'CLOSED' && !(body.disposition || fc.disposition)) {
    throw new ApiError(400, 'DISPOSITION_REQUIRED', 'A disposition is required to close a case');
  }
  const before = { status: fc.status, assignedTo: fc.assignedTo, priority: fc.priority, disposition: fc.disposition };

  if (body.assignedTo !== undefined) {
    await checkAssignee(body.assignedTo);
    fc.history.push({ action: 'ASSIGNED', from: fc.assignedTo ?? null, to: body.assignedTo, by });
    fc.assignedTo = body.assignedTo;
  }
  for (const field of ['priority', 'findings', 'disposition']) {
    if (body[field] !== undefined && body[field] !== fc[field]) {
      fc.history.push({ action: `${field.toUpperCase()}_CHANGED`, from: field === 'findings' ? undefined : fc[field], to: field === 'findings' ? undefined : body[field], by });
      fc[field] = body[field];
    }
  }
  if (body.note) {
    fc.notes.push({ author: by, text: body.note });
    fc.history.push({ action: 'NOTE_ADDED', by });
  }
  const closing = body.status === 'CLOSED' && fc.status !== 'CLOSED';
  if (body.status && body.status !== fc.status) {
    fc.history.push({ action: 'STATUS_CHANGED', from: fc.status, to: body.status, by });
    fc.status = body.status;
  }
  if (closing) fc.closedAt = new Date();
  await fc.save();

  if (closing) {
    // The analyst's disposition becomes the ground-truth label — the only source of "confirmed fraud".
    const outcome = DISPOSITION_TO_OUTCOME[fc.disposition];
    await Transaction.updateMany({ _id: { $in: fc.transactions } },
      { $set: { 'label.outcome': outcome, 'label.case': fc._id, 'label.labelledAt': new Date() } });
    const alertStatus = fc.disposition === 'FALSE_POSITIVE' ? 'DISMISSED' : 'RESOLVED';
    const alerts = await Alert.find({ _id: { $in: fc.alerts }, status: { $nin: ['RESOLVED', 'DISMISSED'] } });
    for (const a of alerts) {
      a.history.push({ action: 'STATUS_CHANGED', from: a.status, to: alertStatus, by, at: new Date() });
      a.status = alertStatus;
      await a.save();
    }
  }
  await audit({ req, action: closing ? 'CASE_CLOSED' : 'CASE_UPDATED', entityType: 'FraudCase', entityId: fc._id, before, after: body });
  bus.emit('case:updated', fc.toJSON());
  res.json({ success: true, data: fc });
}));

module.exports = router;
