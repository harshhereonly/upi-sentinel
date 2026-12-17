const mongoose = require('mongoose');
const ApiError = require('../utils/ApiError');
const logger = require('../config/logger');

function notFound(req, res, next) {
  next(new ApiError(404, 'NOT_FOUND', `Route ${req.method} ${req.originalUrl} not found`));
}

const send = (res, status, code, message, details) =>
  res.status(status).json({ success: false, error: { code, message, ...(details && { details }) } });

// Never leak stack traces or internal messages to clients.
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err instanceof ApiError) return send(res, err.status, err.code, err.message, err.details);
  if (err instanceof mongoose.Error.CastError) return send(res, 400, 'INVALID_ID', `Invalid ${err.path}`);
  if (err instanceof mongoose.Error.ValidationError) {
    const details = Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }));
    return send(res, 400, 'VALIDATION_ERROR', 'Document validation failed', details);
  }
  if (err?.code === 11000) return send(res, 409, 'CONFLICT', 'Resource already exists');
  if (err?.type === 'entity.parse.failed') return send(res, 400, 'BAD_JSON', 'Malformed JSON body');
  if (err?.type === 'entity.too.large') return send(res, 413, 'PAYLOAD_TOO_LARGE', 'Request body too large');
  logger.error({ err }, 'Unhandled error');
  return send(res, 500, 'INTERNAL', 'Internal server error');
}

module.exports = { notFound, errorHandler };
