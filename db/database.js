const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const bcrypt = require('bcryptjs');

const dbCache = {};

function ensureUserExtraColumns(database) {
  const cols = database.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  if (!cols.includes('phone')) database.exec('ALTER TABLE users ADD COLUMN phone TEXT');
  if (!cols.includes('guardian_name')) database.exec('ALTER TABLE users ADD COLUMN guardian_name TEXT');
  if (!cols.includes('guardian_phone')) database.exec('ALTER TABLE users ADD COLUMN guardian_phone TEXT');
}

function createSchema(database) {
  database.exec(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin', 'teacher', 'student')),
      department_or_class TEXT,
      roll_or_emp_id TEXT,
      phone TEXT,
      guardian_name TEXT,
      guardian_phone TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      subject TEXT NOT NULL,
      date TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('present', 'absent')),
      marked_by INTEGER REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS fees (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      total_amount REAL NOT NULL,
      paid_amount REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL CHECK(status IN ('paid', 'partial', 'pending')),
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS exams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      subject TEXT NOT NULL,
      exam_date TEXT NOT NULL,
      max_marks INTEGER NOT NULL DEFAULT 100,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS exam_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      exam_id INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      appeared INTEGER NOT NULL DEFAULT 0,
      marks_obtained REAL,
      remarks TEXT,
      UNIQUE(exam_id, student_id)
    );

    CREATE TABLE IF NOT EXISTS timetable (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      class_section TEXT NOT NULL,
      day_of_week TEXT NOT NULL,
      period_time TEXT NOT NULL,
      subject TEXT NOT NULL,
      teacher_id INTEGER REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS homework (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      class_section TEXT NOT NULL,
      subject TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      due_date TEXT NOT NULL,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      audience TEXT NOT NULL DEFAULT 'all' CHECK(audience IN ('all', 'students', 'teachers')),
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS school_settings (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      school_name TEXT NOT NULL,
      short_code TEXT NOT NULL,
      academic_session TEXT,
      tagline TEXT,
      phone TEXT,
      email TEXT,
      address TEXT
    );
  `);

  ensureUserExtraColumns(database);
}

function seedSchoolSettingsIfEmpty(database, mode) {
  const existing = database.prepare('SELECT id FROM school_settings WHERE id = 1').get();
  if (existing) return;

  if (mode === 'demo') {
    database.prepare(`
      INSERT INTO school_settings (id, school_name, short_code, academic_session, tagline, phone, email, address)
      VALUES (1, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'Greenwood High School',
      'GH',
      'Academic Session 2026–27',
      'Classes 1 to 12',
      '011-4500-2200',
      'info@academy.edu',
      'Sector 14, Knowledge Park'
    );
  } else {
    database.prepare(`
      INSERT INTO school_settings (id, school_name, short_code, academic_session, tagline, phone, email, address)
      VALUES (1, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'My School',
      'MS',
      'Academic Session 2026–27',
      'Classes 1 to 12',
      '',
      '',
      ''
    );
  }
}

function seedRealAdminIfEmpty(database) {
  const { count } = database.prepare('SELECT COUNT(*) AS count FROM users').get();
  if (count > 0) return;

  const adminEmail = process.env.ADMIN_EMAIL || 'admin@school.edu';
  const adminPassword = process.env.ADMIN_PASSWORD || 'admin123';
  const adminHash = bcrypt.hashSync(adminPassword, 10);

  database.prepare(`
    INSERT INTO users (name, email, password_hash, role, department_or_class, roll_or_emp_id, phone)
    VALUES (?, ?, ?, 'admin', ?, ?, ?)
  `).run('School Administrator', adminEmail, adminHash, 'School Administration', 'ADM-001', '');
}

function seedDemoIfEmpty(database) {
  const { count } = database.prepare('SELECT COUNT(*) AS count FROM users').get();
  if (count > 0) return;

  const insertUser = database.prepare(`
    INSERT INTO users (name, email, password_hash, role, department_or_class, roll_or_emp_id, phone, guardian_name, guardian_phone)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const adminHash = bcrypt.hashSync('admin123', 10);
  const teacherHash = bcrypt.hashSync('teacher123', 10);
  const studentHash = bcrypt.hashSync('student123', 10);

  const adminId = insertUser.run('Mrs. Meera Nair', 'admin@academy.edu', adminHash, 'admin', 'School Administration', 'SCH-ADM-01', '98100-11001', null, null).lastInsertRowid;
  const teacher1Id = insertUser.run('Mr. Aarav Mehta', 'teacher@academy.edu', teacherHash, 'teacher', 'Science & Computer', 'TCH-101', '98100-22001', null, null).lastInsertRowid;
  const teacher2Id = insertUser.run('Ms. Anita Sharma', 'anita.sharma@academy.edu', teacherHash, 'teacher', 'Mathematics', 'TCH-102', '98100-22002', null, null).lastInsertRowid;

  const student1Id = insertUser.run('Aashutosh Kumar', 'student@academy.edu', studentHash, 'student', 'Class 10 - Section A', 'ROLL-10A-01', '98100-33001', 'Mr. Rajesh Kumar', '98100-44001').lastInsertRowid;
  const student2Id = insertUser.run('Priya Patel', 'priya.patel@academy.edu', studentHash, 'student', 'Class 10 - Section A', 'ROLL-10A-02', '98100-33002', 'Mrs. Kavita Patel', '98100-44002').lastInsertRowid;
  const student3Id = insertUser.run('Rohan Verma', 'rohan.verma@academy.edu', studentHash, 'student', 'Class 10 - Section A', 'ROLL-10A-03', '98100-33003', 'Mr. Suresh Verma', '98100-44003').lastInsertRowid;

  const insertAttendance = database.prepare(`
    INSERT INTO attendance (student_id, subject, date, status, marked_by)
    VALUES (?, ?, ?, ?, ?)
  `);

  const attendanceSeeds = [
    [student1Id, 'Science', '2026-12-01', 'present', teacher1Id],
    [student1Id, 'Science', '2026-12-02', 'present', teacher1Id],
    [student1Id, 'Science', '2026-12-03', 'absent', teacher1Id],
    [student1Id, 'Mathematics', '2026-12-01', 'present', teacher2Id],
    [student1Id, 'Mathematics', '2026-12-04', 'present', teacher2Id],
    [student2Id, 'Science', '2026-12-01', 'present', teacher1Id],
    [student2Id, 'Science', '2026-12-02', 'absent', teacher1Id],
    [student2Id, 'Mathematics', '2026-12-01', 'present', teacher2Id],
    [student3Id, 'Science', '2026-12-01', 'absent', teacher1Id],
    [student3Id, 'Science', '2026-12-02', 'present', teacher1Id],
    [student3Id, 'Mathematics', '2026-12-01', 'present', teacher2Id],
  ];

  for (const row of attendanceSeeds) {
    insertAttendance.run(...row);
  }

  const insertFee = database.prepare(`
    INSERT INTO fees (student_id, title, total_amount, paid_amount, status)
    VALUES (?, ?, ?, ?, ?)
  `);

  insertFee.run(student1Id, 'School Tuition Fee - Term 1', 18000, 18000, 'paid');
  insertFee.run(student1Id, 'Books, Uniform & Lab Fee', 4500, 2500, 'partial');
  insertFee.run(student2Id, 'School Tuition Fee - Term 1', 18000, 12000, 'partial');
  insertFee.run(student2Id, 'Books, Uniform & Lab Fee', 4500, 0, 'pending');
  insertFee.run(student3Id, 'School Tuition Fee - Term 1', 18000, 0, 'pending');

  const insertExam = database.prepare(`
    INSERT INTO exams (title, subject, exam_date, max_marks, created_by)
    VALUES (?, ?, ?, ?, ?)
  `);

  const exam1Id = insertExam.run('Half-Yearly Examination', 'Science', '2026-11-20', 100, teacher1Id).lastInsertRowid;
  const exam2Id = insertExam.run('Unit Test II', 'Mathematics', '2026-11-28', 50, teacher2Id).lastInsertRowid;
  insertExam.run('Science Practical Assessment', 'Science', '2026-12-18', 100, teacher1Id);
  insertExam.run('Annual Pre-Board Exam', 'Mathematics', '2026-12-22', 100, teacher2Id);

  const insertExamRecord = database.prepare(`
    INSERT INTO exam_records (exam_id, student_id, appeared, marks_obtained, remarks)
    VALUES (?, ?, ?, ?, ?)
  `);

  insertExamRecord.run(exam1Id, student1Id, 1, 88, 'Excellent');
  insertExamRecord.run(exam1Id, student2Id, 1, 79, 'Good');
  insertExamRecord.run(exam1Id, student3Id, 0, null, 'Absent');

  insertExamRecord.run(exam2Id, student1Id, 1, 44, 'Very Good');
  insertExamRecord.run(exam2Id, student2Id, 1, 41, 'Good');
  insertExamRecord.run(exam2Id, student3Id, 1, 32, 'Pass');

  void adminId;
}

function seedDemoModulesIfEmpty(database) {
  const admin = database.prepare(`SELECT id FROM users WHERE role = 'admin' LIMIT 1`).get();
  const teacher1 = database.prepare(`SELECT id FROM users WHERE email = 'teacher@academy.edu'`).get() || database.prepare(`SELECT id FROM users WHERE role = 'teacher' LIMIT 1`).get();
  const teacher2 = database.prepare(`SELECT id FROM users WHERE email = 'anita.sharma@academy.edu'`).get() || teacher1;

  const ttCount = database.prepare('SELECT COUNT(*) AS count FROM timetable').get().count;
  if (ttCount === 0) {
    const insTT = database.prepare(`
      INSERT INTO timetable (class_section, day_of_week, period_time, subject, teacher_id)
      VALUES (?, ?, ?, ?, ?)
    `);
    const slots = [
      ['Class 10 - Section A', 'Monday', '08:30 AM - 09:20 AM', 'Mathematics', teacher2?.id || null],
      ['Class 10 - Section A', 'Monday', '09:25 AM - 10:15 AM', 'Science', teacher1?.id || null],
      ['Class 10 - Section A', 'Tuesday', '08:30 AM - 09:20 AM', 'Science Lab', teacher1?.id || null],
      ['Class 10 - Section A', 'Wednesday', '08:30 AM - 09:20 AM', 'Mathematics', teacher2?.id || null],
      ['Class 10 - Section A', 'Thursday', '09:25 AM - 10:15 AM', 'Science', teacher1?.id || null],
      ['Class 10 - Section A', 'Friday', '10:30 AM - 11:20 AM', 'Mathematics Practice', teacher2?.id || null],
    ];
    for (const s of slots) insTT.run(...s);
  }

  const hwCount = database.prepare('SELECT COUNT(*) AS count FROM homework').get().count;
  if (hwCount === 0) {
    const insHW = database.prepare(`
      INSERT INTO homework (class_section, subject, title, description, due_date, created_by)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    insHW.run('Class 10 - Section A', 'Science', 'Chapter 6: Life Processes Worksheet', 'Complete questions 1–10 in your Science notebook and draw the labeled diagram.', '2026-12-12', teacher1?.id || null);
    insHW.run('Class 10 - Section A', 'Mathematics', 'Quadratic Equations Exercise 4.2', 'Solve all word problems from Exercise 4.2 and show full steps.', '2026-12-14', teacher2?.id || null);
  }

  const annCount = database.prepare('SELECT COUNT(*) AS count FROM announcements').get().count;
  if (annCount === 0) {
    const insAnn = database.prepare(`
      INSERT INTO announcements (title, message, audience, created_by)
      VALUES (?, ?, ?, ?)
    `);
    insAnn.run('Winter Uniform & Assembly Timing', 'All students must wear full winter uniform starting Monday. Morning assembly begins at 8:15 AM sharp.', 'all', admin?.id || null);
    insAnn.run('Science Practical Submission', 'Class 10 Science practical files must be submitted to Mr. Aarav Mehta before December 16.', 'students', teacher1?.id || null);
    insAnn.run('Staff Academic Review Meeting', 'All subject teachers are requested to attend the term-end review in the Staff Room at 2:30 PM.', 'teachers', admin?.id || null);
  }
}

/**
 * Get the isolated SQLite instance for 'real' (academic.db) or 'demo' (demo.db).
 */
function getDb(mode = 'real') {
  const normalizedMode = mode === 'demo' ? 'demo' : 'real';
  if (dbCache[normalizedMode]) return dbCache[normalizedMode];

  const fileName = normalizedMode === 'demo' ? 'demo.db' : 'academic.db';
  const database = new DatabaseSync(path.join(__dirname, fileName));
  createSchema(database);
  seedSchoolSettingsIfEmpty(database, normalizedMode);

  if (normalizedMode === 'demo') {
    seedDemoIfEmpty(database);
    seedDemoModulesIfEmpty(database);
  } else {
    seedRealAdminIfEmpty(database);
  }

  dbCache[normalizedMode] = database;
  return database;
}

/**
 * Initialize both databases on startup so Real and Demo modes are always ready.
 */
function initializeDatabase() {
  getDb('real');
  getDb('demo');
}

module.exports = { getDb, initializeDatabase };
