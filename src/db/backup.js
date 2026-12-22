require('dotenv').config();
const fs = require('fs');
const path = require('path');
const {
  sequelize,
  Setting,
  User,
  Role,
  UserRole,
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
  QuizAttempt,
  Exam,
  Mark,
  FeeStructure,
  Integration, WhatsAppGroup, UpiClaim,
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
  QuizStart,
} = require('./models');

async function exportRecords() {
  return {
    exportedAt: new Date().toISOString(),
    settings: await Setting.findAll(),
    users: await User.findAll({ paranoid: false, attributes: { exclude: ['password_hash'] } }),
    roles: await Role.findAll(),
    userRoles: await UserRole.findAll(),
    groups: await Group.findAll(),
    subjects: await Subject.findAll(),
    groupSubjects: await GroupSubject.findAll(),
    teacherAssignments: await TeacherAssignment.findAll(),
    students: await Student.findAll(),
    enrollments: await Enrollment.findAll(),
    timetableSlots: await TimetableSlot.findAll(),
    userDocuments: await UserDocument.findAll(),
    attendance: await Attendance.findAll(),
    notices: await Notice.findAll(),
    noticeRecipients: await NoticeRecipient.findAll(),
    assignments: await Assignment.findAll(),
    submissions: await Submission.findAll(),
    quizzes: await Quiz.findAll(),
    quizQuestions: await QuizQuestion.findAll(),
    quizAttempts: await QuizAttempt.findAll(),
    exams: await Exam.findAll(),
    marks: await Mark.findAll(),
    feeStructures: await FeeStructure.findAll(),
    integrations: await Integration.findAll(),
    whatsappGroups: await WhatsAppGroup.findAll(),
    upiClaims: await UpiClaim.findAll(),
    fees: await FeeAssignment.findAll(),
    payments: await Payment.findAll(),
    receipts: await Receipt.findAll(),
    certificateTemplates: await CertificateTemplate.findAll(),
    certificates: await Certificate.findAll(),
    studyDocuments: await StudyDocument.findAll(),
    academicEvents: await AcademicEvent.findAll(),
    leaveRequests: await LeaveRequest.findAll(),
    syllabusTopics: await SyllabusTopic.findAll(),
    ptmSlots: await PtmSlot.findAll(),
    teacherAttendance: await TeacherAttendance.findAll(),
    teacherSalaries: await TeacherSalary.findAll(),
    quizStarts: await QuizStart.findAll(),
    activityLogs: await ActivityLog.findAll({ order: [['id', 'DESC']] }),
  };
}

// Run while writes are paused so the database and uploaded files correspond.
async function createBackup() {
  const root = path.resolve('backups');
  const uploads = path.resolve(process.env.UPLOAD_DIR || 'uploads');
  const config = path.resolve(process.env.CONFIG_PATH || 'institute.config.json');
  if (root === uploads || root.startsWith(uploads + path.sep)) throw new Error('Backup directory is inside uploads');
  await fs.promises.mkdir(root, { recursive: true, mode: 0o700 });
  const dir = await fs.promises.mkdtemp(path.join(root, 'backup-' + Date.now() + '-'));
  if (sequelize.getDialect() === 'postgres') {
    const { execFile } = require('node:child_process');
    const db = new URL(process.env.DATABASE_URL);
    const password = decodeURIComponent(db.password);
    db.password = '';
    const env = { ...process.env, PGPASSWORD: password };
    if (process.env.DB_SSL === 'true') env.PGSSLMODE = 'verify-full';
    await require('node:util').promisify(execFile)('pg_dump', [
      '--no-password', '--format=custom', '--file', path.join(dir, 'database.dump'), db.href,
    ], { env, windowsHide: true });
  } else {
    await fs.promises.access(sequelize.options.storage);
    await sequelize.query('VACUUM INTO ?', { replacements: [path.join(dir, 'database.sqlite')] });
  }
  if (fs.existsSync(config)) await fs.promises.copyFile(config, path.join(dir, 'institute.config.json'));
  if (fs.existsSync(uploads)) await fs.promises.cp(uploads, path.join(dir, 'uploads'), { recursive: true });
  else await fs.promises.mkdir(path.join(dir, 'uploads'));
  await fs.promises.writeFile(path.join(dir, 'complete.json'), JSON.stringify({
    dialect: sequelize.getDialect(), createdAt: new Date().toISOString(),
  }));
  return dir;
}

if (require.main === module) {
  createBackup()
    .then(async (file) => {
      console.log(`Backup written to ${file}`);
      await sequelize.close();
    })
    .catch(async (err) => {
      console.error('Backup failed:', err);
      await sequelize.close();
      process.exit(1);
    });
}

module.exports = { createBackup, exportRecords };
