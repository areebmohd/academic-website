require('dotenv').config();
const fs = require('fs');
const path = require('path');
const {
  sequelize,
  Setting,
  User,
  Group,
  Subject,
  Student,
  Enrollment,
  Attendance,
  FeeAssignment,
  Payment,
  Exam,
  Mark,
  Certificate,
} = require('./models');

async function createBackup() {
  const backupDir = path.resolve(process.cwd(), 'backups');
  if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });

  const dump = {
    exportedAt: new Date().toISOString(),
    settings: await Setting.findAll(),
    users: await User.findAll({ paranoid: false, attributes: { exclude: ['password_hash'] } }),
    groups: await Group.findAll(),
    subjects: await Subject.findAll(),
    students: await Student.findAll(),
    enrollments: await Enrollment.findAll(),
    attendance: await Attendance.findAll(),
    fees: await FeeAssignment.findAll(),
    payments: await Payment.findAll(),
    exams: await Exam.findAll(),
    marks: await Mark.findAll(),
    certificates: await Certificate.findAll(),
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
