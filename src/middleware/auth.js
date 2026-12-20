const { User, Role } = require('../db/models');
const { hasPermission, getPermissionsForRoles } = require('../auth/permissions');
const { getEffectiveConfig } = require('../config/instituteConfig');
const { sendError } = require('../utils/errors');

async function requireAuth(req, res, next) {
  try {
    if (!req.session || !req.session.user || !req.session.user.id) {
      return sendError(res, 401, 'UNAUTHORIZED', 'Authentication required');
    }

    const user = await User.findByPk(req.session.user.id, {
      include: [{ model: Role, as: 'roles', through: { attributes: [] } }],
    });

    if (!user || !user.is_active) {
      req.session.destroy(() => {});
      return sendError(res, 401, 'ACCOUNT_INACTIVE', 'Account is disabled or no longer exists');
    }

    if (user.token_version !== req.session.user.tokenVersion) {
      req.session.destroy(() => {});
      return sendError(res, 401, 'SESSION_REVOKED', 'Session has been logged out');
    }

    const roleNames = (user.roles || []).map((r) => r.name);
    req.authUser = {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      avatar_path: user.avatar_path || null,
      roles: roleNames,
      permissions: getPermissionsForRoles(roleNames),
      tokenVersion: user.token_version,
    };

    return next();
  } catch (err) {
    return next(err);
  }
}

function requirePermission(action) {
  return async (req, res, next) => {
    if (!req.authUser) {
      return requireAuth(req, res, (err) => {
        if (err) return next(err);
        if (!hasPermission(req.authUser.roles, action)) {
          return sendError(res, 403, 'FORBIDDEN', `Missing permission: ${action}`);
        }
        return next();
      });
    }

    if (!hasPermission(req.authUser.roles, action)) {
      return sendError(res, 403, 'FORBIDDEN', `Missing permission: ${action}`);
    }
    return next();
  };
}

function requireFeature(moduleKey) {
  return async (req, res, next) => {
    try {
      const cfg = await getEffectiveConfig();
      if (!cfg.modules || !cfg.modules[moduleKey]) {
        return sendError(res, 404, 'MODULE_DISABLED', `The ${moduleKey} module is disabled`);
      }
      req.instituteConfig = cfg;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

module.exports = { requireAuth, requirePermission, requireFeature };
