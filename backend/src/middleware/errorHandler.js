const ApiError = require('../utils/ApiError');
const logger = require('../config/logger');

function notFound(req, res, next) {
  next(new ApiError(404, 'NOT_FOUND', `Route ${req.method} ${req.originalUrl} not found`));
}

// Never leak stack traces or internal messages to clients.
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err instanceof ApiError) {
    return res.status(err.status).json({
      success: false,
      error: { code: err.code, message: err.message, ...(err.details && { details: err.details }) },
    });
  }
  logger.error({ err }, 'Unhandled error');
  return res.status(500).json({ success: false, error: { code: 'INTERNAL', message: 'Internal server error' } });
}

module.exports = { notFound, errorHandler };
