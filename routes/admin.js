const express = require('express');
const bcrypt = require('bcryptjs');
const { requireRole } = require('../middleware/auth');
const { buildStudentReportCard } = require('../utils/reportCard');

const router = express.Router();
router.use(requireRole('admin'));

function computeFeeStatus(totalAmount, paidAmount) {
  if (paidAmount >= totalAmount && totalAmount > 0) return 'paid';
  if (paidAmount > 0) return 'partial';
  return 'pending';
}

/**
 * GET /api/admin/overview
 */
router.get('/overview', (req, res) => {
  const roleCounts = req.db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN role = 'student' THEN 1 ELSE 0 END), 0) AS students,
      COALESCE(SUM(CASE WHEN role = 'teacher' THEN 1 ELSE 0 END), 0) AS teachers,
      COALESCE(SUM(CASE WHEN role = 'admin' THEN 1 ELSE 0 END), 0) AS admins
    FROM users
  `).get();

  const attendance = req.db.prepare(`
    SELECT
      COUNT(*) AS total,
      COALESCE(SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END), 0) AS present
    FROM attendance
  `).get();

  const fees = req.db.prepare(`
    SELECT
      COALESCE(SUM(total_amount), 0) AS totalAmount,
      COALESCE(SUM(paid_amount), 0) AS paidAmount
    FROM fees
  `).get();

  const today = new Date().toISOString().slice(0, 10);
  const totalExams = req.db.prepare('SELECT COUNT(*) AS count FROM exams').get().count;
  const upcomingExams = req.db.prepare('SELECT COUNT(*) AS count FROM exams WHERE exam_date >= ?').get(today).count;

  const announcements = req.db.prepare(`
    SELECT a.id, a.title, a.message, a.audience, a.created_at, u.name AS author_name
    FROM announcements a
    LEFT JOIN users u ON u.id = a.created_by
    ORDER BY a.id DESC
    LIMIT 3
  `).all();

  const attendancePct = attendance.total > 0
    ? Math.round((attendance.present / attendance.total) * 100)
    : 0;

  return res.json({
    profile: req.session.user,
    users: roleCounts,
    attendance: {
      total: attendance.total,
      present: attendance.present,
      percentage: attendancePct,
    },
    fees: {
      totalAmount: fees.totalAmount,
      paidAmount: fees.paidAmount,
      pendingAmount: Math.max(0, fees.totalAmount - fees.paidAmount),
    },
    exams: {
      total: totalExams,
      upcoming: upcomingExams,
    },
    announcements,
  });
});

/**
 * GET /api/admin/users
 */
router.get('/users', (req, res) => {
  const { role } = req.query;
  const validRoles = ['admin', 'teacher', 'student'];

  const users = role && validRoles.includes(role)
    ? req.db.prepare(`
        SELECT id, name, email, role, department_or_class, roll_or_emp_id, phone, guardian_name, guardian_phone, created_at
        FROM users WHERE role = ? ORDER BY id DESC
      `).all(role)
    : req.db.prepare(`
        SELECT id, name, email, role, department_or_class, roll_or_emp_id, phone, guardian_name, guardian_phone, created_at
        FROM users ORDER BY role ASC, id DESC
      `).all();

  return res.json({ users });
});

/**
 * POST /api/admin/users
 */
router.post('/users', (req, res) => {
  const { name, email, password, role, department_or_class, roll_or_emp_id, phone, guardian_name, guardian_phone } = req.body || {};

  if (!name || !email || !password || !['admin', 'teacher', 'student'].includes(role)) {
    return res.status(400).json({ error: 'Name, email, password, and valid role are required' });
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const existing = req.db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(normalizedEmail);
  if (existing) {
    return res.status(409).json({ error: 'A user with this email already exists' });
  }

  const hash = bcrypt.hashSync(String(password), 10);
  const result = req.db.prepare(`
    INSERT INTO users (name, email, password_hash, role, department_or_class, roll_or_emp_id, phone, guardian_name, guardian_phone)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    String(name).trim(),
    normalizedEmail,
    hash,
    role,
    department_or_class ? String(department_or_class).trim() : null,
    roll_or_emp_id ? String(roll_or_emp_id).trim() : null,
    phone ? String(phone).trim() : null,
    guardian_name ? String(guardian_name).trim() : null,
    guardian_phone ? String(guardian_phone).trim() : null
  );

  return res.status(201).json({ id: result.lastInsertRowid, message: 'User created' });
});

/**
 * PUT /api/admin/users/:id
 * Update student or teacher details.
 */
