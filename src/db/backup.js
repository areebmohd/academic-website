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
  FeeAssignment,
  Payment,
  Receipt,
  CertificateTemplate,
  Certificate,
  StudyDocument,
  ActivityLog,
} = require('./models');

async function createBackup() {
  const backupDir = path.resolve(process.cwd(), 'backups');
  if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });

  const dump = {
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
    fees: await FeeAssignment.findAll(),
    payments: await Payment.findAll(),
    receipts: await Receipt.findAll(),
    certificateTemplates: await CertificateTemplate.findAll(),
    certificates: await Certificate.findAll(),
    studyDocuments: await StudyDocument.findAll(),
    activityLogs: await ActivityLog.findAll({ order: [['id', 'DESC']] }),
  };

  const outFile = path.join(backupDir, `backup-${Date.now()}.json`);
  fs.writeFileSync(outFile, JSON.stringify(dump, null, 2), 'utf8');
  return outFile;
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

module.exports = { createBackup };
