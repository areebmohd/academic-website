/**
 * Ensure the request has an authenticated user session.
 */
function requireAuth(req, res, next) {
  if (!req.session || !req.session.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  return next();
}

/**
 * Ensure the authenticated user has one of the allowed roles.
 */
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.session || !req.session.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (!allowedRoles.includes(req.session.user.role)) {
      return res.status(403).json({ error: 'Access denied for your role' });
    }
    return next();
  };
}

module.exports = { requireAuth, requireRole };
