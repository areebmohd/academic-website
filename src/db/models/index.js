const { DataTypes } = require('sequelize');
const { sequelize } = require('../sequelize');

const { tables } = require('../migrations/017_manual');
const defineManual = (name, tableName) => sequelize.define(name, tables[tableName], { tableName, timestamps: false });
const Integration = defineManual('Integration', 'integration_settings');
const WhatsAppGroup = defineManual('WhatsAppGroup', 'whatsapp_groups');
const UpiClaim = defineManual('UpiClaim', 'upi_claims');

const Setting = sequelize.define(
  'Setting',
  {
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
  },
  {
    tableName: 'settings',
    underscored: true,
    timestamps: true,
  }
);

const User = sequelize.define(
  'User',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    name: { type: DataTypes.STRING(150), allowNull: false },
    email: { type: DataTypes.STRING(150), allowNull: false, unique: true },
    phone: { type: DataTypes.STRING(40), allowNull: true, unique: true },
    avatar_path: { type: DataTypes.STRING(500), allowNull: true },
    password_hash: { type: DataTypes.STRING(255), allowNull: false },
    is_active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    token_version: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
    deleted_at: { type: DataTypes.DATE, allowNull: true },
  },
  {
    tableName: 'users',
    underscored: true,
    timestamps: true,
    paranoid: true,
    deletedAt: 'deleted_at',
  }
);

const Role = sequelize.define(
  'Role',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    name: { type: DataTypes.STRING(40), allowNull: false, unique: true },
  },
  {
    tableName: 'roles',
    timestamps: false,
  }
);

const UserRole = sequelize.define(
  'UserRole',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    user_id: { type: DataTypes.INTEGER, allowNull: false },
    role_id: { type: DataTypes.INTEGER, allowNull: false },
  },
  {
    tableName: 'user_roles',
    timestamps: false,
  }
);

const PasswordReset = sequelize.define(
  'PasswordReset',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    user_id: { type: DataTypes.INTEGER, allowNull: false },
    otp_hash: { type: DataTypes.STRING(255), allowNull: false },
    expires_at: { type: DataTypes.DATE, allowNull: false },
    used_at: { type: DataTypes.DATE, allowNull: true },
  },
  {
    tableName: 'password_resets',
    underscored: true,
    timestamps: true,
    updatedAt: false,
  }
);

const Group = sequelize.define(
  'Group',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    name: { type: DataTypes.STRING(120), allowNull: false },
    section: { type: DataTypes.STRING(60), allowNull: true },
    academic_session: { type: DataTypes.STRING(64), allowNull: false, defaultValue: '2026-27' },
    is_archived: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  },
  { tableName: 'groups', underscored: true, timestamps: true }
);

const Subject = sequelize.define(
  'Subject',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    name: { type: DataTypes.STRING(120), allowNull: false },
    code: { type: DataTypes.STRING(40), allowNull: true },
  },
  { tableName: 'subjects', underscored: true, timestamps: true }
);

const GroupSubject = sequelize.define(
  'GroupSubject',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    group_id: { type: DataTypes.INTEGER, allowNull: false },
    subject_id: { type: DataTypes.INTEGER, allowNull: false },
  },
  { tableName: 'group_subjects', timestamps: false }
);

const TeacherAssignment = sequelize.define(
  'TeacherAssignment',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    teacher_id: { type: DataTypes.INTEGER, allowNull: false },
    group_id: { type: DataTypes.INTEGER, allowNull: false },
    subject_id: { type: DataTypes.INTEGER, allowNull: false },
  },
  { tableName: 'teacher_assignments', timestamps: false }
);

const Student = sequelize.define(
  'Student',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    user_id: { type: DataTypes.INTEGER, allowNull: false, unique: true },
    roll_number: { type: DataTypes.STRING(60), allowNull: false, unique: true },
    dob: { type: DataTypes.STRING(30), allowNull: true },
    address: { type: DataTypes.TEXT, allowNull: true },
    photo_path: { type: DataTypes.STRING(500), allowNull: true },
    guardian_name: { type: DataTypes.STRING(150), allowNull: true },
    guardian_phone: { type: DataTypes.STRING(40), allowNull: true },
    guardian_email: { type: DataTypes.STRING(150), allowNull: true },
  },
  { tableName: 'students', underscored: true, timestamps: true }
);

