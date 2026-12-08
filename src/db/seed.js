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
  Assignment,
  Quiz,
  QuizQuestion,
  Exam,
  Mark,
  FeeStructure,
  FeeAssignment,
  Payment,
  Receipt,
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
    groups: [
      { name: 'Class 10', section: 'A' },
      { name: 'Class 10', section: 'B' },
    ],
    subjects: [
      { name: 'Mathematics', code: 'MATH-10' },
      { name: 'Science', code: 'SCI-10' },
      { name: 'English', code: 'ENG-10' },
    ],
    feeTitle: 'Annual Tuition Fee Term 1',
    examTitle: 'Half-Yearly Examination',
    certCourse: 'Class 10 Academic Excellence',
  },
  tuition: {
    name: 'Apex Coaching Institute',
    shortCode: 'ACI',
    groups: [
      { name: 'JEE Batch 2026', section: 'Morning' },
      { name: 'NEET Batch 2026', section: 'Evening' },
    ],
    subjects: [
      { name: 'Physics', code: 'PHY-101' },
      { name: 'Chemistry', code: 'CHEM-101' },
      { name: 'Mathematics', code: 'MATH-101' },
    ],
    feeTitle: 'Monthly Coaching Fee',
    examTitle: 'Weekly Mock Test 4',
    certCourse: 'Physics Foundation Program',
  },
  college: {
    name: 'Metro Engineering College',
    shortCode: 'MEC',
    groups: [
      { name: 'Semester 4', section: 'CS-A' },
      { name: 'Semester 4', section: 'CS-B' },
    ],
    subjects: [
      { name: 'Data Structures & Algorithms', code: 'CS-401' },
      { name: 'Database Systems', code: 'CS-402' },
      { name: 'Operating Systems', code: 'CS-403' },
    ],
    feeTitle: 'Semester 4 Tuition Fee',
    examTitle: 'End-Semester Examination',
    certCourse: 'B.Tech Computer Science Module',
  },
};

const STUDENT_NAMES = [
  'Aashutosh Kumar',
  'Annu Sharma',
  'Rohan Verma',
  'Priya Patel',
  'Kabir Singh',
  'Neha Gupta',
  'Arjun Nair',
  'Sanya Malhotra',
  'Vikram Joshi',
  'Diya Iyer',
];

