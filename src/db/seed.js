require('dotenv').config();
const bcrypt = require('bcryptjs');
const {
  sequelize, Integration, UpiClaim,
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
      { name: 'Foundation Batch', section: 'Afternoon' },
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
    examTitle: 'Internal Assessment',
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
  'Aditi Rao', 'Kunal Mehta', 'Zoya Khan', 'Ishaan Bose', 'Maya Das',
  'Riya Kapoor', 'Aditya Jain', 'Vihaan Sen', 'Mehul Shah', 'Ananya Roy',
  'Lakshya Singh', 'Nisha Reddy', 'Farah Ali', 'Tarun Bhat', 'Sneha Menon',
  'Dev Mishra', 'Ritu Bansal', 'Sahil Ahmed', 'Anika Paul', 'Manav Patil',
  'Isha Naik', 'Nikhil Sethi', 'Rhea Dutta', 'Pooja Yadav', 'Aarav Kumar',
  'Kavya Arora', 'Vivek Rao', 'Mira Pillai', 'Aryan Khanna', 'Simran Kaur',
  'Ankit Desai', 'Shreya Sinha', 'Ayaan Malik', 'Krisha Shah', 'Varun Lal',
  'Alia Mirza', 'Dhruv Saxena', 'Jiya Gupta', 'Rohan Kulkarni', 'Tanvi Joshi',
  'Samar Anand', 'Anjali Dubey', 'Fatima Sheikh', 'Rahul Rane', 'Naina Gill',
  'Tara Nair', 'Mohit Sharma', 'Arnav Vyas', 'Sana Hussain', 'Himani Rana',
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
  const coaching = validType === 'tuition';
  const payeeId = coaching ? 'apexcoaching@example' : 'metrocollege@example';
  const secondBatchSubject = coaching ? 3 : 2;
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

    await UserRole.create({ user_id: teacher3.id, role_id: teacherRole.id }, { transaction: t });
    await UserRole.create({ user_id: teacher4.id, role_id: teacherRole.id }, { transaction: t });

    // Batches and subjects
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
        if (coaching && ((grp === groups[0] && sub === subjects[3]) ||
            (grp === groups[1] && sub === subjects[2]))) continue;
        await GroupSubject.create({ group_id: grp.id, subject_id: sub.id }, { transaction: t });
      }
    }

    await TeacherAssignment.create({ teacher_id: teacher1.id, group_id: groups[0].id, subject_id: subjects[0].id }, { transaction: t });
    await TeacherAssignment.create({ teacher_id: teacher1.id, group_id: groups[0].id, subject_id: subjects[1].id }, { transaction: t });
    await TeacherAssignment.create({ teacher_id: teacher2.id, group_id: groups[1].id, subject_id: subjects[0].id }, { transaction: t });
    await TeacherAssignment.create({ teacher_id: teacher2.id, group_id: groups[1].id, subject_id: subjects[secondBatchSubject].id }, { transaction: t });
    await TeacherAssignment.create({ teacher_id: teacher3.id, group_id: groups[0].id, subject_id: subjects[2].id }, { transaction: t });
    await TeacherAssignment.create({ teacher_id: teacher4.id, group_id: groups[2].id, subject_id: subjects[3].id }, { transaction: t });

    // Timetable slots across Monday–Saturday so Today's Schedule is always populated
    const timetableSeed = [
      { group_id: groups[0].id, subject_id: subjects[0].id, teacher_id: teacher1.id, day_of_week: 'Monday', period_time: '09:00 AM - 09:50 AM', room: 'Room 101' },
      { group_id: groups[0].id, subject_id: subjects[1].id, teacher_id: teacher1.id, day_of_week: 'Monday', period_time: '10:00 AM - 10:50 AM', room: 'Lab 2' },
      { group_id: groups[1].id, subject_id: subjects[secondBatchSubject].id, teacher_id: teacher2.id, day_of_week: 'Monday', period_time: '11:00 AM - 11:50 AM', room: 'Room 204' },
      { group_id: groups[0].id, subject_id: subjects[1].id, teacher_id: teacher1.id, day_of_week: 'Tuesday', period_time: '10:00 AM - 10:50 AM', room: 'Lab 2' },
      { group_id: groups[1].id, subject_id: subjects[0].id, teacher_id: teacher2.id, day_of_week: 'Tuesday', period_time: '11:00 AM - 11:50 AM', room: 'Room 202' },
      { group_id: groups[1].id, subject_id: subjects[secondBatchSubject].id, teacher_id: teacher2.id, day_of_week: 'Wednesday', period_time: '11:00 AM - 11:50 AM', room: 'Room 204' },
      { group_id: groups[0].id, subject_id: subjects[2].id, teacher_id: teacher3.id, day_of_week: 'Wednesday', period_time: '09:00 AM - 09:50 AM', room: 'Room 103' },
      { group_id: groups[0].id, subject_id: subjects[0].id, teacher_id: teacher1.id, day_of_week: 'Thursday', period_time: '09:00 AM - 09:50 AM', room: 'Room 101' },
      { group_id: groups[0].id, subject_id: subjects[2].id, teacher_id: teacher3.id, day_of_week: 'Thursday', period_time: '10:15 AM - 11:05 AM', room: 'Room 103' },
      { group_id: groups[1].id, subject_id: subjects[0].id, teacher_id: teacher2.id, day_of_week: 'Thursday', period_time: '04:00 PM - 04:50 PM', room: 'Room 202' },
      { group_id: groups[0].id, subject_id: subjects[1].id, teacher_id: teacher1.id, day_of_week: 'Friday', period_time: '09:00 AM - 09:50 AM', room: 'Lab 2' },
      { group_id: groups[1].id, subject_id: subjects[secondBatchSubject].id, teacher_id: teacher2.id, day_of_week: 'Friday', period_time: '04:00 PM - 04:50 PM', room: 'Room 204' },
      { group_id: groups[2].id, subject_id: subjects[3].id, teacher_id: teacher4.id, day_of_week: 'Saturday', period_time: '10:00 AM - 11:00 AM', room: 'Room 301' },
    ];
    for (const day of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']) {
      for (const [index, subject, teacher, time, room] of [
        [0, 0, teacher1, '01:00 PM - 01:50 PM', 'Room 101'],
        [1, secondBatchSubject, teacher2, '02:00 PM - 02:50 PM', 'Room 204'],
        [2, 3, teacher4, '09:00 AM - 09:50 AM', 'Room 301'],
      ]) {
        timetableSeed.push({ group_id: groups[index].id, subject_id: subjects[subject].id,
          teacher_id: teacher.id, day_of_week: day, period_time: time, room });
      }
    }
    if (coaching) {
      await TeacherAssignment.create({ teacher_id: teacher1.id, group_id: groups[1].id,
        subject_id: subjects[1].id }, { transaction: t });
      const times = new Map([
        ['01:00 PM - 01:50 PM', '08:00 AM - 08:50 AM'],
        ['11:00 AM - 11:50 AM', '04:00 PM - 04:50 PM'],
        ['02:00 PM - 02:50 PM', '05:00 PM - 05:50 PM'],
        ['09:00 AM - 09:50 AM', '02:00 PM - 02:50 PM'],
        ['10:00 AM - 11:00 AM', '03:00 PM - 04:00 PM'],
      ]);
      for (const slot of timetableSeed) {
        if (slot.group_id === groups[1].id && slot.period_time.startsWith('02:') &&
            ['Monday', 'Wednesday', 'Friday'].includes(slot.day_of_week)) {
          slot.subject_id = subjects[1].id;
          slot.teacher_id = teacher1.id;
          slot.room = 'Lab 2';
        }
        if (slot.group_id !== groups[0].id || slot.period_time.startsWith('01:')) {
          slot.period_time = times.get(slot.period_time) || slot.period_time;
        }
      }
    }
    await TimetableSlot.bulkCreate(timetableSeed, { transaction: t });

    const now = Date.now();
    const dayAt = offset => new Date(now + offset * 86400000 + 19800000).toISOString().slice(0, 10);
    const feeStruct3 = await FeeStructure.create({
      group_id: groups[2].id, title: coaching ? 'Foundation Course Fee' : 'Laboratory and library fee', period: 'term',
      amount: 4500, due_date: dayAt(14),
    }, { transaction: t });
    await Integration.create({ id: 1, options: {
      whatsapp: true, prefix: '91', phone: '', upi: true, partial: true,
      vpa: payeeId, payee: sample.name,
    } }, { transaction: t });
    // Fee Structures
    const feeStruct = await FeeStructure.create(
      { group_id: groups[0].id, title: sample.feeTitle, period: 'session', amount: 12000, due_date: dayAt(14) },
      { transaction: t }
    );
    const feeStruct2 = await FeeStructure.create(
      { group_id: groups[1].id, title: sample.feeTitle2, period: 'term', amount: 8500, due_date: dayAt(14) },
      { transaction: t }
    );

    // Exams
    const exam1 = await Exam.create(
      { group_id: groups[0].id, subject_id: subjects[0].id, title: sample.examTitle, exam_type: 'midterm', exam_date: dayAt(-20), max_marks: 100, created_by: adminUser.id },
      { transaction: t }
    );
    const exam2 = await Exam.create(
      { group_id: groups[0].id, subject_id: subjects[1].id, title: sample.examTitle2, exam_type: 'unit_test', exam_date: dayAt(-12), max_marks: 50, created_by: teacher1.id },
      { transaction: t }
    );
    const exam3 = await Exam.create(
      { group_id: groups[1].id, subject_id: subjects[secondBatchSubject].id, title: sample.examTitle3, exam_type: 'quiz', exam_date: dayAt(-6), max_marks: 100, created_by: teacher2.id },
      { transaction: t }
    );

    const today = dayAt(0);
    const exam4 = await Exam.create({
      group_id: groups[2].id, subject_id: subjects[3].id, title: coaching ? 'Foundation Biology Test' : 'Practical assessment',
      exam_type: 'unit_test', exam_date: dayAt(-4), max_marks: 50, created_by: teacher4.id,
    }, { transaction: t });
    const classDays = [];
    for (let offset = 0; classDays.length < 24; offset--) {
      const date = dayAt(offset);
      if (new Date(date).getUTCDay() !== 0) classDays.push(date);
    }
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

      const cohort = Math.floor(i / 20);
      const grp = groups[cohort];
      await Enrollment.create({ student_id: stu.id, group_id: grp.id, status: 'active' }, { transaction: t });
      seededStudents.push({ stu, stuUser, grp });

      const teacher = [teacher1, teacher2, teacher4][cohort];
      await Attendance.bulkCreate(classDays.map((date, d) => {
        const score = (i * 13 + d * 17) % 29;
        return { student_id: stu.id, group_id: grp.id,
          subject_id: subjects[[d % 2, (d % 2) * secondBatchSubject, 3][cohort]].id,
          date, status: score < (i % 9 === 7 ? 10 : i % 5) ? 'absent' : score === 8 ? 'late' : 'present',
          marked_by: teacher.id };
      }), { transaction: t });

      const activeStruct = [feeStruct, feeStruct2, feeStruct3][cohort];
      const netAmt = Number(activeStruct.amount);
      const paid = i % 5 === 0 ? netAmt / 2 : i % 5 === 4 ? 0 : netAmt;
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
          due_date: dayAt(14),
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

      if ([4, 24, 44].includes(i)) {
        await UpiClaim.create({ fee_assignment_id: fa.id, student_id: stu.id, amount: netAmt,
          reference: String(612450000000 + idx), payee: payeeId,
          status: 'pending', submitted_at: new Date(now - idx * 60000), has_proof: false }, { transaction: t });
      }
      // Marks for exams
      if (cohort === 0) {
        await Mark.create(
          { exam_id: exam1.id, student_id: stu.id, marks_obtained: 56 + ((i * 11 + 16) % 43), appeared: true, entered_by: teacher1.id },
          { transaction: t }
        );
        await Mark.create(
          { exam_id: exam2.id, student_id: stu.id, marks_obtained: 27 + ((i * 7 + 9) % 23), appeared: true, entered_by: teacher1.id },
          { transaction: t }
        );
      } else if (cohort === 1) {
        await Mark.create(
          { exam_id: exam3.id, student_id: stu.id, marks_obtained: 53 + ((i * 17) % 45), appeared: true, entered_by: teacher2.id },
          { transaction: t }
        );
      } else {
        await Mark.create({ exam_id: exam4.id, student_id: stu.id, marks_obtained: 28 + (i * 7) % 22,
          appeared: true, entered_by: teacher4.id }, { transaction: t });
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
          title: coaching ? 'Mock Test Schedule Released' : 'Mid-Term Exam Schedule Released',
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
        deadline: dayAt(7),
        max_marks: 20,
        created_by: teacher1.id,
      },
      { transaction: t }
    );
    const asg2 = await Assignment.create(
      {
        group_id: groups[0].id,
        subject_id: subjects[1].id,
        title: coaching ? 'Chemistry Worksheet: Mole Concept' : 'Lab Worksheet & Observations',
        description: coaching ? 'Calculate the moles and masses of reactants in five balanced equations.' : 'Submit the SQL queries and query plans for the library database.',
        deadline: dayAt(3),
        max_marks: 25,
        created_by: teacher1.id,
      },
      { transaction: t }
    );
    await Assignment.create(
      {
        group_id: groups[1].id,
        subject_id: subjects[secondBatchSubject].id,
        title: coaching ? 'NEET Practice: Cell Biology' : 'Problem Set 2: Applied Drills',
        description: coaching ? 'Draw a labelled plant cell and explain how it differs from an animal cell.' : 'Compare waiting times for three CPU scheduling algorithms.',
        deadline: dayAt(5),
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
        title: coaching ? 'JEE Physics: Motion and Force' : 'Data Structures Fundamentals',
        time_limit_minutes: 15,
        created_by: teacher1.id,
      },
      { transaction: t }
    );
    await QuizQuestion.bulkCreate(
      coaching ? [
        { quiz_id: quiz.id, question_type: 'mcq', prompt: "A car travels 120 m in 6 s. What is its average speed?", options_json: JSON.stringify(["12 m/s","20 m/s","24 m/s","60 m/s"]), correct_option: "20 m/s", marks: 2 },
        { quiz_id: quiz.id, question_type: 'mcq', prompt: "Which unit measures force?", options_json: JSON.stringify(["Watt","Joule","Newton","Pascal"]), correct_option: "Newton", marks: 2 },
        { quiz_id: quiz.id, question_type: 'mcq', prompt: "What net force accelerates a 2 kg mass at 3 m/s squared?", options_json: JSON.stringify(["6 N","5 N","3 N","2 N"]), correct_option: "6 N", marks: 2 },
      ] : [
        { quiz_id: quiz.id, question_type: 'mcq', prompt: "Which structure follows FIFO?", options_json: JSON.stringify(["Stack","Queue","Heap","Tree"]), correct_option: "Queue", marks: 2 },
        { quiz_id: quiz.id, question_type: 'mcq', prompt: "What is the worst-case time complexity of binary search on a sorted array?", options_json: JSON.stringify(["O(n)","O(1)","O(log n)","O(n squared)"]), correct_option: "O(log n)", marks: 2 },
        { quiz_id: quiz.id, question_type: 'mcq', prompt: "Which traversal uses a queue?", options_json: JSON.stringify(["Breadth-first search","Preorder","Inorder","Postorder"]), correct_option: "Breadth-first search", marks: 2 },
      ],
      { transaction: t }
    );
    const quiz2 = await Quiz.create(
      {
        group_id: groups[1].id,
        subject_id: subjects[secondBatchSubject].id,
        title: coaching ? 'NEET Biology: Cell Structure' : 'Process Scheduling and Memory',
        time_limit_minutes: 20,
        created_by: teacher2.id,
      },
      { transaction: t }
    );
    await QuizQuestion.bulkCreate(
      coaching ? [
        { quiz_id: quiz2.id, question_type: 'mcq', prompt: "Which organelle carries out photosynthesis?", options_json: JSON.stringify(["Nucleus","Chloroplast","Ribosome","Vacuole"]), correct_option: "Chloroplast", marks: 2 },
        { quiz_id: quiz2.id, question_type: 'mcq', prompt: "What is the main structural component of a plant cell wall?", options_json: JSON.stringify(["Starch","Protein","Cellulose","Glycogen"]), correct_option: "Cellulose", marks: 2 },
      ] : [
        { quiz_id: quiz2.id, question_type: 'mcq', prompt: "Which algorithm assigns a fixed time quantum to each process?", options_json: JSON.stringify(["First come first served","Round robin","Shortest job first","Priority"]), correct_option: "Round robin", marks: 2 },
        { quiz_id: quiz2.id, question_type: 'mcq', prompt: "What is a page fault?", options_json: JSON.stringify(["A process exits","A file is locked","A requested page is absent from memory","A timer expires"]), correct_option: "A requested page is absent from memory", marks: 2 },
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
    const d1 = dayAt(-10);
    const d2 = dayAt(-6);
    const d3 = dayAt(3);
    const d4 = dayAt(6);

    // Notice Recipients (unread notifications)
    const firstNotice = await Notice.findOne({ order: [['id', 'ASC']], transaction: t });
    if (firstNotice) {
      for (const sEntry of seededStudents) {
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
          { assignment_id: asg2.id, student_id: seededStudents[0].stu.id, content_text: coaching ? 'Attached the balanced equations and mole calculations.' : 'Attached the query plans before and after indexing.', marks_obtained: 23, feedback: 'Great accuracy!', graded_by: teacher1.id, graded_at: new Date() },
          { assignment_id: asg2.id, student_id: seededStudents[2].stu.id, content_text: 'Lab worksheet uploaded.' },
        ],
        { transaction: t }
      );
    }

    await Submission.bulkCreate(seededStudents.slice(3, 16).map(({ stu }, i) => ({
      assignment_id: asg1.id, student_id: stu.id,
      content_text: coaching ? 'Completed the motion problems with diagrams and calculations.' : 'Practice sheet completed with algorithm traces and complexity analysis.',
      ...(i < 9 ? { marks_obtained: 12 + i, graded_by: teacher1.id, graded_at: new Date(),
        feedback: i < 5 ? coaching ? 'Check the units of acceleration.' : 'Review the worst-case analysis.' : 'Clear reasoning and examples.' } : {}),
    })), { transaction: t });

    // Quiz Attempts (student 2 & 3 attempted, student 1 left open to test)
    if (seededStudents.length >= 4) {
      await QuizAttempt.bulkCreate(
        [
          { quiz_id: quiz.id, student_id: seededStudents[1].stu.id, answers_json: JSON.stringify({}), score: 6, max_score: 6, submitted_at: new Date() },
          { quiz_id: quiz.id, student_id: seededStudents[2].stu.id, answers_json: JSON.stringify({}), score: 4, max_score: 6, submitted_at: new Date() },
          { quiz_id: quiz2.id, student_id: seededStudents[20].stu.id, answers_json: JSON.stringify({}), score: 4, max_score: 4, submitted_at: new Date() },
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
        { group_id: groups[0].id, subject_id: subjects[1].id, unit_order: 2, title: coaching ? 'Unit 2 Chemical Bonding' : 'Unit 2 Query Optimisation', description: coaching ? 'Ionic and covalent bonds' : 'Indexes and query plans', status: 'in_progress', updated_by: teacher1.id },
        { group_id: groups[1].id, subject_id: subjects[secondBatchSubject].id, unit_order: 1, title: coaching ? 'Unit 1 Cell Biology' : 'Unit 1 Analytical Foundations', description: coaching ? 'Cell structure and organelles' : 'Core theorems and proofs', status: 'completed', completed_date: d1, updated_by: teacher2.id },
        { group_id: groups[1].id, subject_id: subjects[secondBatchSubject].id, unit_order: 2, title: 'Unit 2 Speed & Accuracy Drills', description: 'Timed practice modules', status: 'pending', updated_by: teacher2.id },
      ],
      { transaction: t }
    );

    // Leave Requests
    if (seededStudents.length >= 4) {
      await LeaveRequest.bulkCreate(
        [
          { student_id: seededStudents[0].stu.id, group_id: seededStudents[0].grp.id, from_date: d3, to_date: d3, reason: 'Family function out of town', status: 'pending' },
          { student_id: seededStudents[1].stu.id, group_id: seededStudents[1].grp.id, from_date: d2, to_date: d2, reason: 'Medical appointment', status: 'approved', reviewed_by: teacher1.id, review_note: 'Approved', reviewed_at: new Date() },
          { student_id: seededStudents[2].stu.id, group_id: seededStudents[2].grp.id, from_date: d4, to_date: d4, reason: coaching ? 'Science Olympiad' : 'Intercollege competition', status: 'pending' },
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
        { title: `${subjects[1].name} Worksheet`, doc_type: 'reference', group_id: groups[0].id, subject_id: subjects[1].id, file_path: '/uploads/lab-manual.pdf', uploaded_by: teacher1.id },
        { title: `${subjects[secondBatchSubject].name} Practice Questions`, doc_type: 'notes', group_id: groups[1].id, subject_id: subjects[secondBatchSubject].id, file_path: '/uploads/pyq-set.pdf', uploaded_by: teacher2.id },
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

  console.log(`Seeded "${validType}" preset (${sample.name}): 2 admins, 4 teachers, 60 students.`);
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
