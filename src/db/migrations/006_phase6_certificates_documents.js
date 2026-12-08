const { DataTypes } = require('sequelize');

async function up(queryInterface) {
  await queryInterface.createTable('certificate_templates', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    name: { type: DataTypes.STRING(150), allowNull: false },
    background_image_path: { type: DataTypes.STRING(500), allowNull: true },
    logo_path: { type: DataTypes.STRING(500), allowNull: true },
    signature_path: { type: DataTypes.STRING(500), allowNull: true },
    body_text: { type: DataTypes.TEXT, allowNull: true },
    positions_json: { type: DataTypes.TEXT, allowNull: false },
    min_attendance_pct: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 75 },
    min_marks_pct: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 40 },
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  });

  await queryInterface.createTable('certificates', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    cert_id: { type: DataTypes.STRING(64), allowNull: false, unique: true },
    template_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'certificate_templates', key: 'id' },
      onDelete: 'CASCADE',
    },
    student_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: { model: 'students', key: 'id' },
      onDelete: 'SET NULL',
    },
    group_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: { model: 'groups', key: 'id' },
      onDelete: 'SET NULL',
    },
    course_title: { type: DataTypes.STRING(200), allowNull: false },
    student_name: { type: DataTypes.STRING(150), allowNull: false },
    issue_date: { type: DataTypes.STRING(30), allowNull: false },
    status: { type: DataTypes.STRING(30), allowNull: false, defaultValue: 'requested' },
    requested_by: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'users', key: 'id' }, onDelete: 'SET NULL' },
    approved_by: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'users', key: 'id' }, onDelete: 'SET NULL' },
    reissue_count: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  });

  await queryInterface.addIndex('certificates', ['cert_id'], { unique: true, name: 'idx_certificates_cert_id' });
  await queryInterface.addIndex('certificates', ['student_id'], { name: 'idx_certificates_student' });

  await queryInterface.createTable('documents', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    group_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'groups', key: 'id' }, onDelete: 'CASCADE' },
    subject_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'subjects', key: 'id' }, onDelete: 'SET NULL' },
    doc_type: { type: DataTypes.STRING(40), allowNull: false, defaultValue: 'notes' },
    title: { type: DataTypes.STRING(200), allowNull: false },
    file_path: { type: DataTypes.STRING(500), allowNull: false },
    uploaded_by: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'users', key: 'id' }, onDelete: 'SET NULL' },
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  });

  await queryInterface.addIndex('documents', ['group_id'], { name: 'idx_documents_group' });
}

async function down(queryInterface) {
  await queryInterface.dropTable('documents');
  await queryInterface.dropTable('certificates');
  await queryInterface.dropTable('certificate_templates');
}

module.exports = { up, down };
