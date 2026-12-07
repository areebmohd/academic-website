const express = require('express');
const { requireRole } = require('../middleware/auth');
const { buildStudentReportCard } = require('../utils/reportCard');

const router = express.Router();
router.use(requireRole('teacher'));

/**
 * GET /api/teacher/dashboard
 */
router.get('/dashboard', (req, res) => {
  const teacherId = req.session.user.id;

  const studentCount = req.db.prepare(`SELECT COUNT(*) AS count FROM users WHERE role = 'student'`).get().count;
  const markedCount = req.db.prepare(`SELECT COUNT(*) AS count FROM attendance WHERE marked_by = ?`).get(teacherId).count;
  const totalExams = req.db.prepare(`SELECT COUNT(*) AS count FROM exams`).get().count;

  const today = new Date().toISOString().slice(0, 10);
  const upcomingExams = req.db.prepare(`SELECT COUNT(*) AS count FROM exams WHERE exam_date >= ?`).get(today).count;

  const announcements = req.db.prepare(`
    SELECT a.id, a.title, a.message, a.audience, a.created_at, u.name AS author_name
    FROM announcements a
    LEFT JOIN users u ON u.id = a.created_by
    WHERE a.audience IN ('all', 'teachers')
    ORDER BY a.id DESC
    LIMIT 3
  `).all();

  return res.json({
    profile: req.session.user,
    stats: {
      studentCount,
      markedCount,
      totalExams,
      upcomingExams,
    },
    announcements,
  });
});

/**
 * GET /api/teacher/students
 * Rich student info including guardian & contact details.
 */
router.get('/students', (req, res) => {
  const students = req.db.prepare(`
    SELECT id, name, email, department_or_class, roll_or_emp_id, phone, guardian_name, guardian_phone
    FROM users
    WHERE role = 'student'
    ORDER BY name ASC
  `).all();

  return res.json({ students });
});

/**
 * GET /api/teacher/directory
 * Student and Teacher directory info.
 */
router.get('/directory', (req, res) => {
  const students = req.db.prepare(`
    SELECT id, name, email, department_or_class, roll_or_emp_id, phone, guardian_name, guardian_phone
    FROM users WHERE role = 'student' ORDER BY name ASC
  `).all();

  const teachers = req.db.prepare(`
    SELECT id, name, email, department_or_class, roll_or_emp_id, phone
    FROM users WHERE role = 'teacher' ORDER BY name ASC
  `).all();

  return res.json({ students, teachers });
});

/**
 * GET /api/teacher/attendance
 */
router.get('/attendance', (req, res) => {
  const records = req.db.prepare(`
    SELECT
      a.id,
      a.student_id,
      s.name AS student_name,
      s.roll_or_emp_id,
      s.department_or_class,
      a.subject,
      a.date,
      a.status,
      t.name AS marked_by_name
    FROM attendance a
    JOIN users s ON s.id = a.student_id
    LEFT JOIN users t ON t.id = a.marked_by
    ORDER BY a.date DESC, a.id DESC
    LIMIT 200
  `).all();

  return res.json({ records });
});

/**
 * POST /api/teacher/attendance
 * Mark attendance for a single student.
 */
router.post('/attendance', (req, res) => {
  const { student_id, subject, date, status } = req.body || {};

  if (!student_id || !subject || !date || !['present', 'absent'].includes(status)) {
    return res.status(400).json({ error: 'Valid student_id, subject, date, and status (present/absent) are required' });
  }

  const student = req.db.prepare(`SELECT id FROM users WHERE id = ? AND role = 'student'`).get(Number(student_id));
  if (!student) {
    return res.status(404).json({ error: 'Student not found' });
  }

  const result = req.db.prepare(`
    INSERT INTO attendance (student_id, subject, date, status, marked_by)
    VALUES (?, ?, ?, ?, ?)
  `).run(student.id, String(subject).trim(), String(date).trim(), status, req.session.user.id);

  return res.status(201).json({ id: result.lastInsertRowid, message: 'Attendance marked' });
});

/**
 * POST /api/teacher/attendance/bulk
 * Mark attendance for multiple students at once (all present/absent except exceptions).
 */
