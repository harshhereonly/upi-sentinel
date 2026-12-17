const router = require('express').Router();
const c = require('../controllers/auth.controller');
const v = require('../validators/auth.validators');
const validate = require('../middleware/validate');
const { requireAuth } = require('../middleware/auth');
const { authLimiter } = require('../middleware/rateLimit');
const asyncHandler = require('../utils/asyncHandler');

router.post('/register', authLimiter, validate(v.register), asyncHandler(c.register));
router.post('/login', authLimiter, validate(v.login), asyncHandler(c.login));
router.get('/me', requireAuth, c.me);
router.post('/logout', requireAuth, asyncHandler(c.logout));

module.exports = router;
