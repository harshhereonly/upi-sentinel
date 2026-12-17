const router = require('express').Router();
const c = require('../controllers/transaction.controller');
const v = require('../validators/transaction.validators');
const validate = require('../middleware/validate');
const { simulateLimiter } = require('../middleware/rateLimit');
const { idParams } = require('../validators/common');
const asyncHandler = require('../utils/asyncHandler');

router.post('/', validate(v.create), asyncHandler(c.create));
router.post('/simulate', simulateLimiter, validate(v.simulate), asyncHandler(c.simulate));
router.get('/', validate(v.list), asyncHandler(c.list));
router.get('/:id', validate(idParams), asyncHandler(c.getOne));
router.get('/:id/analysis', validate(idParams), asyncHandler(c.analysis));

module.exports = router;
