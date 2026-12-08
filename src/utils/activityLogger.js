const { ActivityLog } = require('../db/models');
const logger = require('./logger');

async function logActivity({ userId = null, action, entityType, entityId = null, details = null }) {
  try {
    await ActivityLog.create({
      user_id: userId,
      action,
      entity_type: entityType,
      entity_id: entityId !== null && entityId !== undefined ? String(entityId) : null,
      details_json: details ? JSON.stringify(details) : null,
    });
  } catch (err) {
    logger.warn({ err }, 'Failed to write activity log');
  }
}

module.exports = { logActivity };
