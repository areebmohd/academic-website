const { DataTypes } = require('sequelize');

async function up(queryInterface) {
  await queryInterface.createTable('assignments', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    group_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'groups', key: 'id' }, onDelete: 'CASCADE' },
    subject_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'subjects', key: 'id' }, onDelete: 'CASCADE' },
    title: { type: DataTypes.STRING(200), allowNull: false },
    description: { type: DataTypes.TEXT, allowNull: true },
    deadline: { type: DataTypes.STRING(30), allowNull: false },
    max_marks: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 100 },
    created_by: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'users', key: 'id' }, onDelete: 'SET NULL' },
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  });

  await queryInterface.createTable('submissions', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    assignment_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'assignments', key: 'id' }, onDelete: 'CASCADE' },
    student_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'students', key: 'id' }, onDelete: 'CASCADE' },
    content_text: { type: DataTypes.TEXT, allowNull: true },
    file_path: { type: DataTypes.STRING(500), allowNull: true },
    marks_obtained: { type: DataTypes.FLOAT, allowNull: true },
    feedback: { type: DataTypes.TEXT, allowNull: true },
    submitted_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  });

  await queryInterface.addIndex('submissions', ['assignment_id', 'student_id'], { unique: true, name: 'idx_submissions_unique' });

  await queryInterface.createTable('quizzes', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    group_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'groups', key: 'id' }, onDelete: 'CASCADE' },
    subject_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'subjects', key: 'id' }, onDelete: 'CASCADE' },
    title: { type: DataTypes.STRING(200), allowNull: false },
    time_limit_minutes: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 30 },
    closes_at: { type: DataTypes.DATE, allowNull: true },
    show_results_after_close: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    created_by: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'users', key: 'id' }, onDelete: 'SET NULL' },
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  });

  await queryInterface.createTable('quiz_questions', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    quiz_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'quizzes', key: 'id' }, onDelete: 'CASCADE' },
    question_type: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'mcq' },
    prompt: { type: DataTypes.TEXT, allowNull: false },
    options_json: { type: DataTypes.TEXT, allowNull: true },
    correct_option: { type: DataTypes.STRING(255), allowNull: true },
    marks: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 1 },
  });

  await queryInterface.createTable('quiz_attempts', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    quiz_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'quizzes', key: 'id' }, onDelete: 'CASCADE' },
    student_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'students', key: 'id' }, onDelete: 'CASCADE' },
    answers_json: { type: DataTypes.TEXT, allowNull: false },
    score: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
    max_score: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
    submitted_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  });

  await queryInterface.addIndex('quiz_attempts', ['quiz_id', 'student_id'], { unique: true, name: 'idx_quiz_attempts_unique' });

  await queryInterface.createTable('exams', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    group_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'groups', key: 'id' }, onDelete: 'CASCADE' },
    subject_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'subjects', key: 'id' }, onDelete: 'CASCADE' },
    title: { type: DataTypes.STRING(200), allowNull: false },
    exam_type: { type: DataTypes.STRING(40), allowNull: false, defaultValue: 'unit_test' },
    exam_date: { type: DataTypes.STRING(20), allowNull: false },
    max_marks: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 100 },
    created_by: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'users', key: 'id' }, onDelete: 'SET NULL' },
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  });

  await queryInterface.createTable('marks', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    exam_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'exams', key: 'id' }, onDelete: 'CASCADE' },
    student_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'students', key: 'id' }, onDelete: 'CASCADE' },
    appeared: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    marks_obtained: { type: DataTypes.FLOAT, allowNull: true },
    remarks: { type: DataTypes.STRING(255), allowNull: true },
    entered_by: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'users', key: 'id' }, onDelete: 'SET NULL' },
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  });

  await queryInterface.addIndex('marks', ['exam_id', 'student_id'], { unique: true, name: 'idx_marks_unique' });
}

async function down(queryInterface) {
  await queryInterface.dropTable('marks');
  await queryInterface.dropTable('exams');
  await queryInterface.dropTable('quiz_attempts');
  await queryInterface.dropTable('quiz_questions');
  await queryInterface.dropTable('quizzes');
  await queryInterface.dropTable('submissions');
  await queryInterface.dropTable('assignments');
}

module.exports = { up, down };