const Enrollment = sequelize.define(
  'Enrollment',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    student_id: { type: DataTypes.INTEGER, allowNull: false },
    group_id: { type: DataTypes.INTEGER, allowNull: false },
    academic_session: { type: DataTypes.STRING(64), allowNull: false, defaultValue: '2026-27' },
    status: { type: DataTypes.STRING(30), allowNull: false, defaultValue: 'active' },
  },
  { tableName: 'enrollments', underscored: true, timestamps: true }
);

const TimetableSlot = sequelize.define(
  'TimetableSlot',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    group_id: { type: DataTypes.INTEGER, allowNull: false },
    subject_id: { type: DataTypes.INTEGER, allowNull: false },
    teacher_id: { type: DataTypes.INTEGER, allowNull: true },
    day_of_week: { type: DataTypes.STRING(20), allowNull: false },
    period_time: { type: DataTypes.STRING(60), allowNull: false },
    room: { type: DataTypes.STRING(40), allowNull: true },
  },
  { tableName: 'timetable_slots', underscored: true, timestamps: true }
);

const UserDocument = sequelize.define(
  'UserDocument',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    user_id: { type: DataTypes.INTEGER, allowNull: false },
    doc_type: { type: DataTypes.STRING(40), allowNull: false, defaultValue: 'other' },
    title: { type: DataTypes.STRING(150), allowNull: false },
    file_path: { type: DataTypes.STRING(500), allowNull: false },
    mime_type: { type: DataTypes.STRING(100), allowNull: true },
  },
  { tableName: 'user_documents', underscored: true, timestamps: true, updatedAt: false }
);

const Attendance = sequelize.define(
  'Attendance',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    student_id: { type: DataTypes.INTEGER, allowNull: false },
    group_id: { type: DataTypes.INTEGER, allowNull: false },
    subject_id: { type: DataTypes.INTEGER, allowNull: true },
    date: { type: DataTypes.STRING(20), allowNull: false },
    status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'present' },
    remarks: { type: DataTypes.STRING(255), allowNull: true },
    marked_by: { type: DataTypes.INTEGER, allowNull: true },
  },
  { tableName: 'attendance', underscored: true, timestamps: true }
);

const Notice = sequelize.define(
  'Notice',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    title: { type: DataTypes.STRING(200), allowNull: false },
    message: { type: DataTypes.TEXT, allowNull: false },
    target_type: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'all' },
    target_group_id: { type: DataTypes.INTEGER, allowNull: true },
    target_user_id: { type: DataTypes.INTEGER, allowNull: true },
    attachment_path: { type: DataTypes.STRING(500), allowNull: true },
    created_by: { type: DataTypes.INTEGER, allowNull: true },
  },
  { tableName: 'notices', underscored: true, timestamps: true }
);

const NoticeRecipient = sequelize.define(
  'NoticeRecipient',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    notice_id: { type: DataTypes.INTEGER, allowNull: false },
    user_id: { type: DataTypes.INTEGER, allowNull: false },
    is_read: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    read_at: { type: DataTypes.DATE, allowNull: true },
  },
  { tableName: 'notice_recipients', timestamps: false }
);

const Assignment = sequelize.define(
  'Assignment',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    group_id: { type: DataTypes.INTEGER, allowNull: false },
    subject_id: { type: DataTypes.INTEGER, allowNull: false },
    title: { type: DataTypes.STRING(200), allowNull: false },
    description: { type: DataTypes.TEXT, allowNull: true },
    deadline: { type: DataTypes.STRING(30), allowNull: false },
    max_marks: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 100 },
    created_by: { type: DataTypes.INTEGER, allowNull: true },
  },
  { tableName: 'assignments', underscored: true, timestamps: true }
);

const Submission = sequelize.define(
  'Submission',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    assignment_id: { type: DataTypes.INTEGER, allowNull: false },
    student_id: { type: DataTypes.INTEGER, allowNull: false },
    content_text: { type: DataTypes.TEXT, allowNull: true },
    file_path: { type: DataTypes.STRING(500), allowNull: true },
    marks_obtained: { type: DataTypes.FLOAT, allowNull: true },
    feedback: { type: DataTypes.TEXT, allowNull: true },
    submitted_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  },
  { tableName: 'submissions', timestamps: false }
);

