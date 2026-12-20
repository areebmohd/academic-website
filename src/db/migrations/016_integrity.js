const { DataTypes: D } = require('sequelize');

async function up(q, transaction) {
  const options = { transaction };
  await q.createTable('sessions', {
    sid: { type: D.STRING(36), primaryKey: true },
    expires: D.DATE, data: D.TEXT, createdAt: D.DATE, updatedAt: D.DATE,
  }, options);
  await q.addIndex('sessions', ['expires'], options);
  await q.createTable('quiz_starts', {
    quiz_id: { type: D.INTEGER, primaryKey: true, references: { model: 'quizzes', key: 'id' }, onDelete: 'CASCADE' },
    student_id: { type: D.INTEGER, primaryKey: true, references: { model: 'students', key: 'id' }, onDelete: 'CASCADE' },
    deadline: { type: D.DATE, allowNull: false },
  }, options);
  await q.addColumn('payments', 'request_key', { type: D.STRING(80), allowNull: true }, options);
  await q.addIndex('payments', ['request_key'], { transaction, unique: true });
  // NULL subjects represent daily attendance and need their own unique index.
  const keys = ['student_id', 'group_id', 'date'];
  await q.addIndex('attendance', keys, {
    transaction, name: 'attendance_daily_unique', unique: true, where: { subject_id: null },
  });
  await q.addIndex('attendance', [...keys, 'subject_id'], {
    transaction, name: 'attendance_subject_unique', unique: true,
  });
  await q.bulkUpdate('fee_assignments', { status: 'paid' }, { net_amount: 0, paid_amount: 0 }, options);
}

module.exports = { up, transactional: true };
