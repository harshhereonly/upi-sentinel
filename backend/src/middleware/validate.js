const ApiError = require('../utils/ApiError');

// Validates and REPLACES req.body / req.query / req.params with the parsed (typed, defaulted) values.
const validate = (schemas) => (req, res, next) => {
  for (const part of ['params', 'query', 'body']) {
    if (!schemas[part]) continue;
    const result = schemas[part].safeParse(req[part] ?? {});
    if (!result.success) {
      const details = result.error.issues.map((i) => ({ field: [part, ...i.path].join('.'), message: i.message }));
      return next(new ApiError(400, 'VALIDATION_ERROR', 'Request validation failed', details));
    }
    // Express 5 exposes req.query via a getter, so define the parsed value explicitly.
    Object.defineProperty(req, part, { value: result.data, writable: true, configurable: true, enumerable: true });
  }
  next();
};

module.exports = validate;