const Quiz = sequelize.define(
  'Quiz',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    group_id: { type: DataTypes.INTEGER, allowNull: false },
    subject_id: { type: DataTypes.INTEGER, allowNull: false },
    title: { type: DataTypes.STRING(200), allowNull: false },
    time_limit_minutes: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 30 },
    closes_at: { type: DataTypes.DATE, allowNull: true },
    show_results_after_close: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    created_by: { type: DataTypes.INTEGER, allowNull: true },
  },
  { tableName: 'quizzes', underscored: true, timestamps: true }
);

const QuizQuestion = sequelize.define(
  'QuizQuestion',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    quiz_id: { type: DataTypes.INTEGER, allowNull: false },
    question_type: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'mcq' },
    prompt: { type: DataTypes.TEXT, allowNull: false },
    options_json: { type: DataTypes.TEXT, allowNull: true },
    correct_option: { type: DataTypes.STRING(255), allowNull: true },
    marks: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 1 },
  },
  { tableName: 'quiz_questions', timestamps: false }
);

const QuizStart = sequelize.define('QuizStart', {
  quiz_id: { type: DataTypes.INTEGER, primaryKey: true },
  student_id: { type: DataTypes.INTEGER, primaryKey: true },
  deadline: { type: DataTypes.DATE, allowNull: false },
}, { tableName: 'quiz_starts', timestamps: false });

const QuizAttempt = sequelize.define(
  'QuizAttempt',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    quiz_id: { type: DataTypes.INTEGER, allowNull: false },
    student_id: { type: DataTypes.INTEGER, allowNull: false },
    answers_json: { type: DataTypes.TEXT, allowNull: false },
    score: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
    max_score: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
    submitted_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  },
  { tableName: 'quiz_attempts', timestamps: false }
);

const Exam = sequelize.define(
  'Exam',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    group_id: { type: DataTypes.INTEGER, allowNull: false },
    subject_id: { type: DataTypes.INTEGER, allowNull: false },
    title: { type: DataTypes.STRING(200), allowNull: false },
    exam_type: { type: DataTypes.STRING(40), allowNull: false, defaultValue: 'unit_test' },
    exam_date: { type: DataTypes.STRING(20), allowNull: false },
    max_marks: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 100 },
    created_by: { type: DataTypes.INTEGER, allowNull: true },
  },
  { tableName: 'exams', underscored: true, timestamps: true }
);

const Mark = sequelize.define(
  'Mark',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    exam_id: { type: DataTypes.INTEGER, allowNull: false },
    student_id: { type: DataTypes.INTEGER, allowNull: false },
    appeared: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    marks_obtained: { type: DataTypes.FLOAT, allowNull: true },
    remarks: { type: DataTypes.STRING(255), allowNull: true },
    entered_by: { type: DataTypes.INTEGER, allowNull: true },
  },
  { tableName: 'marks', underscored: true, timestamps: true }
);

const FeeStructure = sequelize.define(
  'FeeStructure',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    group_id: { type: DataTypes.INTEGER, allowNull: true },
    title: { type: DataTypes.STRING(200), allowNull: false },
    period: { type: DataTypes.STRING(30), allowNull: false, defaultValue: 'session' },
    amount: { type: DataTypes.FLOAT, allowNull: false },
    due_date: { type: DataTypes.STRING(30), allowNull: true },
  },
  { tableName: 'fee_structures', underscored: true, timestamps: true }
);

const FeeAssignment = sequelize.define(
  'FeeAssignment',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    student_id: { type: DataTypes.INTEGER, allowNull: false },
    fee_structure_id: { type: DataTypes.INTEGER, allowNull: true },
    title: { type: DataTypes.STRING(200), allowNull: false },
    total_amount: { type: DataTypes.FLOAT, allowNull: false },
    discount_amount: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
    net_amount: { type: DataTypes.FLOAT, allowNull: false },
    paid_amount: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
    status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'pending' },
    due_date: { type: DataTypes.STRING(30), allowNull: true },
  },
  { tableName: 'fee_assignments', underscored: true, timestamps: true }
);