router.put('/users/:id', (req, res) => {
  const targetId = Number(req.params.id);
  const existing = req.db.prepare('SELECT id FROM users WHERE id = ?').get(targetId);
  if (!existing) {
    return res.status(404).json({ error: 'User not found' });
  }

  const { name, department_or_class, roll_or_emp_id, phone, guardian_name, guardian_phone } = req.body || {};
  if (!name) {
    return res.status(400).json({ error: 'Name is required' });
  }

  req.db.prepare(`
    UPDATE users
    SET name = ?, department_or_class = ?, roll_or_emp_id = ?, phone = ?, guardian_name = ?, guardian_phone = ?
    WHERE id = ?
  `).run(
    String(name).trim(),
    department_or_class ? String(department_or_class).trim() : null,
    roll_or_emp_id ? String(roll_or_emp_id).trim() : null,
    phone ? String(phone).trim() : null,
    guardian_name ? String(guardian_name).trim() : null,
    guardian_phone ? String(guardian_phone).trim() : null,
    targetId
  );

  return res.json({ message: 'User updated' });
});

/**
 * DELETE /api/admin/users/:id
 */
router.delete('/users/:id', (req, res) => {
  const targetId = Number(req.params.id);
  if (targetId === req.session.user.id) {
    return res.status(400).json({ error: 'You cannot delete your own active admin account' });
  }

  const result = req.db.prepare('DELETE FROM users WHERE id = ?').run(targetId);
  if (result.changes === 0) {
    return res.status(404).json({ error: 'User not found' });
  }

  return res.json({ message: 'User deleted' });
});

/**
 * GET/POST /api/admin/attendance & /bulk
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

router.post('/attendance', (req, res) => {
  const { student_id, subject, date, status } = req.body || {};
  if (!student_id || !subject || !date || !['present', 'absent'].includes(status)) {
    return res.status(400).json({ error: 'Valid student_id, subject, date, and status are required' });
  }

  const student = req.db.prepare(`SELECT id FROM users WHERE id = ? AND role = 'student'`).get(Number(student_id));
  if (!student) {
    return res.status(404).json({ error: 'Student not found' });
  }

  const result = req.db.prepare(`
    INSERT INTO attendance (student_id, subject, date, status, marked_by)
    VALUES (?, ?, ?, ?, ?)
  `).run(student.id, String(subject).trim(), String(date).trim(), status, req.session.user.id);

  return res.status(201).json({ id: result.lastInsertRowid, message: 'Attendance recorded' });
});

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
  } catch {
    req.db.exec('ROLLBACK');
    return res.status(500).json({ error: 'Failed to save bulk attendance' });
  }

  return res.status(201).json({ savedCount, message: `Attendance saved for ${savedCount} students` });
});

/**
 * GET/POST/PATCH /api/admin/fees
 */
router.get('/fees', (req, res) => {
  const records = req.db.prepare(`
    SELECT
      f.id,
      f.student_id,
      u.name AS student_name,
      u.roll_or_emp_id,
      f.title,
      f.total_amount,
      f.paid_amount,
      f.status,
      f.updated_at
    FROM fees f
    JOIN users u ON u.id = f.student_id
    ORDER BY f.updated_at DESC, f.id DESC
  `).all();

  return res.json({ records });
});

router.post('/fees', (req, res) => {
  const { student_id, title, total_amount, paid_amount } = req.body || {};
  const total = Number(total_amount);
  const paid = Number(paid_amount || 0);

  if (!student_id || !title || Number.isNaN(total) || total <= 0 || Number.isNaN(paid) || paid < 0) {
    return res.status(400).json({ error: 'Valid student_id, title, total_amount, and paid_amount are required' });
  }

  const student = req.db.prepare(`SELECT id FROM users WHERE id = ? AND role = 'student'`).get(Number(student_id));
  if (!student) {
    return res.status(404).json({ error: 'Student not found' });
  }

  const clampedPaid = Math.min(paid, total);
  const status = computeFeeStatus(total, clampedPaid);

  const result = req.db.prepare(`
    INSERT INTO fees (student_id, title, total_amount, paid_amount, status)
    VALUES (?, ?, ?, ?, ?)
  `).run(student.id, String(title).trim(), total, clampedPaid, status);

  return res.status(201).json({ id: result.lastInsertRowid, status, message: 'Fee record created' });
});

