const AuditLog = require('../models/AuditLog');
const logger = require('../config/logger');

// Audit failures are logged but never break the user's request.
async function audit({ req, actor, action, entityType, entityId, before, after }) {
  try {
    await AuditLog.create({ actor: actor ?? req?.user?._id, action, entityType, entityId, before, after, ip: req?.ip });
  } catch (err) {
    logger.error({ err, action }, 'Failed to write audit log');
  }
}

module.exports = { audit };