const Payment = sequelize.define(
  'Payment',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    upi_reference: DataTypes.STRING,
    request_key: { type: DataTypes.STRING(80), allowNull: true },
    fee_assignment_id: { type: DataTypes.INTEGER, allowNull: false },
    student_id: { type: DataTypes.INTEGER, allowNull: false },
    amount: { type: DataTypes.FLOAT, allowNull: false },
    method: { type: DataTypes.STRING(30), allowNull: false, defaultValue: 'cash' },
    reference_no: { type: DataTypes.STRING(100), allowNull: true },
    paid_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    recorded_by: { type: DataTypes.INTEGER, allowNull: true },
  },
  { tableName: 'payments', timestamps: false }
);

const Receipt = sequelize.define(
  'Receipt',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    payment_id: { type: DataTypes.INTEGER, allowNull: false, unique: true },
    receipt_number: { type: DataTypes.STRING(64), allowNull: false, unique: true },
    issued_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  },
  { tableName: 'receipts', timestamps: false }
);

const CertificateTemplate = sequelize.define(
  'CertificateTemplate',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    name: { type: DataTypes.STRING(150), allowNull: false },
    background_image_path: { type: DataTypes.STRING(500), allowNull: true },
    logo_path: { type: DataTypes.STRING(500), allowNull: true },
    signature_path: { type: DataTypes.STRING(500), allowNull: true },
    body_text: { type: DataTypes.TEXT, allowNull: true },
    positions_json: { type: DataTypes.TEXT, allowNull: false },
    min_attendance_pct: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 75 },
    min_marks_pct: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 40 },
  },
  { tableName: 'certificate_templates', underscored: true, timestamps: true }
);

const Certificate = sequelize.define(
  'Certificate',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    cert_id: { type: DataTypes.STRING(64), allowNull: false, unique: true },
    template_id: { type: DataTypes.INTEGER, allowNull: false },
    student_id: { type: DataTypes.INTEGER, allowNull: true },
    group_id: { type: DataTypes.INTEGER, allowNull: true },
    course_title: { type: DataTypes.STRING(200), allowNull: false },
    student_name: { type: DataTypes.STRING(150), allowNull: false },
    issue_date: { type: DataTypes.STRING(30), allowNull: false },
    status: { type: DataTypes.STRING(30), allowNull: false, defaultValue: 'requested' },
    requested_by: { type: DataTypes.INTEGER, allowNull: true },
    approved_by: { type: DataTypes.INTEGER, allowNull: true },
    reissue_count: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  },
  { tableName: 'certificates', underscored: true, timestamps: true }
);

const StudyDocument = sequelize.define(
  'StudyDocument',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    group_id: { type: DataTypes.INTEGER, allowNull: true },
    subject_id: { type: DataTypes.INTEGER, allowNull: true },
    doc_type: { type: DataTypes.STRING(40), allowNull: false, defaultValue: 'notes' },
    title: { type: DataTypes.STRING(200), allowNull: false },
    file_path: { type: DataTypes.STRING(500), allowNull: false },
    uploaded_by: { type: DataTypes.INTEGER, allowNull: true },
  },
  { tableName: 'documents', underscored: true, timestamps: true, updatedAt: false }
);

const ActivityLog = sequelize.define(
  'ActivityLog',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    user_id: { type: DataTypes.INTEGER, allowNull: true },
    action: { type: DataTypes.STRING(40), allowNull: false },
    entity_type: { type: DataTypes.STRING(60), allowNull: false },
    entity_id: { type: DataTypes.STRING(60), allowNull: true },
    details_json: { type: DataTypes.TEXT, allowNull: true },
  },
  { tableName: 'activity_logs', underscored: true, timestamps: true, updatedAt: false }
);

const AcademicEvent = sequelize.define(
  'AcademicEvent',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    title: { type: DataTypes.STRING(200), allowNull: false },
    description: { type: DataTypes.TEXT, allowNull: true },
    event_date: { type: DataTypes.STRING(20), allowNull: false },
    event_type: { type: DataTypes.STRING(32), allowNull: false, defaultValue: 'event' },
    group_id: { type: DataTypes.INTEGER, allowNull: true },
    created_by: { type: DataTypes.INTEGER, allowNull: true },
  },
  { tableName: 'academic_events', underscored: true, timestamps: true }
);

