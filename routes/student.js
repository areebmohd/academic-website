const express = require('express');
const { requireRole } = require('../middleware/auth');
const { buildStudentReportCard } = require('../utils/reportCard');

const router = express.Router();
router.use(requireRole('student'));

/**
 * GET /api/student/dashboard
 * Summary metrics for the logged-in student.
 */
router.get('/dashboard', (req, res) => {
  const studentId = req.session.user.id;

  const attendanceStats = req.db.prepare(`
    SELECT
      COUNT(*) AS totalClasses,
      COALESCE(SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END), 0) AS presentCount
    FROM attendance
    WHERE student_id = ?
  `).get(studentId);

  const feeStats = req.db.prepare(`
    SELECT
      COALESCE(SUM(total_amount), 0) AS totalAmount,
      COALESCE(SUM(paid_amount), 0) AS paidAmount
    FROM fees
    WHERE student_id = ?
  `).get(studentId);

  const today = new Date().toISOString().slice(0, 10);
  const upcomingExams = req.db.prepare(`
    SELECT COUNT(*) AS count FROM exams WHERE exam_date >= ?
  `).get(today);

  const appearedExams = req.db.prepare(`
    SELECT COUNT(*) AS count FROM exam_records WHERE student_id = ? AND appeared = 1
  `).get(studentId);

  const announcements = req.db.prepare(`
    SELECT a.id, a.title, a.message, a.audience, a.created_at, u.name AS author_name
    FROM announcements a
    LEFT JOIN users u ON u.id = a.created_by
    WHERE a.audience IN ('all', 'students')
    ORDER BY a.id DESC
    LIMIT 3
  `).all();

  const attendancePct = attendanceStats.totalClasses > 0
    ? Math.round((attendanceStats.presentCount / attendanceStats.totalClasses) * 100)
    : 0;

  return res.json({
    profile: req.session.user,
    attendance: {
      totalClasses: attendanceStats.totalClasses,
      presentCount: attendanceStats.presentCount,
      percentage: attendancePct,
    },
    fees: {
      totalAmount: feeStats.totalAmount,
      paidAmount: feeStats.paidAmount,
      pendingAmount: Math.max(0, feeStats.totalAmount - feeStats.paidAmount),
    },
    exams: {
      upcomingCount: upcomingExams.count,
      appearedCount: appearedExams.count,
    },
    announcements,
  });
});

/**
 * GET /api/student/attendance
 */
router.get('/attendance', (req, res) => {
  const records = req.db.prepare(`
    SELECT a.id, a.subject, a.date, a.status, u.name AS marked_by_name
    FROM attendance a
    LEFT JOIN users u ON u.id = a.marked_by
    WHERE a.student_id = ?
    ORDER BY a.date DESC, a.id DESC
  `).all(req.session.user.id);

  return res.json({ records });
});

/**
 * GET /api/student/fees
 */
router.get('/fees', (req, res) => {
  const records = req.db.prepare(`
    SELECT id, title, total_amount, paid_amount, status, updated_at
    FROM fees
    WHERE student_id = ?
    ORDER BY updated_at DESC, id DESC
  `).all(req.session.user.id);

  return res.json({ records });
});

/**
 * GET /api/student/exams
 */
router.get('/exams', (req, res) => {
  const records = req.db.prepare(`
    SELECT
      e.id,
      e.title,
      e.subject,
      e.exam_date,
      e.max_marks,
      COALESCE(er.appeared, 0) AS appeared,
      er.marks_obtained,
      er.remarks
    FROM exams e
    LEFT JOIN exam_records er
      ON er.exam_id = e.id AND er.student_id = ?
    ORDER BY e.exam_date DESC, e.id DESC
  `).all(req.session.user.id);

  return res.json({ records });
});

/**
 * GET /api/student/timetable
 */
router.get('/timetable', (req, res) => {
  const classSection = req.session.user.department_or_class || '';
  const slots = req.db.prepare(`
    SELECT t.id, t.class_section, t.day_of_week, t.period_time, t.subject, u.name AS teacher_name
    FROM timetable t
    LEFT JOIN users u ON u.id = t.teacher_id
    WHERE LOWER(TRIM(t.class_section)) = LOWER(TRIM(?)) OR ? = ''
    ORDER BY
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
  `).all(classSection, classSection);

  return res.json({ slots });
});

/**
 * GET /api/student/homework
 */
router.get('/homework', (req, res) => {
  const classSection = req.session.user.department_or_class || '';
  const items = req.db.prepare(`
    SELECT h.id, h.class_section, h.subject, h.title, h.description, h.due_date, u.name AS teacher_name
    FROM homework h
    LEFT JOIN users u ON u.id = h.created_by
    WHERE LOWER(TRIM(h.class_section)) = LOWER(TRIM(?)) OR ? = ''
    ORDER BY h.due_date ASC, h.id DESC
  `).all(classSection, classSection);

  return res.json({ items });
});

/**
 * GET /api/student/announcements
 */
router.get('/announcements', (req, res) => {
  const items = req.db.prepare(`
    SELECT a.id, a.title, a.message, a.audience, a.created_at, u.name AS author_name
    FROM announcements a
    LEFT JOIN users u ON u.id = a.created_by
    WHERE a.audience IN ('all', 'students')
    ORDER BY a.id DESC
  `).all();

  return res.json({ items });
});

/**
 * GET /api/student/report-card
 */
router.get('/report-card', (req, res) => {
  const report = buildStudentReportCard(req.db, req.session.user.id);
  return res.json({ report });
});

module.exports = router;