router.post('/attendance/bulk', (req, res) => {
  const { subject, date, entries } = req.body || {};

  if (!subject || !date || !Array.isArray(entries) || entries.length === 0) {
    return res.status(400).json({ error: 'Subject, date, and at least one student entry are required' });
  }

  const insertStmt = req.db.prepare(`
    INSERT INTO attendance (student_id, subject, date, status, marked_by)
    VALUES (?, ?, ?, ?, ?)
  `);

  const cleanSubject = String(subject).trim();
  const cleanDate = String(date).trim();
  let savedCount = 0;

  req.db.exec('BEGIN');
  try {
    for (const entry of entries) {
      if (!entry || !entry.student_id || !['present', 'absent'].includes(entry.status)) continue;
      insertStmt.run(Number(entry.student_id), cleanSubject, cleanDate, entry.status, req.session.user.id);
      savedCount += 1;
    }
    req.db.exec('COMMIT');
  } catch (err) {
    req.db.exec('ROLLBACK');
    return res.status(500).json({ error: 'Failed to save bulk attendance' });
  }

  return res.status(201).json({ savedCount, message: `Attendance saved for ${savedCount} students` });
});

/**
 * GET /api/teacher/exams
 */
router.get('/exams', (req, res) => {
  const exams = req.db.prepare(`
    SELECT
      e.id,
      e.title,
      e.subject,
      e.exam_date,
      e.max_marks,
      u.name AS created_by_name,
      COALESCE(SUM(CASE WHEN er.appeared = 1 THEN 1 ELSE 0 END), 0) AS appeared_count
    FROM exams e
    LEFT JOIN users u ON u.id = e.created_by
    LEFT JOIN exam_records er ON er.exam_id = e.id
    GROUP BY e.id
    ORDER BY e.exam_date DESC, e.id DESC
  `).all();

  return res.json({ exams });
});

/**
 * POST /api/teacher/exams
 */
router.post('/exams', (req, res) => {
  const { title, subject, exam_date, max_marks } = req.body || {};

  if (!title || !subject || !exam_date) {
    return res.status(400).json({ error: 'Title, subject, and exam_date are required' });
  }

  const marks = Number(max_marks) > 0 ? Number(max_marks) : 100;
  const result = req.db.prepare(`
    INSERT INTO exams (title, subject, exam_date, max_marks, created_by)
    VALUES (?, ?, ?, ?, ?)
  `).run(String(title).trim(), String(subject).trim(), String(exam_date).trim(), marks, req.session.user.id);

  return res.status(201).json({ id: result.lastInsertRowid, message: 'Exam scheduled' });
});

/**
 * GET /api/teacher/exams/:examId/records
 */
router.get('/exams/:examId/records', (req, res) => {
  const examId = Number(req.params.examId);
  const exam = req.db.prepare('SELECT id, title, subject, exam_date, max_marks FROM exams WHERE id = ?').get(examId);
  if (!exam) {
    return res.status(404).json({ error: 'Exam not found' });
  }

  const records = req.db.prepare(`
    SELECT
      u.id AS student_id,
      u.name AS student_name,
      u.roll_or_emp_id,
      COALESCE(er.appeared, 0) AS appeared,
      er.marks_obtained,
      er.remarks
    FROM users u
    LEFT JOIN exam_records er ON er.student_id = u.id AND er.exam_id = ?
    WHERE u.role = 'student'
    ORDER BY u.name ASC
  `).all(examId);

  return res.json({ exam, records });
});

/**
 * POST /api/teacher/exams/:examId/records
 */
router.post('/exams/:examId/records', (req, res) => {
  const examId = Number(req.params.examId);
  const { student_id, appeared, marks_obtained, remarks } = req.body || {};

  const exam = req.db.prepare('SELECT id, max_marks FROM exams WHERE id = ?').get(examId);
  if (!exam) {
    return res.status(404).json({ error: 'Exam not found' });
  }

  const student = req.db.prepare(`SELECT id FROM users WHERE id = ? AND role = 'student'`).get(Number(student_id));
  if (!student) {
    return res.status(404).json({ error: 'Student not found' });
  }

  const appearedInt = appeared ? 1 : 0;
  let marksVal = null;
  if (appearedInt && marks_obtained !== '' && marks_obtained !== null && marks_obtained !== undefined) {
    marksVal = Number(marks_obtained);
    if (Number.isNaN(marksVal) || marksVal < 0 || marksVal > exam.max_marks) {
      return res.status(400).json({ error: `Marks must be between 0 and ${exam.max_marks}` });
    }
  }

  req.db.prepare(`
    INSERT INTO exam_records (exam_id, student_id, appeared, marks_obtained, remarks)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(exam_id, student_id) DO UPDATE SET
      appeared = excluded.appeared,
      marks_obtained = excluded.marks_obtained,
      remarks = excluded.remarks
  `).run(examId, student.id, appearedInt, marksVal, remarks ? String(remarks).trim() : null);

  return res.json({ message: 'Exam record saved' });
});