const LeaveRequest = sequelize.define(
  'LeaveRequest',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    student_id: { type: DataTypes.INTEGER, allowNull: false },
    group_id: { type: DataTypes.INTEGER, allowNull: true },
    from_date: { type: DataTypes.STRING(20), allowNull: false },
    to_date: { type: DataTypes.STRING(20), allowNull: false },
    reason: { type: DataTypes.TEXT, allowNull: false },
    status: { type: DataTypes.STRING(24), allowNull: false, defaultValue: 'pending' },
    reviewed_by: { type: DataTypes.INTEGER, allowNull: true },
    review_note: { type: DataTypes.STRING(500), allowNull: true },
    reviewed_at: { type: DataTypes.DATE, allowNull: true },
  },
  { tableName: 'leave_requests', underscored: true, timestamps: true }
);

const SyllabusTopic = sequelize.define(
  'SyllabusTopic',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    group_id: { type: DataTypes.INTEGER, allowNull: false },
    subject_id: { type: DataTypes.INTEGER, allowNull: false },
    title: { type: DataTypes.STRING(200), allowNull: false },
    description: { type: DataTypes.TEXT, allowNull: true },
    unit_order: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
    status: { type: DataTypes.STRING(24), allowNull: false, defaultValue: 'pending' },
    completed_date: { type: DataTypes.STRING(20), allowNull: true },
    updated_by: { type: DataTypes.INTEGER, allowNull: true },
  },
  { tableName: 'syllabus_topics', underscored: true, timestamps: true }
);

const PtmSlot = sequelize.define(
  'PtmSlot',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    teacher_id: { type: DataTypes.INTEGER, allowNull: false },
    group_id: { type: DataTypes.INTEGER, allowNull: true },
    slot_date: { type: DataTypes.STRING(20), allowNull: false },
    start_time: { type: DataTypes.STRING(24), allowNull: false },
    end_time: { type: DataTypes.STRING(24), allowNull: false },
    slot_type: { type: DataTypes.STRING(24), allowNull: false, defaultValue: 'doubt' },
    title: { type: DataTypes.STRING(160), allowNull: false },
    meeting_mode: { type: DataTypes.STRING(32), allowNull: false, defaultValue: 'in_person' },
    meeting_link: { type: DataTypes.STRING(500), allowNull: true },
    status: { type: DataTypes.STRING(24), allowNull: false, defaultValue: 'open' },
    booked_by_student_id: { type: DataTypes.INTEGER, allowNull: true },
    booking_note: { type: DataTypes.STRING(500), allowNull: true },
    booked_at: { type: DataTypes.DATE, allowNull: true },
  },
  { tableName: 'ptm_slots', underscored: true, timestamps: true }
);

const TeacherAttendance = sequelize.define(
  'TeacherAttendance',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    teacher_id: { type: DataTypes.INTEGER, allowNull: false },
    date: { type: DataTypes.STRING(20), allowNull: false },
    status: { type: DataTypes.STRING(24), allowNull: false, defaultValue: 'present' },
    remarks: { type: DataTypes.STRING(255), allowNull: true },
    marked_by: { type: DataTypes.INTEGER, allowNull: true },
  },
  { tableName: 'teacher_attendance', underscored: true, timestamps: true }
);

const TeacherSalary = sequelize.define(
  'TeacherSalary',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    teacher_id: { type: DataTypes.INTEGER, allowNull: false },
    month: { type: DataTypes.STRING(7), allowNull: false },
    base_salary: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
    bonus: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
    deductions: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
    net_salary: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
    status: { type: DataTypes.STRING(24), allowNull: false, defaultValue: 'pending' },
    paid_date: { type: DataTypes.STRING(20), allowNull: true },
    payment_method: { type: DataTypes.STRING(32), allowNull: true },
    reference_no: { type: DataTypes.STRING(120), allowNull: true },
    notes: { type: DataTypes.STRING(500), allowNull: true },
    created_by: { type: DataTypes.INTEGER, allowNull: true },
  },
  { tableName: 'teacher_salaries', underscored: true, timestamps: true }
);