async function seedPreset(type = 'school') {
  const validType = ['school', 'tuition', 'college'].includes(type) ? type : 'school';
  await runMigrations();

  const existingUsers = await User.count();
  if (existingUsers > 0) {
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
        holidays_json: JSON.stringify(['2026-01-26', '2026-08-15']),
        modules_json: JSON.stringify(preset.modules),
        parent_contact: preset.parentContact,
        low_attendance_threshold: 75,
        is_setup_complete: true,
      },
      { transaction: t }
    );

    // 1 Admin
    const adminUser = await User.create(
      { name: 'Primary Admin', email: `admin@${validType}.edu`, phone: '9000000001', password_hash: passHash },
      { transaction: t }
    );
    await UserRole.create({ user_id: adminUser.id, role_id: adminRole.id }, { transaction: t });

    // 2 Teachers
    const teacher1 = await User.create(
      { name: 'Prof. Aarav Mehta', email: `teacher@${validType}.edu`, phone: '9000000002', password_hash: passHash },
      { transaction: t }
    );
    const teacher2 = await User.create(
      { name: 'Dr. Kavita Rao', email: `teacher2@${validType}.edu`, phone: '9000000003', password_hash: passHash },
      { transaction: t }
    );
    await UserRole.create({ user_id: teacher1.id, role_id: teacherRole.id }, { transaction: t });
    await UserRole.create({ user_id: teacher2.id, role_id: teacherRole.id }, { transaction: t });

    // 2 Groups & 3 Subjects
    const groups = [];
    for (const gDef of sample.groups) {
      const grp = await Group.create(
        { name: gDef.name, section: gDef.section, academic_session: '2026-27' },
        { transaction: t }
      );
      groups.push(grp);
    }

    const subjects = [];
    for (const sDef of sample.subjects) {
      const sub = await Subject.create({ name: sDef.name, code: sDef.code }, { transaction: t });
      subjects.push(sub);
    }

    for (const grp of groups) {
      for (const sub of subjects) {
        await GroupSubject.create({ group_id: grp.id, subject_id: sub.id }, { transaction: t });
      }
    }

    await TeacherAssignment.create({ teacher_id: teacher1.id, group_id: groups[0].id, subject_id: subjects[0].id }, { transaction: t });
    await TeacherAssignment.create({ teacher_id: teacher1.id, group_id: groups[0].id, subject_id: subjects[1].id }, { transaction: t });
    await TeacherAssignment.create({ teacher_id: teacher2.id, group_id: groups[1].id, subject_id: subjects[0].id }, { transaction: t });
    await TeacherAssignment.create({ teacher_id: teacher2.id, group_id: groups[1].id, subject_id: subjects[2].id }, { transaction: t });

    // Timetable slots
    await TimetableSlot.create(
      { group_id: groups[0].id, subject_id: subjects[0].id, teacher_id: teacher1.id, day_of_week: 'Monday', period_time: '09:00 AM - 09:50 AM', room: 'Room 101' },
      { transaction: t }
    );
    await TimetableSlot.create(
      { group_id: groups[0].id, subject_id: subjects[1].id, teacher_id: teacher1.id, day_of_week: 'Tuesday', period_time: '10:00 AM - 10:50 AM', room: 'Lab 2' },
      { transaction: t }
    );
    await TimetableSlot.create(
      { group_id: groups[1].id, subject_id: subjects[2].id, teacher_id: teacher2.id, day_of_week: 'Wednesday', period_time: '11:00 AM - 11:50 AM', room: 'Room 204' },
      { transaction: t }
    );

    // Fee Structure
    const feeStruct = await FeeStructure.create(
      { group_id: groups[0].id, title: sample.feeTitle, period: 'session', amount: 12000, due_date: '2026-12-31' },
      { transaction: t }
    );

    // Exams
    const exam1 = await Exam.create(
      { group_id: groups[0].id, subject_id: subjects[0].id, title: sample.examTitle, exam_type: 'midterm', exam_date: '2026-12-01', max_marks: 100, created_by: adminUser.id },
      { transaction: t }
    );

    // 10 Students
    const today = new Date().toISOString().slice(0, 10);
    for (let i = 0; i < STUDENT_NAMES.length; i++) {
      const idx = i + 1;
      const email = idx === 1 ? `student@${validType}.edu` : `student${idx}@${validType}.edu`;
      const phone = `90000001${String(idx).padStart(2, '0')}`;
      const stuUser = await User.create(
        { name: STUDENT_NAMES[i], email, phone, password_hash: passHash },
        { transaction: t }
      );
      await UserRole.create({ user_id: stuUser.id, role_id: studentRole.id }, { transaction: t });

      const stu = await Student.create(
        {
          user_id: stuUser.id,
          roll_number: `${sample.shortCode}-${String(idx).padStart(3, '0')}`,
          guardian_name: `Parent of ${STUDENT_NAMES[i].split(' ')[0]}`,
          guardian_phone: `98000001${String(idx).padStart(2, '0')}`,
        },
        { transaction: t }
      );

      const grp = i < 5 ? groups[0] : groups[1];
      await Enrollment.create({ student_id: stu.id, group_id: grp.id, status: 'active' }, { transaction: t });

      // Attendance
      await Attendance.create(
        { student_id: stu.id, group_id: grp.id, subject_id: subjects[0].id, date: today, status: i % 5 === 4 ? 'absent' : 'present', marked_by: teacher1.id },
        { transaction: t }
      );

      // Fee assignment + partial/full payment for variety
      const paid = i < 4 ? 12000 : i < 7 ? 6000 : 0;
      const status = paid === 12000 ? 'paid' : paid > 0 ? 'partial' : 'pending';
      const fa = await FeeAssignment.create(
        {
          student_id: stu.id,
          fee_structure_id: feeStruct.id,
          title: sample.feeTitle,
          total_amount: 12000,
          discount_amount: 0,
          net_amount: 12000,
          paid_amount: paid,
          status,
          due_date: '2026-12-31',
        },
        { transaction: t }
      );
      if (paid > 0) {
        const pay = await Payment.create(
          { fee_assignment_id: fa.id, student_id: stu.id, amount: paid, method: 'upi', reference_no: `UPI-${1000 + idx}`, recorded_by: adminUser.id },
          { transaction: t }
        );
        await Receipt.create({ payment_id: pay.id, receipt_number: `REC-2026-${String(idx).padStart(4, '0')}` }, { transaction: t });
      }

      // Marks for first group students
      if (i < 5) {
        await Mark.create(
          { exam_id: exam1.id, student_id: stu.id, marks_obtained: 72 + i * 5, appeared: true, entered_by: teacher1.id },
          { transaction: t }
        );
      }
    }

    // Notice, Assignment, Quiz, Certificate Template
    await Notice.create(
      {
        title: `Welcome to ${sample.name}`,
        message: 'Classes and batch schedules for the 2026-27 academic session are now live.',
        target_type: 'all',
        created_by: adminUser.id,
      },
      { transaction: t }
    );

    await Assignment.create(
      {
        group_id: groups[0].id,
        subject_id: subjects[0].id,
        title: 'Practice Sheet 1',
        description: 'Complete exercises 1 to 10 and submit PDF.',
        deadline: '2026-12-30',
        max_marks: 20,
        created_by: teacher1.id,
      },
      { transaction: t }
    );

    const quiz = await Quiz.create(
      {
        group_id: groups[0].id,
        subject_id: subjects[0].id,
        title: 'Quick Foundation Quiz',
        time_limit_minutes: 15,
        created_by: teacher1.id,
      },
      { transaction: t }
    );
    await QuizQuestion.create(
      {
        quiz_id: quiz.id,
        question_type: 'mcq',
        prompt: 'What is 12 x 8?',
        options_json: JSON.stringify(['84', '96', '104', '88']),
        correct_option: '96',
        marks: 2,
      },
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

    saveConfigFile(formatSettingsRow(setting));
  });

  console.log(`Seeded "${validType}" preset (${sample.name}): 1 admin, 2 teachers, 10 students (password: Password123).`);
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
