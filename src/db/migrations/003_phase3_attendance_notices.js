const { DataTypes } = require('sequelize');

async function up(queryInterface) {
  await queryInterface.createTable('attendance', {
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
    subject_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: { model: 'subjects', key: 'id' },
      onDelete: 'SET NULL',
    },
    date: { type: DataTypes.STRING(20), allowNull: false },
    status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'present' },
    remarks: { type: DataTypes.STRING(255), allowNull: true },
    marked_by: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: { model: 'users', key: 'id' },
      onDelete: 'SET NULL',
    },
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  });

  await queryInterface.addIndex('attendance', ['group_id', 'date'], { name: 'idx_attendance_group_date' });
  await queryInterface.addIndex('attendance', ['student_id', 'date'], { name: 'idx_attendance_stu_date' });

  await queryInterface.createTable('notices', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    title: { type: DataTypes.STRING(200), allowNull: false },
    message: { type: DataTypes.TEXT, allowNull: false },
    target_type: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'all' },
    target_group_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: { model: 'groups', key: 'id' },
      onDelete: 'CASCADE',
    },
    target_user_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: { model: 'users', key: 'id' },
      onDelete: 'CASCADE',
    },
    attachment_path: { type: DataTypes.STRING(500), allowNull: true },
    created_by: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: { model: 'users', key: 'id' },
      onDelete: 'SET NULL',
    },
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  });

  await queryInterface.createTable('notice_recipients', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    notice_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'notices', key: 'id' },
      onDelete: 'CASCADE',
    },
    user_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'users', key: 'id' },
      onDelete: 'CASCADE',
    },
    is_read: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    read_at: { type: DataTypes.DATE, allowNull: true },
  });

  await queryInterface.addIndex('notice_recipients', ['notice_id', 'user_id'], {
    unique: true,
    name: 'idx_notice_recipients_unique',
  });
  await queryInterface.addIndex('notice_recipients', ['user_id', 'is_read'], {
    name: 'idx_notice_recipients_user_read',
  });
}

async function down(queryInterface) {
  await queryInterface.dropTable('notice_recipients');
  await queryInterface.dropTable('notices');
  await queryInterface.dropTable('attendance');
}

module.exports = { up, down };