User.belongsToMany(Role, { through: UserRole, foreignKey: 'user_id', otherKey: 'role_id', as: 'roles' });
Role.belongsToMany(User, { through: UserRole, foreignKey: 'role_id', otherKey: 'user_id', as: 'users' });
PasswordReset.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

User.hasOne(Student, { foreignKey: 'user_id', as: 'studentProfile' });
Student.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

Group.belongsToMany(Subject, { through: GroupSubject, foreignKey: 'group_id', otherKey: 'subject_id', as: 'subjects' });
Subject.belongsToMany(Group, { through: GroupSubject, foreignKey: 'subject_id', otherKey: 'group_id', as: 'groups' });

TeacherAssignment.belongsTo(User, { foreignKey: 'teacher_id', as: 'teacher' });
TeacherAssignment.belongsTo(Group, { foreignKey: 'group_id', as: 'group' });
TeacherAssignment.belongsTo(Subject, { foreignKey: 'subject_id', as: 'subject' });
User.hasMany(TeacherAssignment, { foreignKey: 'teacher_id', as: 'assignments' });
Group.hasMany(TeacherAssignment, { foreignKey: 'group_id', as: 'teacherAssignments' });

Student.hasMany(Enrollment, { foreignKey: 'student_id', as: 'enrollments' });
Enrollment.belongsTo(Student, { foreignKey: 'student_id', as: 'student' });
Enrollment.belongsTo(Group, { foreignKey: 'group_id', as: 'group' });
Group.hasMany(Enrollment, { foreignKey: 'group_id', as: 'enrollments' });

TimetableSlot.belongsTo(Group, { foreignKey: 'group_id', as: 'group' });
TimetableSlot.belongsTo(Subject, { foreignKey: 'subject_id', as: 'subject' });
TimetableSlot.belongsTo(User, { foreignKey: 'teacher_id', as: 'teacher' });

User.hasMany(UserDocument, { foreignKey: 'user_id', as: 'documents' });
UserDocument.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

Attendance.belongsTo(Student, { foreignKey: 'student_id', as: 'student' });
Attendance.belongsTo(Group, { foreignKey: 'group_id', as: 'group' });
Attendance.belongsTo(Subject, { foreignKey: 'subject_id', as: 'subject' });
Attendance.belongsTo(User, { foreignKey: 'marked_by', as: 'marker' });

Notice.belongsTo(User, { foreignKey: 'created_by', as: 'author' });
Notice.belongsTo(Group, { foreignKey: 'target_group_id', as: 'targetGroup' });
Notice.hasMany(NoticeRecipient, { foreignKey: 'notice_id', as: 'recipients' });
NoticeRecipient.belongsTo(Notice, { foreignKey: 'notice_id', as: 'notice' });
NoticeRecipient.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

Assignment.belongsTo(Group, { foreignKey: 'group_id', as: 'group' });
Assignment.belongsTo(Subject, { foreignKey: 'subject_id', as: 'subject' });
Assignment.belongsTo(User, { foreignKey: 'created_by', as: 'author' });
Assignment.hasMany(Submission, { foreignKey: 'assignment_id', as: 'submissions' });
Submission.belongsTo(Assignment, { foreignKey: 'assignment_id', as: 'assignment' });
Submission.belongsTo(Student, { foreignKey: 'student_id', as: 'student' });

Quiz.belongsTo(Group, { foreignKey: 'group_id', as: 'group' });
Quiz.belongsTo(Subject, { foreignKey: 'subject_id', as: 'subject' });
Quiz.hasMany(QuizQuestion, { foreignKey: 'quiz_id', as: 'questions' });
Quiz.hasMany(QuizAttempt, { foreignKey: 'quiz_id', as: 'attempts' });
QuizQuestion.belongsTo(Quiz, { foreignKey: 'quiz_id', as: 'quiz' });
QuizAttempt.belongsTo(Quiz, { foreignKey: 'quiz_id', as: 'quiz' });
QuizAttempt.belongsTo(Student, { foreignKey: 'student_id', as: 'student' });

