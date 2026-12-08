const { DataTypes } = require('sequelize');

async function up(queryInterface) {
  await queryInterface.createTable('groups', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    name: { type: DataTypes.STRING(120), allowNull: false },
    section: { type: DataTypes.STRING(60), allowNull: true },
    academic_session: { type: DataTypes.STRING(64), allowNull: false, defaultValue: '2026-27' },
    is_archived: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  });

  await queryInterface.addIndex('groups', ['is_archived'], { name: 'idx_groups_archived' });

  await queryInterface.createTable('subjects', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    name: { type: DataTypes.STRING(120), allowNull: false },
    code: { type: DataTypes.STRING(40), allowNull: true },
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  });

  await queryInterface.createTable('group_subjects', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    group_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'groups', key: 'id' },
      onDelete: 'CASCADE',
    },
    subject_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'subjects', key: 'id' },
      onDelete: 'CASCADE',
    },
  });

  await queryInterface.addIndex('group_subjects', ['group_id', 'subject_id'], {
    unique: true,
    name: 'idx_group_subjects_unique',
  });

  await queryInterface.createTable('teacher_assignments', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    teacher_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'users', key: 'id' },
      onDelete: 'CASCADE',
    },
    group_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'groups', key: 'id' },
      onDelete: 'CASCADE',
    },
    subject_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'subjects', key: 'id' },
      onDelete: 'CASCADE',
    },
  });

  await queryInterface.addIndex('teacher_assignments', ['teacher_id', 'group_id', 'subject_id'], {
    unique: true,
    name: 'idx_teacher_assign_unique',
  });
  await queryInterface.addIndex('teacher_assignments', ['teacher_id'], { name: 'idx_teacher_assign_teacher' });
  await queryInterface.addIndex('teacher_assignments', ['group_id'], { name: 'idx_teacher_assign_group' });

  await queryInterface.createTable('students', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    user_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      unique: true,
      references: { model: 'users', key: 'id' },
      onDelete: 'CASCADE',
    },
    roll_number: { type: DataTypes.STRING(60), allowNull: false, unique: true },
    dob: { type: DataTypes.STRING(30), allowNull: true },
    address: { type: DataTypes.TEXT, allowNull: true },
    photo_path: { type: DataTypes.STRING(500), allowNull: true },
    guardian_name: { type: DataTypes.STRING(150), allowNull: true },
    guardian_phone: { type: DataTypes.STRING(40), allowNull: true },
    guardian_email: { type: DataTypes.STRING(150), allowNull: true },
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  });

  await queryInterface.addIndex('students', ['roll_number'], { name: 'idx_students_roll' });
  await queryInterface.addIndex('students', ['user_id'], { name: 'idx_students_user' });

  await queryInterface.createTable('enrollments', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    student_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'students', key: 'id' },
      onDelete: 'CASCADE',
    },
    group_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'groups', key: 'id' },
      onDelete: 'CASCADE',
    },
    academic_session: { type: DataTypes.STRING(64), allowNull: false, defaultValue: '2026-27' },
    status: { type: DataTypes.STRING(30), allowNull: false, defaultValue: 'active' },
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  });

  await queryInterface.addIndex('enrollments', ['student_id', 'status'], { name: 'idx_enrollments_stu_status' });
  await queryInterface.addIndex('enrollments', ['group_id'], { name: 'idx_enrollments_group' });

  await queryInterface.createTable('timetable_slots', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    group_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'groups', key: 'id' },
      onDelete: 'CASCADE',
    },
    subject_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'subjects', key: 'id' },
      onDelete: 'CASCADE',
    },
    teacher_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: { model: 'users', key: 'id' },
      onDelete: 'SET NULL',
    },
    day_of_week: { type: DataTypes.STRING(20), allowNull: false },
    period_time: { type: DataTypes.STRING(60), allowNull: false },
    room: { type: DataTypes.STRING(40), allowNull: true },
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  });

  await queryInterface.addIndex('timetable_slots', ['group_id'], { name: 'idx_timetable_group' });

  await queryInterface.createTable('user_documents', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    user_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'users', key: 'id' },
      onDelete: 'CASCADE',
    },
    doc_type: { type: DataTypes.STRING(40), allowNull: false, defaultValue: 'other' },
    title: { type: DataTypes.STRING(150), allowNull: false },
    file_path: { type: DataTypes.STRING(500), allowNull: false },
    mime_type: { type: DataTypes.STRING(100), allowNull: true },
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  });

  await queryInterface.addIndex('user_documents', ['user_id'], { name: 'idx_user_documents_user' });
}

async function down(queryInterface) {
  await queryInterface.dropTable('user_documents');
  await queryInterface.dropTable('timetable_slots');
  await queryInterface.dropTable('enrollments');
  await queryInterface.dropTable('students');
  await queryInterface.dropTable('teacher_assignments');
  await queryInterface.dropTable('group_subjects');
  await queryInterface.dropTable('subjects');
  await queryInterface.dropTable('groups');
}

module.exports = { up, down };
