const router = require('express').Router();
const { z } = require('zod');
const User = require('../models/User');
const { ROLES } = require('../models/constants');
const validate = require('../middleware/validate');
const { requireRole } = require('../middleware/auth');
const { idParams } = require('../validators/common');
const { paginationSchema, pageMeta } = require('../utils/pagination');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { audit } = require('../services/auditService');

// Lightweight list of active analysts/admins for assignment dropdowns (any signed-in user).
router.get('/assignable', asyncHandler(async (req, res) => {
  const users = await User.find({ isActive: true }).select('name email role').sort({ name: 1 }).lean();
  res.json({ success: true, data: users });
}));

router.use(requireRole('ADMIN'));

router.get('/', validate({ query: z.object({ ...paginationSchema, role: z.enum(ROLES).optional(), q: z.string().max(80).optional() }) }),
  asyncHandler(async (req, res) => {
    const { page, limit, role, q } = req.query;
    const filter = {};
    if (role) filter.role = role;
    if (q) {
      const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ name: rx }, { email: rx }];
    }
    const [items, total] = await Promise.all([
      User.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
      User.countDocuments(filter),
    ]);
    res.json({ success: true, data: items, meta: pageMeta(page, limit, total) });
  }));

router.patch('/:id', validate({ ...idParams, body: z.object({ role: z.enum(ROLES).optional(), isActive: z.boolean().optional() }).strict().refine((b) => Object.keys(b).length, 'nothing to update') }),
  asyncHandler(async (req, res) => {
    if (String(req.params.id) === String(req.user._id)) throw new ApiError(400, 'SELF_MODIFICATION', 'Admins cannot change their own role or status');
    const user = await User.findById(req.params.id);
    if (!user) throw new ApiError(404, 'NOT_FOUND', 'User not found');
    const before = { role: user.role, isActive: user.isActive };
    Object.assign(user, req.body);
    await user.save();
    if (before.isActive && !user.isActive) require('../services/eventBus').emit('user:deactivated', user._id);
    await audit({ req, action: 'USER_UPDATED', entityType: 'User', entityId: user._id, before, after: req.body });
    res.json({ success: true, data: user });
  }));

module.exports = router;
