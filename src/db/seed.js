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
  AcademicEvent,
  LeaveRequest,
  SyllabusTopic,
  PtmSlot,
  TeacherAttendance,
  TeacherSalary,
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
      { name: 'Class 9', section: 'A' },
    ],
    subjects: [
      { name: 'Mathematics', code: 'MATH-10' },
      { name: 'Science', code: 'SCI-10' },
      { name: 'English', code: 'ENG-10' },
      { name: 'Social Studies', code: 'SST-10' },
    ],
    feeTitle: 'Annual Tuition Fee Term 1',
    feeTitle2: 'Science Lab & Activity Fee',
    examTitle: 'Half-Yearly Examination',
    examTitle2: 'Unit Test 2',
    examTitle3: 'Pre-Board Mock',
    certCourse: 'Class 10 Academic Excellence',
  },
  tuition: {
    name: 'Apex Coaching Institute',
    shortCode: 'ACI',
    groups: [
      { name: 'JEE Batch 2026', section: 'Morning' },
      { name: 'NEET Batch 2026', section: 'Evening' },
      { name: 'Foundation Batch', section: 'Weekend' },
    ],
    subjects: [
      { name: 'Physics', code: 'PHY-101' },
      { name: 'Chemistry', code: 'CHEM-101' },
      { name: 'Mathematics', code: 'MATH-101' },
      { name: 'Biology', code: 'BIO-101' },
    ],
    feeTitle: 'Monthly Coaching Fee',
    feeTitle2: 'Test Series & Material Fee',
    examTitle: 'Weekly Mock Test 4',
    examTitle2: 'Full Syllabus Test 1',
    examTitle3: 'Chapter Assessment 3',
    certCourse: 'Physics Foundation Program',
  },
  college: {
    name: 'Metro Engineering College',
    shortCode: 'MEC',
    groups: [
      { name: 'Semester 4', section: 'CS-A' },
      { name: 'Semester 4', section: 'CS-B' },
      { name: 'Semester 2', section: 'IT-A' },
    ],
    subjects: [
      { name: 'Data Structures & Algorithms', code: 'CS-401' },
      { name: 'Database Systems', code: 'CS-402' },
      { name: 'Operating Systems', code: 'CS-403' },
      { name: 'Computer Networks', code: 'CS-404' },
    ],
    feeTitle: 'Semester 4 Tuition Fee',
    feeTitle2: 'Examination & Library Fee',
    examTitle: 'End-Semester Examination',
    examTitle2: 'Mid-Semester Test',
    examTitle3: 'Lab Practical Evaluation',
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

async function seedPreset(type = 'school', passwords) {
  const validType = ['school', 'tuition', 'college'].includes(type) ? type : 'school';
  await runMigrations();

  const existingUsers = await User.count();
  if (existingUsers > 0) {
    console.log(`Database already has users. Skipping seed for "${validType}".`);
    return;
  }

  const preset = getPreset(validType);
  const sample = PRESET_SAMPLES[validType];
  const [adminHash, teacherHash, studentHash] = (passwords || Array(3).fill('Password123')).map(p => bcrypt.hashSync(p, 10));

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

    // 2 Admins
    const adminUser = await User.create(
      { name: 'Primary Admin', email: `admin@${validType}.edu`, phone: '9000000001', password_hash: adminHash },
      { transaction: t }
    );
    const adminUser2 = await User.create(
      { name: 'Meera Kulkarni', email: `admin2@${validType}.edu`, phone: '9000000011', password_hash: adminHash },
      { transaction: t }
    );
    await UserRole.create({ user_id: adminUser.id, role_id: adminRole.id }, { transaction: t });
    await UserRole.create({ user_id: adminUser2.id, role_id: adminRole.id }, { transaction: t });

    // 4 Teachers (teacher2 also has admin role)
    const teacher1 = await User.create(
      { name: 'Prof. Aarav Mehta', email: `teacher@${validType}.edu`, phone: '9000000002', password_hash: teacherHash },
      { transaction: t }
    );
    const teacher2 = await User.create(
      { name: 'Dr. Kavita Rao', email: `teacher2@${validType}.edu`, phone: '9000000003', password_hash: teacherHash },
      { transaction: t }
    );
    const teacher3 = await User.create(
      { name: 'Mr. Vikram Deshmukh', email: `teacher3@${validType}.edu`, phone: '9000000004', password_hash: teacherHash },
      { transaction: t }
    );
    const teacher4 = await User.create(
      { name: 'Ms. Ritu Sharma', email: `teacher4@${validType}.edu`, phone: '9000000005', password_hash: teacherHash },
      { transaction: t }
    );
    await UserRole.create({ user_id: teacher1.id, role_id: teacherRole.id }, { transaction: t });
    await UserRole.create({ user_id: teacher2.id, role_id: teacherRole.id }, { transaction: t });
    await UserRole.create({ user_id: teacher2.id, role_id: adminRole.id }, { transaction: t });
    await UserRole.create({ user_id: teacher3.id, role_id: teacherRole.id }, { transaction: t });
    await UserRole.create({ user_id: teacher4.id, role_id: teacherRole.id }, { transaction: t });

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
    await TeacherAssignment.create({ teacher_id: teacher3.id, group_id: groups[0].id, subject_id: subjects[2].id }, { transaction: t });
    await TeacherAssignment.create({ teacher_id: teacher4.id, group_id: groups[2].id, subject_id: subjects[3].id }, { transaction: t });

    // Timetable slots across Monday–Saturday so Today's Schedule is always populated
    const timetableSeed = [
      { group_id: groups[0].id, subject_id: subjects[0].id, teacher_id: teacher1.id, day_of_week: 'Monday', period_time: '09:00 AM - 09:50 AM', room: 'Room 101' },
      { group_id: groups[0].id, subject_id: subjects[1].id, teacher_id: teacher1.id, day_of_week: 'Monday', period_time: '10:00 AM - 10:50 AM', room: 'Lab 2' },
      { group_id: groups[1].id, subject_id: subjects[2].id, teacher_id: teacher2.id, day_of_week: 'Monday', period_time: '11:00 AM - 11:50 AM', room: 'Room 204' },
      { group_id: groups[0].id, subject_id: subjects[1].id, teacher_id: teacher1.id, day_of_week: 'Tuesday', period_time: '10:00 AM - 10:50 AM', room: 'Lab 2' },
      { group_id: groups[1].id, subject_id: subjects[0].id, teacher_id: teacher2.id, day_of_week: 'Tuesday', period_time: '11:00 AM - 11:50 AM', room: 'Room 202' },
      { group_id: groups[1].id, subject_id: subjects[2].id, teacher_id: teacher2.id, day_of_week: 'Wednesday', period_time: '11:00 AM - 11:50 AM', room: 'Room 204' },
      { group_id: groups[0].id, subject_id: subjects[2].id, teacher_id: teacher3.id, day_of_week: 'Wednesday', period_time: '09:00 AM - 09:50 AM', room: 'Room 103' },
      { group_id: groups[0].id, subject_id: subjects[0].id, teacher_id: teacher1.id, day_of_week: 'Thursday', period_time: '09:00 AM - 09:50 AM', room: 'Room 101' },
      { group_id: groups[0].id, subject_id: subjects[2].id, teacher_id: teacher3.id, day_of_week: 'Thursday', period_time: '10:15 AM - 11:05 AM', room: 'Room 103' },
      { group_id: groups[1].id, subject_id: subjects[0].id, teacher_id: teacher2.id, day_of_week: 'Thursday', period_time: '04:00 PM - 04:50 PM', room: 'Room 202' },
      { group_id: groups[0].id, subject_id: subjects[1].id, teacher_id: teacher1.id, day_of_week: 'Friday', period_time: '09:00 AM - 09:50 AM', room: 'Lab 2' },
      { group_id: groups[1].id, subject_id: subjects[2].id, teacher_id: teacher2.id, day_of_week: 'Friday', period_time: '04:00 PM - 04:50 PM', room: 'Room 204' },
      { group_id: groups[2].id, subject_id: subjects[3].id, teacher_id: teacher4.id, day_of_week: 'Saturday', period_time: '10:00 AM - 11:00 AM', room: 'Room 301' },
    ];
    await TimetableSlot.bulkCreate(timetableSeed, { transaction: t });

    // Fee Structures
    const feeStruct = await FeeStructure.create(
      { group_id: groups[0].id, title: sample.feeTitle, period: 'session', amount: 12000, due_date: '2026-12-31' },
      { transaction: t }
    );
    const feeStruct2 = await FeeStructure.create(
      { group_id: groups[1].id, title: sample.feeTitle2, period: 'term', amount: 8500, due_date: '2026-12-31' },
      { transaction: t }
    );

    // Exams
    const exam1 = await Exam.create(
      { group_id: groups[0].id, subject_id: subjects[0].id, title: sample.examTitle, exam_type: 'midterm', exam_date: '2026-12-01', max_marks: 100, created_by: adminUser.id },
      { transaction: t }
    );
    const exam2 = await Exam.create(
      { group_id: groups[0].id, subject_id: subjects[1].id, title: sample.examTitle2, exam_type: 'unit_test', exam_date: '2026-12-08', max_marks: 50, created_by: teacher1.id },
      { transaction: t }
    );
    const exam3 = await Exam.create(
      { group_id: groups[1].id, subject_id: subjects[2].id, title: sample.examTitle3, exam_type: 'quiz', exam_date: '2026-12-12', max_marks: 100, created_by: teacher2.id },
      { transaction: t }
    );

    // 10 Students
    const today = new Date().toISOString().slice(0, 10);
    const seededStudents = [];
    for (let i = 0; i < STUDENT_NAMES.length; i++) {
      const idx = i + 1;
      const email = idx === 1 ? `student@${validType}.edu` : `student${idx}@${validType}.edu`;
      const phone = `90000001${String(idx).padStart(2, '0')}`;
      const stuUser = await User.create(
        { name: STUDENT_NAMES[i], email, phone, password_hash: studentHash },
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

      const grp = i < 4 ? groups[0] : i < 8 ? groups[1] : groups[2];
      await Enrollment.create({ student_id: stu.id, group_id: grp.id, status: 'active' }, { transaction: t });
      seededStudents.push({ stu, stuUser, grp });

      // Attendance across 3 days
      const prevDay1 = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
      const prevDay2 = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
      await Attendance.bulkCreate(
        [
          { student_id: stu.id, group_id: grp.id, subject_id: subjects[0].id, date: today, status: i % 5 === 4 ? 'absent' : 'present', marked_by: teacher1.id },
          { student_id: stu.id, group_id: grp.id, subject_id: subjects[0].id, date: prevDay1, status: i % 6 === 5 ? 'late' : 'present', marked_by: teacher1.id },
          { student_id: stu.id, group_id: grp.id, subject_id: subjects[1].id, date: prevDay2, status: i % 7 === 6 ? 'absent' : 'present', marked_by: teacher1.id },
        ],
        { transaction: t }
      );

      // Fee assignment + partial/full payment for variety
      const useStruct2 = i >= 4;
      const activeStruct = useStruct2 ? feeStruct2 : feeStruct;
      const netAmt = activeStruct.amount;
      const paid = i < 4 ? netAmt : i < 7 ? Math.round(netAmt / 2) : 0;
      const status = paid === netAmt ? 'paid' : paid > 0 ? 'partial' : 'pending';
      const fa = await FeeAssignment.create(
        {
          student_id: stu.id,
          fee_structure_id: activeStruct.id,
          title: activeStruct.title,
          total_amount: netAmt,
          discount_amount: 0,
          net_amount: netAmt,
          paid_amount: paid,
          status,
          due_date: '2026-12-31',
        },
        { transaction: t }
      );
      if (paid > 0) {
        const pay = await Payment.create(
          { fee_assignment_id: fa.id, student_id: stu.id, amount: paid, method: i % 2 === 0 ? 'upi' : 'bank_transfer', reference_no: `UPI-${1000 + idx}`, recorded_by: adminUser.id },
          { transaction: t }
        );
        await Receipt.create({ payment_id: pay.id, receipt_number: `REC-2026-${String(idx).padStart(4, '0')}` }, { transaction: t });
      }

      // Marks for exams
      if (i < 4) {
        await Mark.create(
          { exam_id: exam1.id, student_id: stu.id, marks_obtained: 72 + i * 6, appeared: true, entered_by: teacher1.id },
          { transaction: t }
        );
        await Mark.create(
          { exam_id: exam2.id, student_id: stu.id, marks_obtained: 36 + i * 3, appeared: true, entered_by: teacher1.id },
          { transaction: t }
        );
      } else if (i < 8) {
        await Mark.create(
          { exam_id: exam3.id, student_id: stu.id, marks_obtained: 68 + (i - 4) * 7, appeared: true, entered_by: teacher2.id },
          { transaction: t }
        );
      }
    }

    // Notices
    await Notice.bulkCreate(
      [
        {
          title: `Welcome to ${sample.name}`,
          message: 'Classes and batch schedules for the 2026-27 academic session are now live.',
          target_type: 'all',
          created_by: adminUser.id,
        },
        {
          title: 'Mid-Term Exam Schedule Released',
          message: 'Please review the Academic Calendar and prepare all Unit 1 & Unit 2 chapters.',
          target_type: 'students',
          created_by: adminUser.id,
        },
        {
          title: 'Monthly Faculty Review Meeting',
          message: 'All faculty members are requested to submit syllabus progress by Friday 4 PM.',
          target_type: 'teachers',
          created_by: adminUser.id,
        },
        {
          title: 'Extra Doubt Clearing Session',
          message: 'Special problem-solving session scheduled this Saturday morning.',
          target_type: 'group',
          target_group_id: groups[0].id,
          created_by: teacher1.id,
        },
      ],
      { transaction: t }
    );

    // Assignments
    const asg1 = await Assignment.create(
      {
        group_id: groups[0].id,
        subject_id: subjects[0].id,
        title: 'Practice Sheet 1: Core Concepts',
        description: 'Complete exercises 1 to 10 and submit PDF.',
        deadline: '2026-12-30',
        max_marks: 20,
        created_by: teacher1.id,
      },
      { transaction: t }
    );
    const asg2 = await Assignment.create(
      {
        group_id: groups[0].id,
        subject_id: subjects[1].id,
        title: 'Lab Worksheet & Observations',
        description: 'Upload your experiment readings and error analysis.',
        deadline: '2026-12-28',
        max_marks: 25,
        created_by: teacher1.id,
      },
      { transaction: t }
    );
    await Assignment.create(
      {
        group_id: groups[1].id,
        subject_id: subjects[2].id,
        title: 'Problem Set 2: Applied Drills',
        description: 'Solve all 15 numerical questions in neat handwriting.',
        deadline: '2026-12-29',
        max_marks: 30,
        created_by: teacher2.id,
      },
      { transaction: t }
    );

    // Quizzes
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
    await QuizQuestion.bulkCreate(
      [
        { quiz_id: quiz.id, question_type: 'mcq', prompt: 'What is 12 x 8?', options_json: JSON.stringify(['84', '96', '104', '88']), correct_option: '96', marks: 2 },
        { quiz_id: quiz.id, question_type: 'mcq', prompt: 'SI unit of Force is?', options_json: JSON.stringify(['Joule', 'Newton', 'Watt', 'Pascal']), correct_option: 'Newton', marks: 2 },
        { quiz_id: quiz.id, question_type: 'mcq', prompt: 'Value of g on Earth (approx)?', options_json: JSON.stringify(['8.9 m/s^2', '9.8 m/s^2', '10.8 m/s^2', '7.8 m/s^2']), correct_option: '9.8 m/s^2', marks: 2 },
      ],
      { transaction: t }
    );
    const quiz2 = await Quiz.create(
      {
        group_id: groups[1].id,
        subject_id: subjects[2].id,
        title: 'Weekly Concept Check',
        time_limit_minutes: 20,
        created_by: teacher2.id,
      },
      { transaction: t }
    );
    await QuizQuestion.bulkCreate(
      [
        { quiz_id: quiz2.id, question_type: 'mcq', prompt: 'Derivative of sin(x) is?', options_json: JSON.stringify(['cos(x)', '-cos(x)', 'tan(x)', 'sec(x)']), correct_option: 'cos(x)', marks: 2 },
        { quiz_id: quiz2.id, question_type: 'mcq', prompt: 'Sum of angles in a triangle?', options_json: JSON.stringify(['90 deg', '180 deg', '270 deg', '360 deg']), correct_option: '180 deg', marks: 2 },
      ],
      { transaction: t }
    );

    const tpl = await CertificateTemplate.create(
      {
        name: 'Standard Completion Certificate',
        body_text: 'This is to certify that {{student_name}} has successfully completed {{course_title}}.',
        positions_json: JSON.stringify(DEFAULT_POSITIONS),
        min_attendance_pct: 75,
        min_marks_pct: 40,
      },
      { transaction: t }
    );

    // Additional Demo Data for All New & Core Features
    const curMonth = today.slice(0, 7);
    const d1 = `${curMonth}-02`;
    const d2 = `${curMonth}-05`;
    const d3 = `${curMonth}-18`;
    const d4 = `${curMonth}-22`;

    // Notice Recipients (unread notifications)
    const firstNotice = await Notice.findOne({ order: [['id', 'ASC']], transaction: t });
    if (firstNotice) {
      for (const sEntry of seededStudents.slice(0, 3)) {
        await NoticeRecipient.create({ notice_id: firstNotice.id, user_id: sEntry.stuUser.id, is_read: false }, { transaction: t });
      }
      await NoticeRecipient.create({ notice_id: firstNotice.id, user_id: teacher1.id, is_read: false }, { transaction: t });
    }

    // Assignment Submissions (graded + pending)
    if (seededStudents.length >= 4) {
      await Submission.bulkCreate(
        [
          { assignment_id: asg1.id, student_id: seededStudents[0].stu.id, content_text: 'Completed all 10 problems with step-by-step derivations.', marks_obtained: 18, feedback: 'Well structured solution!', graded_by: teacher1.id, graded_at: new Date() },
          { assignment_id: asg1.id, student_id: seededStudents[1].stu.id, content_text: 'Submitted answers for review.' },
          { assignment_id: asg2.id, student_id: seededStudents[0].stu.id, content_text: 'Attached experiment readings and graph.', marks_obtained: 23, feedback: 'Great accuracy!', graded_by: teacher1.id, graded_at: new Date() },
          { assignment_id: asg2.id, student_id: seededStudents[2].stu.id, content_text: 'Lab worksheet uploaded.' },
        ],
        { transaction: t }
      );
    }

    // Quiz Attempts (student 2 & 3 attempted, student 1 left open to test)
    if (seededStudents.length >= 4) {
      await QuizAttempt.bulkCreate(
        [
          { quiz_id: quiz.id, student_id: seededStudents[1].stu.id, answers_json: JSON.stringify({}), score: 6, max_score: 6, submitted_at: new Date() },
          { quiz_id: quiz.id, student_id: seededStudents[2].stu.id, answers_json: JSON.stringify({}), score: 4, max_score: 6, submitted_at: new Date() },
          { quiz_id: quiz2.id, student_id: seededStudents[4].stu.id, answers_json: JSON.stringify({}), score: 4, max_score: 4, submitted_at: new Date() },
        ],
        { transaction: t }
      );
    }

    // Certificates (2 approved, 2 requested)
    if (seededStudents.length >= 4) {
      await Certificate.bulkCreate(
        [
          {
            cert_id: `${sample.shortCode}-2026-DEMO01`,
            template_id: tpl.id,
            student_id: seededStudents[0].stu.id,
            group_id: seededStudents[0].grp.id,
            student_name: seededStudents[0].stuUser.name,
            course_title: sample.certCourse,
            issue_date: today,
            status: 'approved',
            requested_by: teacher1.id,
            approved_by: adminUser.id,
            approved_at: new Date(),
          },
          {
            cert_id: `${sample.shortCode}-2026-DEMO02`,
            template_id: tpl.id,
            student_id: seededStudents[1].stu.id,
            group_id: seededStudents[1].grp.id,
            student_name: seededStudents[1].stuUser.name,
            course_title: sample.certCourse,
            issue_date: today,
            status: 'requested',
            requested_by: teacher1.id,
          },
          {
            cert_id: `${sample.shortCode}-2026-DEMO03`,
            template_id: tpl.id,
            student_id: seededStudents[2].stu.id,
            group_id: seededStudents[2].grp.id,
            student_name: seededStudents[2].stuUser.name,
            course_title: sample.certCourse,
            issue_date: today,
            status: 'approved',
            requested_by: teacher1.id,
            approved_by: adminUser.id,
            approved_at: new Date(),
          },
          {
            cert_id: `${sample.shortCode}-2026-DEMO04`,
            template_id: tpl.id,
            student_id: seededStudents[3].stu.id,
            group_id: seededStudents[3].grp.id,
            student_name: seededStudents[3].stuUser.name,
            course_title: sample.certCourse,
            issue_date: today,
            status: 'requested',
            requested_by: teacher2.id,
          },
        ],
        { transaction: t }
      );
    }

    // Syllabus Topics
    await SyllabusTopic.bulkCreate(
      [
        { group_id: groups[0].id, subject_id: subjects[0].id, unit_order: 1, title: 'Unit 1 Foundations & Core Concepts', description: 'Introductory definitions and solved examples', status: 'completed', completed_date: d1, updated_by: teacher1.id },
        { group_id: groups[0].id, subject_id: subjects[0].id, unit_order: 2, title: 'Unit 2 Problem Solving Techniques', description: 'Practice worksheets and derivations', status: 'in_progress', updated_by: teacher1.id },
        { group_id: groups[0].id, subject_id: subjects[0].id, unit_order: 3, title: 'Unit 3 Advanced Applications', description: 'Exam-level mixed problems', status: 'pending', updated_by: teacher1.id },
        { group_id: groups[0].id, subject_id: subjects[1].id, unit_order: 1, title: 'Unit 1 Core Principles', description: 'Theory and lab fundamentals', status: 'completed', completed_date: d2, updated_by: teacher1.id },
        { group_id: groups[0].id, subject_id: subjects[1].id, unit_order: 2, title: 'Unit 2 Experimental Methods', description: 'Lab instrumentation and precision', status: 'in_progress', updated_by: teacher1.id },
        { group_id: groups[1].id, subject_id: subjects[2].id, unit_order: 1, title: 'Unit 1 Analytical Foundations', description: 'Core theorems and proofs', status: 'completed', completed_date: d1, updated_by: teacher2.id },
        { group_id: groups[1].id, subject_id: subjects[2].id, unit_order: 2, title: 'Unit 2 Speed & Accuracy Drills', description: 'Timed practice modules', status: 'pending', updated_by: teacher2.id },
      ],
      { transaction: t }
    );

    // Leave Requests
    if (seededStudents.length >= 4) {
      await LeaveRequest.bulkCreate(
        [
          { student_id: seededStudents[0].stu.id, group_id: seededStudents[0].grp.id, from_date: d3, to_date: d3, reason: 'Family function out of town', status: 'pending' },
          { student_id: seededStudents[1].stu.id, group_id: seededStudents[1].grp.id, from_date: d2, to_date: d2, reason: 'Medical appointment', status: 'approved', reviewed_by: teacher1.id, review_note: 'Approved', reviewed_at: new Date() },
          { student_id: seededStudents[2].stu.id, group_id: seededStudents[2].grp.id, from_date: d4, to_date: d4, reason: 'Inter-school competition', status: 'pending' },
          { student_id: seededStudents[3].stu.id, group_id: seededStudents[3].grp.id, from_date: d1, to_date: d1, reason: 'Personal travel', status: 'rejected', reviewed_by: teacher1.id, review_note: 'Exam scheduled on same day', reviewed_at: new Date() },
        ],
        { transaction: t }
      );
    }

    // Academic Calendar Events
    await AcademicEvent.bulkCreate(
      [
        { title: 'Monthly Parent Orientation', event_date: d3, event_type: 'event', group_id: null, description: 'General academic progress briefing', created_by: adminUser.id },
        { title: 'Mid-Term Prep Workshop', event_date: d4, event_type: 'event', group_id: groups[0].id, description: 'Revision and doubt clearing', created_by: teacher1.id },
        { title: 'Annual Foundation Day', event_date: `${curMonth}-25`, event_type: 'holiday', group_id: null, description: 'Institute holiday', created_by: adminUser.id },
        { title: 'Science & Tech Quiz Bowl', event_date: `${curMonth}-15`, event_type: 'event', group_id: null, description: 'Inter-batch competition', created_by: adminUser2.id },
      ],
      { transaction: t }
    );

    // PTM (Parents) & Doubt Slots (Students)
    await PtmSlot.bulkCreate(
      [
        { teacher_id: teacher1.id, group_id: groups[0].id, slot_date: d3, start_time: '10:00 AM', end_time: '10:30 AM', slot_type: 'ptm', title: 'Term 1 Parent Review', meeting_mode: 'in_person', status: 'open' },
        { teacher_id: teacher1.id, group_id: groups[0].id, slot_date: d3, start_time: '10:30 AM', end_time: '11:00 AM', slot_type: 'ptm', title: 'Term 1 Parent Review', meeting_mode: 'online', meeting_link: 'https://meet.example.com/ptm-1', status: 'booked', booked_by_student_id: seededStudents[1].stu.id, booking_note: 'Parent discussion on test prep', booked_at: new Date() },
        { teacher_id: teacher2.id, group_id: groups[1].id, slot_date: d4, start_time: '11:00 AM', end_time: '11:30 AM', slot_type: 'ptm', title: 'Progress & Attendance Sync', meeting_mode: 'in_person', status: 'open' },
        { teacher_id: teacher1.id, group_id: groups[0].id, slot_date: d4, start_time: '04:00 PM', end_time: '04:30 PM', slot_type: 'doubt', title: 'Numerical Doubt Session', meeting_mode: 'in_person', status: 'open' },
        { teacher_id: teacher1.id, group_id: groups[0].id, slot_date: d4, start_time: '04:30 PM', end_time: '05:00 PM', slot_type: 'doubt', title: 'Formula Revision Doubts', meeting_mode: 'online', meeting_link: 'https://meet.example.com/doubt-1', status: 'booked', booked_by_student_id: seededStudents[0].stu.id, booking_note: 'Need help with Unit 2 problems', booked_at: new Date() },
        { teacher_id: teacher3.id, group_id: groups[0].id, slot_date: `${curMonth}-20`, start_time: '05:00 PM', end_time: '05:30 PM', slot_type: 'doubt', title: 'Problem Solving Clinic', meeting_mode: 'online', meeting_link: 'https://meet.example.com/doubt-2', status: 'open' },
      ],
      { transaction: t }
    );

    // Teacher Attendance & Salaries
    await TeacherAttendance.bulkCreate(
      [
        { teacher_id: teacher1.id, date: d1, status: 'present', remarks: 'On time', marked_by: adminUser.id },
        { teacher_id: teacher1.id, date: d2, status: 'absent', remarks: 'Personal leave', marked_by: adminUser.id },
        { teacher_id: teacher2.id, date: d1, status: 'present', remarks: 'On time', marked_by: adminUser.id },
        { teacher_id: teacher2.id, date: d2, status: 'present', remarks: 'On time', marked_by: adminUser.id },
        { teacher_id: teacher3.id, date: d1, status: 'present', remarks: 'On time', marked_by: adminUser.id },
        { teacher_id: teacher3.id, date: d2, status: 'late', remarks: '10 min late', marked_by: adminUser.id },
        { teacher_id: teacher4.id, date: d1, status: 'present', remarks: 'On time', marked_by: adminUser.id },
      ],
      { transaction: t }
    );

    await TeacherSalary.bulkCreate(
      [
        { teacher_id: teacher1.id, month: curMonth, base_salary: 40000, bonus: 2000, deductions: 1500, net_salary: 40500, status: 'paid', paid_date: today, payment_method: 'bank_transfer', reference_no: 'SAL-2026-001', notes: '1 absent day deducted + extra class bonus', created_by: adminUser.id },
        { teacher_id: teacher2.id, month: curMonth, base_salary: 38000, bonus: 0, deductions: 0, net_salary: 38000, status: 'pending', notes: 'Full attendance', created_by: adminUser.id },
        { teacher_id: teacher3.id, month: curMonth, base_salary: 35000, bonus: 1000, deductions: 0, net_salary: 36000, status: 'paid', paid_date: today, payment_method: 'upi', reference_no: 'SAL-2026-002', notes: 'Punctuality & extra lab', created_by: adminUser.id },
        { teacher_id: teacher4.id, month: curMonth, base_salary: 32000, bonus: 0, deductions: 0, net_salary: 32000, status: 'pending', notes: 'Weekend batch', created_by: adminUser.id },
      ],
      { transaction: t }
    );

    // Study Documents & Activity Logs
    await StudyDocument.bulkCreate(
      [
        { title: `${subjects[0].name} Formula Sheet`, doc_type: 'notes', group_id: groups[0].id, subject_id: subjects[0].id, file_path: '/uploads/sample-notes.pdf', uploaded_by: teacher1.id },
        { title: `${subjects[1].name} Lab Manual`, doc_type: 'reference', group_id: groups[0].id, subject_id: subjects[1].id, file_path: '/uploads/lab-manual.pdf', uploaded_by: teacher1.id },
        { title: `${subjects[2].name} Previous Year Papers`, doc_type: 'pyq', group_id: groups[1].id, subject_id: subjects[2].id, file_path: '/uploads/pyq-set.pdf', uploaded_by: teacher2.id },
      ],
      { transaction: t }
    );

    await ActivityLog.bulkCreate(
      [
        { user_id: adminUser.id, action: 'SEED', entity_type: 'institute', entity_id: 1, details: JSON.stringify({ preset: validType }) },
        { user_id: adminUser.id, action: 'PAY_SALARY', entity_type: 'TeacherSalary', entity_id: 1, details: JSON.stringify({ month: curMonth, net_salary: 40500 }) },
        { user_id: teacher1.id, action: 'MARK_ATTENDANCE', entity_type: 'Attendance', entity_id: 1, details: JSON.stringify({ date: today, group: groups[0].name }) },
        { user_id: adminUser.id, action: 'APPROVE_CERTIFICATE', entity_type: 'Certificate', entity_id: 1, details: JSON.stringify({ cert_id: `${sample.shortCode}-2026-DEMO01` }) },
        { user_id: teacher2.id, action: 'CREATE_EXAM', entity_type: 'Exam', entity_id: 3, details: JSON.stringify({ title: sample.examTitle3 }) },
      ],
      { transaction: t }
    );

    saveConfigFile(formatSettingsRow(setting));
  });

  console.log(`Seeded "${validType}" preset (${sample.name}): 2 admins, 4 teachers, 10 students.`);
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
