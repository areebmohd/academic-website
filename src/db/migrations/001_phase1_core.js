const { DataTypes } = require('sequelize');

async function up(queryInterface) {
  await queryInterface.createTable('settings', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    institute_type: { type: DataTypes.STRING(32), allowNull: false, defaultValue: 'school' },
    institute_name: { type: DataTypes.STRING(200), allowNull: false, defaultValue: 'My Institute' },
    short_code: { type: DataTypes.STRING(8), allowNull: false, defaultValue: 'MI' },
    logo_path: { type: DataTypes.STRING(500), allowNull: true },
    signature_path: { type: DataTypes.STRING(500), allowNull: true },
    address: { type: DataTypes.TEXT, allowNull: true },
    phone: { type: DataTypes.STRING(50), allowNull: true },
    email: { type: DataTypes.STRING(150), allowNull: true },
    labels_json: { type: DataTypes.TEXT, allowNull: false },
    grading_type: { type: DataTypes.STRING(32), allowNull: false, defaultValue: 'percentage' },
    academic_session: { type: DataTypes.STRING(64), allowNull: false, defaultValue: '2026-27' },
    working_days_json: { type: DataTypes.TEXT, allowNull: false },
    holidays_json: { type: DataTypes.TEXT, allowNull: false },
    modules_json: { type: DataTypes.TEXT, allowNull: false },
    parent_contact: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    low_attendance_threshold: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 75 },
    is_setup_complete: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  });

  await queryInterface.createTable('users', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    name: { type: DataTypes.STRING(150), allowNull: false },
    email: { type: DataTypes.STRING(150), allowNull: false, unique: true },
    phone: { type: DataTypes.STRING(40), allowNull: true, unique: true },
    password_hash: { type: DataTypes.STRING(255), allowNull: false },
    is_active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    token_version: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
    deleted_at: { type: DataTypes.DATE, allowNull: true },
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  });

  await queryInterface.addIndex('users', ['email'], { name: 'idx_users_email' });
  await queryInterface.addIndex('users', ['phone'], { name: 'idx_users_phone' });

  await queryInterface.createTable('roles', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    name: { type: DataTypes.STRING(40), allowNull: false, unique: true },
  });

  await queryInterface.createTable('user_roles', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    user_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'users', key: 'id' },
      onDelete: 'CASCADE',
    },
    role_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'roles', key: 'id' },
      onDelete: 'CASCADE',
    },
  });

  await queryInterface.addIndex('user_roles', ['user_id', 'role_id'], {
    unique: true,
    name: 'idx_user_roles_unique',
  });

  await queryInterface.createTable('password_resets', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    user_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'users', key: 'id' },
      onDelete: 'CASCADE',
    },
    otp_hash: { type: DataTypes.STRING(255), allowNull: false },
    expires_at: { type: DataTypes.DATE, allowNull: false },
    used_at: { type: DataTypes.DATE, allowNull: true },
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  });

  await queryInterface.addIndex('password_resets', ['user_id'], { name: 'idx_password_resets_user' });
}

async function down(queryInterface) {
  await queryInterface.dropTable('password_resets');
  await queryInterface.dropTable('user_roles');
  await queryInterface.dropTable('roles');
  await queryInterface.dropTable('users');
  await queryInterface.dropTable('settings');
}

module.exports = { up, down };
