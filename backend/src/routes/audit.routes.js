const router = require('express').Router();
const { z } = require('zod');
const AuditLog = require('../models/AuditLog');
const validate = require('../middleware/validate');
const { requireRole } = require('../middleware/auth');
const { objectId } = require('../validators/common');
const { paginationSchema, pageMeta } = require('../utils/pagination');
const asyncHandler = require('../utils/asyncHandler');

router.get('/', requireRole('ADMIN'),
  validate({ query: z.object({ ...paginationSchema, entityType: z.string().max(40).optional(), entityId: objectId.optional(), actor: objectId.optional(), action: z.string().max(60).optional() }) }),
  asyncHandler(async (req, res) => {
    const { page, limit, ...rest } = req.query;
    const filter = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined));
    const [items, total] = await Promise.all([
      AuditLog.find(filter).populate('actor', 'name email role').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      AuditLog.countDocuments(filter),
    ]);
    res.json({ success: true, data: items, meta: pageMeta(page, limit, total) });
  }));

module.exports = router;
