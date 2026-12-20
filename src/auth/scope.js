const { Op } = require('sequelize');
const { Enrollment, TeacherAssignment, NoticeRecipient } = require('../db/models');
const { getTeacherAssignedGroupIds } = require('../utils/pagination');

async function teaches(user, groupId) {
  return user.roles.includes('admin') || Boolean(await TeacherAssignment.count({
    where: { teacher_id: user.id, group_id: groupId },
  }));
}

async function enrolled(studentId, groupId) {
  return Boolean(await Enrollment.count({ where: { student_id: studentId, group_id: groupId, status: 'active' } }));
}

async function teachesStudent(user, studentId) {
  return user.roles.includes('admin') || enrolled(studentId, { [Op.in]: await getTeacherAssignedGroupIds(user.id) });
}

async function canReadNotice(user, notice) {
  return notice && (user.roles.includes('admin') || notice.created_by === user.id || notice.target_type === 'all'
    || Boolean(await NoticeRecipient.count({ where: { user_id: user.id, notice_id: notice.id } })));
}

module.exports = { teaches, enrolled, teachesStudent, canReadNotice };
