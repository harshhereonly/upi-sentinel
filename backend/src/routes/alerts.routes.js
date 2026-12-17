const router = require('express').Router();
const { z } = require('zod');
const Alert = require('../models/Alert');
const User = require('../models/User');
const { ALERT_STATUS, RISK_LEVELS, ALERT_TYPES } = require('../models/constants');
const validate = require('../middleware/validate');
const { idParams, objectId, csvEnum } = require('../validators/common');
const { paginationSchema, pageMeta } = require('../utils/pagination');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { assertTransition } = require('../services/alertService');
const { audit } = require('../services/auditService');
const bus = require('../services/eventBus');

const TXN_FIELDS = 'txnRef senderVpa receiverVpa amountPaise type initiatedAt assessment.riskScore assessment.riskLevel assessment.mlStatus label';

router.get('/', validate({ query: z.object({
  ...paginationSchema,
  status: csvEnum(ALERT_STATUS).optional(),
  severity: csvEnum(RISK_LEVELS).optional(),
  type: z.enum(ALERT_TYPES).optional(),
  assignedTo: z.union([z.literal('me'), z.literal('unassigned'), objectId]).optional(),
}) }), asyncHandler(async (req, res) => {
  const { page, limit, status, severity, type, assignedTo } = req.query;
  const filter = {};
  if (status) filter.status = { $in: status };
  if (severity) filter.severity = { $in: severity };
  if (type) filter.type = type;
  if (assignedTo === 'me') filter.assignedTo = req.user._id;
  else if (assignedTo === 'unassigned') filter.assignedTo = null;
  else if (assignedTo) filter.assignedTo = assignedTo;
  const [items, total] = await Promise.all([
    Alert.find(filter).select('-notes -history').populate('transaction', TXN_FIELDS).populate('assignedTo', 'name email')
      .sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    Alert.countDocuments(filter),
  ]);
  res.json({ success: true, data: items, meta: pageMeta(page, limit, total) });
}));

router.get('/:id', validate(idParams), asyncHandler(async (req, res) => {
  const alert = await Alert.findById(req.params.id)
    .populate('transaction', '-features')
    .populate('assignedTo', 'name email')
    .populate('notes.author', 'name')
    .populate('history.by', 'name')
    .populate('case', 'caseRef status');
  if (!alert) throw new ApiError(404, 'NOT_FOUND', 'Alert not found');
  res.json({ success: true, data: alert });
}));

router.patch('/:id', validate({ ...idParams, body: z.object({
  status: z.enum(ALERT_STATUS).optional(),
  assignedTo: objectId.nullable().optional(),
  note: z.string().trim().min(1).max(2000).optional(),
}).strict().refine((b) => Object.keys(b).length > 0, 'nothing to update') }), asyncHandler(async (req, res) => {
  const alert = await Alert.findById(req.params.id);
  if (!alert) throw new ApiError(404, 'NOT_FOUND', 'Alert not found');
  const { status, assignedTo, note } = req.body;
  const by = req.user._id;
  const before = { status: alert.status, assignedTo: alert.assignedTo };

  if (status && status !== alert.status) {
    assertTransition(alert.status, status, req.user.role);
    alert.history.push({ action: 'STATUS_CHANGED', from: alert.status, to: status, by });
    alert.status = status;
  }
  if (assignedTo !== undefined) {
    if (assignedTo && !(await User.exists({ _id: assignedTo, isActive: true }))) throw new ApiError(400, 'INVALID_ASSIGNEE', 'Assignee not found or inactive');
    alert.history.push({ action: 'ASSIGNED', from: alert.assignedTo ?? null, to: assignedTo, by });
    alert.assignedTo = assignedTo;
  }
  if (note) {
    alert.notes.push({ author: by, text: note });
    alert.history.push({ action: 'NOTE_ADDED', by });
  }
  await alert.save();
  await audit({ req, action: 'ALERT_UPDATED', entityType: 'Alert', entityId: alert._id, before, after: req.body });
  bus.emit('alert:updated', alert.toJSON());
  res.json({ success: true, data: alert });
}));

module.exports = router;
