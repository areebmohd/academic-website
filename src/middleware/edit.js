const { requireAuth } = require('./auth');
const { hasPermission } = require('../auth/permissions');
const { AppError, sendError } = require('../utils/errors');
const { logActivity } = require('../utils/activityLogger');

function checkEdit(condition, message) {
  if (!condition) throw new AppError(409, 'EDIT_CONFLICT', message);
}

// Edits can change only the fields explicitly exposed by the feature schema.
function registerEdit(router, path, model, schema, { permission, owns, prepare }) {
  router.put(path, requireAuth, async (req, res) => {
    const user = req.authUser;
    if (permission && ![permission].flat().some((p) => hasPermission(user.roles, p))) {
      return sendError(res, 403, 'FORBIDDEN', 'You cannot edit this record');
    }
    const parsed = schema.strict().safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0].message, parsed.error.flatten());
    }
    const item = await model.sequelize.transaction({ type: 'IMMEDIATE' }, async (transaction) => {
      const row = await model.findByPk(req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
      if (!row) throw new AppError(404, 'NOT_FOUND', 'Record not found');
      if (owns && !await owns(user, row, transaction)) throw new AppError(403, 'FORBIDDEN', 'You cannot edit this record');
      const fields = parsed.data;
      if (prepare) await prepare(row, fields, transaction, user);
      return row.update(fields, { transaction });
    });
    await logActivity({ userId: user.id, action: 'update', entityType: model.tableName, entityId: item.id });
    return res.json({ item, message: 'Changes saved' });
  });
}

module.exports = { registerEdit, checkEdit };