/**
 * GET /api/teacher/report-card/:studentId
 */
router.get('/report-card/:studentId', (req, res) => {
  const report = buildStudentReportCard(req.db, Number(req.params.studentId));
  if (!report) {
    return res.status(404).json({ error: 'Student not found' });
  }
  return res.json({ report });
});

/**
 * GET/POST /api/teacher/timetable
 */
router.get('/timetable', (req, res) => {
  const slots = req.db.prepare(`
    SELECT t.id, t.class_section, t.day_of_week, t.period_time, t.subject, t.teacher_id, u.name AS teacher_name
    FROM timetable t
    LEFT JOIN users u ON u.id = t.teacher_id
    ORDER BY
      t.class_section ASC,
      CASE t.day_of_week
        WHEN 'Monday' THEN 1
        WHEN 'Tuesday' THEN 2
        WHEN 'Wednesday' THEN 3
        WHEN 'Thursday' THEN 4
        WHEN 'Friday' THEN 5
        WHEN 'Saturday' THEN 6
        ELSE 7
      END,
      t.period_time ASC
  `).all();

  return res.json({ slots });
});

router.post('/timetable', (req, res) => {
  const { class_section, day_of_week, period_time, subject } = req.body || {};
  if (!class_section || !day_of_week || !period_time || !subject) {
    return res.status(400).json({ error: 'Class, day, period time, and subject are required' });
  }

  const result = req.db.prepare(`
    INSERT INTO timetable (class_section, day_of_week, period_time, subject, teacher_id)
    VALUES (?, ?, ?, ?, ?)
  `).run(String(class_section).trim(), String(day_of_week).trim(), String(period_time).trim(), String(subject).trim(), req.session.user.id);

  return res.status(201).json({ id: result.lastInsertRowid, message: 'Timetable slot added' });
});

/**
 * GET/POST/DELETE /api/teacher/homework
 */
router.get('/homework', (req, res) => {
  const items = req.db.prepare(`
    SELECT h.id, h.class_section, h.subject, h.title, h.description, h.due_date, u.name AS teacher_name
    FROM homework h
    LEFT JOIN users u ON u.id = h.created_by
    ORDER BY h.due_date ASC, h.id DESC
  `).all();

  return res.json({ items });
});

router.post('/homework', (req, res) => {
  const { class_section, subject, title, description, due_date } = req.body || {};
  if (!class_section || !subject || !title || !due_date) {
    return res.status(400).json({ error: 'Class, subject, title, and due_date are required' });
  }

  const result = req.db.prepare(`
    INSERT INTO homework (class_section, subject, title, description, due_date, created_by)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    String(class_section).trim(),
    String(subject).trim(),
    String(title).trim(),
    description ? String(description).trim() : '',
    String(due_date).trim(),
    req.session.user.id
  );

  return res.status(201).json({ id: result.lastInsertRowid, message: 'Homework posted' });
});

router.delete('/homework/:id', (req, res) => {
  const result = req.db.prepare('DELETE FROM homework WHERE id = ?').run(Number(req.params.id));
  if (result.changes === 0) return res.status(404).json({ error: 'Homework not found' });
  return res.json({ message: 'Homework deleted' });
});

/**
 * GET/POST /api/teacher/announcements
 */
router.get('/announcements', (req, res) => {
  const items = req.db.prepare(`
    SELECT a.id, a.title, a.message, a.audience, a.created_at, u.name AS author_name
    FROM announcements a
    LEFT JOIN users u ON u.id = a.created_by
    ORDER BY a.id DESC
  `).all();

  return res.json({ items });
});

router.post('/announcements', (req, res) => {
  const { title, message, audience } = req.body || {};
  const validAudience = ['all', 'students', 'teachers'].includes(audience) ? audience : 'students';
  if (!title || !message) {
    return res.status(400).json({ error: 'Title and message are required' });
  }

  const result = req.db.prepare(`
    INSERT INTO announcements (title, message, audience, created_by)
    VALUES (?, ?, ?, ?)
  `).run(String(title).trim(), String(message).trim(), validAudience, req.session.user.id);

  return res.status(201).json({ id: result.lastInsertRowid, message: 'Announcement published' });
});

module.exports = router;