router.patch('/fees/:id', (req, res) => {
  const feeId = Number(req.params.id);
  const { paid_amount } = req.body || {};
  const paid = Number(paid_amount);

  const existing = req.db.prepare('SELECT id, total_amount FROM fees WHERE id = ?').get(feeId);
  if (!existing) {
    return res.status(404).json({ error: 'Fee record not found' });
  }

  if (Number.isNaN(paid) || paid < 0) {
    return res.status(400).json({ error: 'Valid paid_amount is required' });
  }

  const clampedPaid = Math.min(paid, existing.total_amount);
  const status = computeFeeStatus(existing.total_amount, clampedPaid);

  req.db.prepare(`
    UPDATE fees
    SET paid_amount = ?, status = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(clampedPaid, status, feeId);

  return res.json({ status, paid_amount: clampedPaid, message: 'Fee payment updated' });
});

/**
 * GET/POST /api/admin/exams & report-card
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

router.get('/report-card/:studentId', (req, res) => {
  const report = buildStudentReportCard(req.db, Number(req.params.studentId));
  if (!report) {
    return res.status(404).json({ error: 'Student not found' });
  }
  return res.json({ report });
});

/**
 * GET/POST/DELETE /api/admin/timetable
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
  const { class_section, day_of_week, period_time, subject, teacher_id } = req.body || {};
  if (!class_section || !day_of_week || !period_time || !subject) {
    return res.status(400).json({ error: 'Class, day, period time, and subject are required' });
  }

  const result = req.db.prepare(`
    INSERT INTO timetable (class_section, day_of_week, period_time, subject, teacher_id)
    VALUES (?, ?, ?, ?, ?)
  `).run(
    String(class_section).trim(),
    String(day_of_week).trim(),
    String(period_time).trim(),
    String(subject).trim(),
    teacher_id ? Number(teacher_id) : null
  );

  return res.status(201).json({ id: result.lastInsertRowid, message: 'Timetable slot added' });
});

router.delete('/timetable/:id', (req, res) => {
  const result = req.db.prepare('DELETE FROM timetable WHERE id = ?').run(Number(req.params.id));
  if (result.changes === 0) return res.status(404).json({ error: 'Slot not found' });
  return res.json({ message: 'Timetable slot removed' });
});

/**
 * GET/POST/DELETE /api/admin/homework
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
 * GET/POST/DELETE /api/admin/announcements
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
  const validAudience = ['all', 'students', 'teachers'].includes(audience) ? audience : 'all';
  if (!title || !message) {
    return res.status(400).json({ error: 'Title and message are required' });
  }

  const result = req.db.prepare(`
    INSERT INTO announcements (title, message, audience, created_by)
    VALUES (?, ?, ?, ?)
  `).run(String(title).trim(), String(message).trim(), validAudience, req.session.user.id);

  return res.status(201).json({ id: result.lastInsertRowid, message: 'Announcement published' });
});

router.delete('/announcements/:id', (req, res) => {
  const result = req.db.prepare('DELETE FROM announcements WHERE id = ?').run(Number(req.params.id));
  if (result.changes === 0) return res.status(404).json({ error: 'Announcement not found' });
  return res.json({ message: 'Announcement deleted' });
});

/**
 * PUT /api/admin/account
 * Allow the logged-in admin to change their own email and/or password.
 */
router.put('/account', (req, res) => {
  const { email, current_password, new_password } = req.body || {};
  if (!email || !current_password) {
    return res.status(400).json({ error: 'Email and current password are required' });
  }

  const admin = req.db.prepare('SELECT id, email, password_hash FROM users WHERE id = ?').get(req.session.user.id);
  if (!admin || !bcrypt.compareSync(String(current_password), admin.password_hash)) {
    return res.status(401).json({ error: 'Current password is incorrect' });
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const duplicate = req.db.prepare('SELECT id FROM users WHERE LOWER(email) = ? AND id != ?').get(normalizedEmail, admin.id);
  if (duplicate) {
    return res.status(409).json({ error: 'Another account already uses this email' });
  }

  let nextHash = admin.password_hash;
  if (new_password && String(new_password).trim().length > 0) {
    if (String(new_password).trim().length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters' });
    }
    nextHash = bcrypt.hashSync(String(new_password).trim(), 10);
  }

  req.db.prepare('UPDATE users SET email = ?, password_hash = ? WHERE id = ?').run(normalizedEmail, nextHash, admin.id);
  req.session.user.email = normalizedEmail;

  return res.json({ email: normalizedEmail, message: 'Admin account credentials updated' });
});

/**
 * PUT /api/admin/school
 * Allow the admin to update the school name, short code, session, and contact info.
 */
router.put('/school', (req, res) => {
  const { school_name, short_code, academic_session, tagline, phone, email, address } = req.body || {};

  if (!school_name || !short_code) {
    return res.status(400).json({ error: 'School Name and Short Code are required' });
  }

  const cleanCode = String(short_code).trim().toUpperCase().slice(0, 3);
  req.db.prepare(`
    UPDATE school_settings
    SET school_name = ?, short_code = ?, academic_session = ?, tagline = ?, phone = ?, email = ?, address = ?
    WHERE id = 1
  `).run(
    String(school_name).trim(),
    cleanCode,
    academic_session ? String(academic_session).trim() : '',
    tagline ? String(tagline).trim() : '',
    phone ? String(phone).trim() : '',
    email ? String(email).trim() : '',
    address ? String(address).trim() : ''
  );

  const school = req.db.prepare('SELECT * FROM school_settings WHERE id = 1').get();
  return res.json({ school, message: 'School information updated' });
});

module.exports = router;