Exam.belongsTo(Group, { foreignKey: 'group_id', as: 'group' });
Exam.belongsTo(Subject, { foreignKey: 'subject_id', as: 'subject' });
Exam.hasMany(Mark, { foreignKey: 'exam_id', as: 'marks' });
Mark.belongsTo(Exam, { foreignKey: 'exam_id', as: 'exam' });
Mark.belongsTo(Student, { foreignKey: 'student_id', as: 'student' });

FeeStructure.belongsTo(Group, { foreignKey: 'group_id', as: 'group' });
FeeAssignment.belongsTo(Student, { foreignKey: 'student_id', as: 'student' });
FeeAssignment.belongsTo(FeeStructure, { foreignKey: 'fee_structure_id', as: 'structure' });
FeeAssignment.hasMany(Payment, { foreignKey: 'fee_assignment_id', as: 'payments' });
Payment.belongsTo(FeeAssignment, { foreignKey: 'fee_assignment_id', as: 'assignment' });
Payment.belongsTo(Student, { foreignKey: 'student_id', as: 'student' });
Payment.hasOne(Receipt, { foreignKey: 'payment_id', as: 'receipt' });
Receipt.belongsTo(Payment, { foreignKey: 'payment_id', as: 'payment' });

CertificateTemplate.hasMany(Certificate, { foreignKey: 'template_id', as: 'certificates' });
Certificate.belongsTo(CertificateTemplate, { foreignKey: 'template_id', as: 'template' });
Certificate.belongsTo(Student, { foreignKey: 'student_id', as: 'student' });
Certificate.belongsTo(Group, { foreignKey: 'group_id', as: 'group' });

StudyDocument.belongsTo(Group, { foreignKey: 'group_id', as: 'group' });
StudyDocument.belongsTo(Subject, { foreignKey: 'subject_id', as: 'subject' });
StudyDocument.belongsTo(User, { foreignKey: 'uploaded_by', as: 'uploader' });
ActivityLog.belongsTo(User, { foreignKey: 'user_id', as: 'actor' });
AcademicEvent.belongsTo(Group, { foreignKey: 'group_id', as: 'group' });
AcademicEvent.belongsTo(User, { foreignKey: 'created_by', as: 'creator' });
LeaveRequest.belongsTo(Student, { foreignKey: 'student_id', as: 'student' });
LeaveRequest.belongsTo(Group, { foreignKey: 'group_id', as: 'group' });
LeaveRequest.belongsTo(User, { foreignKey: 'reviewed_by', as: 'reviewer' });
SyllabusTopic.belongsTo(Group, { foreignKey: 'group_id', as: 'group' });
SyllabusTopic.belongsTo(Subject, { foreignKey: 'subject_id', as: 'subject' });
SyllabusTopic.belongsTo(User, { foreignKey: 'updated_by', as: 'updater' });
PtmSlot.belongsTo(User, { foreignKey: 'teacher_id', as: 'teacher' });
PtmSlot.belongsTo(Group, { foreignKey: 'group_id', as: 'group' });
PtmSlot.belongsTo(Student, { foreignKey: 'booked_by_student_id', as: 'bookedStudent' });
TeacherAttendance.belongsTo(User, { foreignKey: 'teacher_id', as: 'teacher' });
TeacherAttendance.belongsTo(User, { foreignKey: 'marked_by', as: 'marker' });
TeacherSalary.belongsTo(User, { foreignKey: 'teacher_id', as: 'teacher' });
TeacherSalary.belongsTo(User, { foreignKey: 'created_by', as: 'creator' });

module.exports = {
  Integration, WhatsAppGroup, UpiClaim,
  sequelize,
  Setting,
  User,
  Role,
  UserRole,
  PasswordReset,
  Group,
  Subject,
  GroupSubject,
  TeacherAssignment,
  Student,
  Enrollment,
  TimetableSlot,
  UserDocument,
  Attendance,
  Notice,
  NoticeRecipient,
  Assignment,
  Submission,
  Quiz,
  QuizQuestion,
  QuizStart,
  QuizAttempt,
  Exam,
  Mark,
  FeeStructure,
  FeeAssignment,
  Payment,
  Receipt,
  CertificateTemplate,
  Certificate,
  StudyDocument,
  ActivityLog,
  AcademicEvent,
  LeaveRequest,
  SyllabusTopic,
  PtmSlot,
  TeacherAttendance,
  TeacherSalary,
};
