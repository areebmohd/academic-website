const { sendError } = require('../utils/errors');

function validateBody(schema) {
  return (req, res, next) => {
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid request data', parsed.error.flatten());
    }
    req.validatedBody = parsed.data;
    return next();
  };
}

module.exports = { validateBody };
