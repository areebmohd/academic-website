const crypto = require('crypto');
const { sendError } = require('../utils/errors');

function ensureCsrfToken(req) {
  if (!req.session) return null;
  if (!req.session.csrfToken) {
    req.session.csrfToken = crypto.randomBytes(24).toString('hex');
  }
  return req.session.csrfToken;
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function csrfProtect(req, res, next) {
  if (SAFE_METHODS.has(req.method)) return next();

  const expected = req.session && req.session.csrfToken;
  const provided = req.get('x-csrf-token') || (req.body && req.body._csrf);

  if (!expected || !provided || expected !== provided) {
    return sendError(res, 403, 'CSRF_INVALID', 'Invalid or missing CSRF token');
  }
  return next();
}

module.exports = { ensureCsrfToken, csrfProtect };
