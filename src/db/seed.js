require('dotenv').config();
const bcrypt = require('bcryptjs');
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
  Attendance,
  Notice,
  NoticeRecipient,
  Exam,
  Mark,
  FeeAssignment,
  CertificateTemplate,
} = require('./models');
const { runMigrations } = require('./migrate');
const { getPreset } = require('../config/presets');
const { saveConfigFile, formatSettingsRow } = require('../config/instituteConfig');
const { DEFAULT_POSITIONS } = require('../utils/certificates');

const PRESET_SAMPLES = {
  school: {
    name: 'Sunrise Public School',
    shortCode: 'SPS',
    group: { name: 'Class 10', section: 'A' },
    subject: { name: 'Mathematics', code: 'MATH-10' },
    feeTitle: 'Annual Tuition Fee - Term 1',
    examTitle: 'Half-Yearly Examination',
    certCourse: 'Class 10 Academic Excellence',
  },
  tuition: {
    name: 'Apex Coaching Institute',
    shortCode: 'ACI',
    group: { name: 'JEE Batch 2026', section: 'Morning' },
    subject: { name: 'Physics', code: 'PHY-101' },
    feeTitle: 'Monthly Coaching Fee - December',
    examTitle: 'Weekly Mock Test 4',
    certCourse: 'Physics Foundation Program',
  },
  college: {
    name: 'Metro Engineering College',
    shortCode: 'MEC',
    group: { name: 'Semester 4', section: 'CS-A' },
    subject: { name: 'Data Structures & Algorithms', code: 'CS-401' },
    feeTitle: 'Semester 4 Tuition Fee',
    examTitle: 'End-Semester Examination',
    certCourse: 'B.Tech Computer Science Module',
  },
};

async function seedPreset(type = 'school') {
  const validType = ['school', 'tuition', 'college'].includes(type) ? type : 'school';
  await runMigrations();

  const existingAdmin = await User.count();
  if (existingAdmin > 0) {
    console.log(`Database already has users. Skipping seed for "${validType}".`);
    return;
  }

  const preset = getPreset(validType);
  const sample = PRESET_SAMPLES[validType];
  const passHash = bcrypt.hashSync('Password123', 10);

  await sequelize.transaction(async (t) => {
    for (const r of ['admin', 'teacher', 'student']) {
      await Role.findOrCreate({ where: { name: r }, defaults: { name: r }, transaction: t });
    }
    const adminRole = await Role.findOne({ where: { name: 'admin' }, transaction: t });
    const teacherRole = await Role.findOne({ where: { name: 'teacher' }, transaction: t });
    const studentRole = await Role.findOne({ where: { name: 'student' }, transaction: t });

    const setting = await Setting.create(
      {
        institute_type: validType,
        institute_name: sample.name,
        short_code: sample.shortCode,
        address: '100 Academic Avenue',
        phone: '9810011000',
        email: `office@${validType}.edu`,
        labels_json: JSON.stringify(preset.labels),
        grading_type: preset.grading,
        academic_session: '2026-27',
        working_days_json: JSON.stringify(preset.workingDays),
        holidays_json: JSON.stringify([]),
        modules_json: JSON.stringify(preset.modules),
        parent_contact: preset.parentContact,
        low_attendance_threshold: 75,
        is_setup_complete: true,
      },
      { transaction: t }
    );

    saveConfigFile(formatSettingsRow(setting));

    const adminUser = await User.create(
      { name: 'Primary Admin', email: `admin@${validType}.edu`, phone: '9000000001', password_hash: passHash },
      { transaction: t }
    );
    await UserRole.create({ user_id: adminUser.id, role_id: adminRole.id }, { transaction: t });

    const teacherUser = await User.create(
      { name: 'Prof. Aarav Mehta', email: `teacher@${validType}.edu`, phone: '9000000002', password_hash: passHash },
      { transaction: t }
    );
    await UserRole.create({ user_id: teacherUser.id, role_id: teacherRole.id }, { transaction: t });

    const studentUser = await User.create(
      { name: 'Aashutosh Kumar', email: `student@${validType}.edu`, phone: '9000000003', password_hash: passHash },
      { transaction: t }
    );
    await UserRole.create({ user_id: studentUser.id, role_id: studentRole.id }, { transaction: t });

    const student = await Student.create(
      {
        user_id: studentUser.id,
        roll_number: `${sample.shortCode}-001`,
        guardian_name: preset.parentContact ? 'Rajesh Kumar' : null,
        guardian_phone: preset.parentContact ? '9000000099' : null,
      },
      { transaction: t }
    );

    const group = await Group.create(
      { name: sample.group.name, section: sample.group.section, academic_session: '2026-27' },
      { transaction: t }
    );
    const subject = await Subject.create(
      { name: sample.subject.name, code: sample.subject.code },
      { transaction: t }
    );

    await GroupSubject.create({ group_id: group.id, subject_id: subject.id }, { transaction: t });
    await TeacherAssignment.create({ teacher_id: teacherUser.id, group_id: group.id, subject_id: subject.id }, { transaction: t });
    await Enrollment.create({ student_id: student.id, group_id: group.id, academic_session: '2026-27', status: 'active' }, { transaction: t });

    await TimetableSlot.create(
      { group_id: group.id, subject_id: subject.id, teacher_id: teacherUser.id, day_of_week: 'Monday', period_time: '09:00 AM - 09:50 AM', room: 'Room 101' },
      { transaction: t }
    );

    await Attendance.create(
      { student_id: student.id, group_id: group.id, subject_id: subject.id, date: '2026-12-01', status: 'present', marked_by: teacherUser.id },
      { transaction: t }
    );

    const notice = await Notice.create(
      { title: `Welcome to ${sample.name}`, message: 'Academic session 2026-27 has begun.', target_type: 'all', created_by: adminUser.id },
      { transaction: t }
    );
    await NoticeRecipient.create({ notice_id: notice.id, user_id: studentUser.id, is_read: false }, { transaction: t });

    const exam = await Exam.create(
      { group_id: group.id, subject_id: subject.id, title: sample.examTitle, exam_type: 'mid_term', exam_date: '2026-12-15', max_marks: 100, created_by: teacherUser.id },
      { transaction: t }
    );
    await Mark.create({ exam_id: exam.id, student_id: student.id, appeared: true, marks_obtained: 88, remarks: 'Great', entered_by: teacherUser.id }, { transaction: t });

    await FeeAssignment.create(
      { student_id: student.id, title: sample.feeTitle, total_amount: 10000, discount_amount: 1000, net_amount: 9000, paid_amount: 4500, status: 'partial', due_date: '2026-12-30' },
      { transaction: t }
    );

    await CertificateTemplate.create(
      {
        name: 'Standard Completion Certificate',
        body_text: 'This is to certify that {{student_name}} has successfully completed {{course_title}}.',
        positions_json: JSON.stringify(DEFAULT_POSITIONS),
        min_attendance_pct: 75,
        min_marks_pct: 40,
      },
      { transaction: t }
    );
  });

  console.log(`Seeded "${validType}" preset (${sample.name}).`);
  console.log(`Accounts (password: Password123): admin@${validType}.edu | teacher@${validType}.edu | student@${validType}.edu`);
}

if (require.main === module) {
  const argType = process.argv[2] || 'school';
  seedPreset(argType)
    .then(async () => {
      await sequelize.close();
    })
    .catch(async (err) => {
      console.error('Seed failed:', err);
      await sequelize.close();
      process.exit(1);
    });
}

module.exports = { seedPreset };
