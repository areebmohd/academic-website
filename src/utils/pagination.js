const { TeacherAssignment } = require('../db/models');

function getPagination(query = {}) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 20));
  const offset = (page - 1) * limit;
  return { page, limit, offset };
}

async function getTeacherAssignedGroupIds(teacherId) {
  const rows = await TeacherAssignment.findAll({
    where: { teacher_id: teacherId },
    attributes: ['group_id'],
  });
  return [...new Set(rows.map((r) => r.group_id))];
}

module.exports = { getPagination, getTeacherAssignedGroupIds };
