const express = require('express');
const PDFDocument = require('pdfkit');
const { Op } = require('sequelize');
const {
  Setting,
  User,
  Role,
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
  ActivityLog,
} = require('../db/models');
const { requireAuth, requirePermission } = require('../middleware/auth');
const { hasPermission } = require('../auth/permissions');
const { getEffectiveConfig } = require('../config/instituteConfig');
const { getPagination, getTeacherAssignedGroupIds } = require('../utils/pagination');
const { sendError } = require('../utils/errors');

const router = express.Router();

function csvEscape(val) {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function toCsv(headers, rows) {
  const lines = [headers.map(csvEscape).join(',')];
  for (const r of rows) {
    lines.push(r.map(csvEscape).join(','));
  }
  return lines.join('\n');
}

router.get('/dashboard', requireAuth, async (req, res, next) => {
  try {
    const isAdmin = hasPermission(req.authUser.roles, 'reports:read');
    const isTeacher = hasPermission(req.authUser.roles, 'reports:read_assigned');

    if (isAdmin) {
      const totalStudents = await Student.count();
      const totalTeachers = await User.count({
        include: [{ model: Role, as: 'roles', where: { name: 'teacher' }, required: true }],
      });
      const totalGroups = await Group.count({ where: { is_archived: false } });
      const totalCertificates = await Certificate.count({ where: { status: 'approved' } });

      const attAll = await Attendance.findAll({ attributes: ['status'] });
      const attAttended = attAll.filter((a) => a.status === 'present' || a.status === 'late').length;
      const attendanceAverage = attAll.length > 0 ? Math.round((attAttended / attAll.length) * 100) : 0;

      const feesAll = await FeeAssignment.findAll({ attributes: ['net_amount', 'paid_amount'] });
      const feesCollected = feesAll.reduce((s, f) => s + Number(f.paid_amount), 0);
      const feesNet = feesAll.reduce((s, f) => s + Number(f.net_amount), 0);
      const feesDue = Math.max(0, feesNet - feesCollected);

      return res.json({
        scope: 'admin',
        metrics: {
          totalStudents,
          totalTeachers,
          totalGroups,
          attendanceAverage,
          feesCollected,
          feesDue,
          totalCertificates,
        },
      });
    }

    if (isTeacher) {
      const gIds = await getTeacherAssignedGroupIds(req.authUser.id);
      const enrollments = gIds.length
        ? await Enrollment.findAll({ where: { group_id: { [Op.in]: gIds }, status: 'active' } })
        : [];
      const stuIds = [...new Set(enrollments.map((e) => e.student_id))];
      const attRecords = gIds.length
        ? await Attendance.findAll({ where: { group_id: { [Op.in]: gIds } }, attributes: ['status'] })
        : [];
      const attended = attRecords.filter((a) => a.status === 'present' || a.status === 'late').length;
      const attendanceAverage = attRecords.length > 0 ? Math.round((attended / attRecords.length) * 100) : 0;

      return res.json({
        scope: 'teacher',
        metrics: {
          assignedGroups: gIds.length,
          assignedStudents: stuIds.length,
          attendanceAverage,
        },
      });
    }

    // Student personal summary
    const stu = await Student.findOne({ where: { user_id: req.authUser.id } });
    if (!stu) return res.json({ scope: 'student', metrics: {} });

    const att = await Attendance.findAll({ where: { student_id: stu.id }, attributes: ['status'] });
    const attended = att.filter((a) => a.status === 'present' || a.status === 'late').length;
    const attendanceAverage = att.length > 0 ? Math.round((attended / att.length) * 100) : 0;

    const fees = await FeeAssignment.findAll({ where: { student_id: stu.id }, attributes: ['net_amount', 'paid_amount'] });
    const feesPaid = fees.reduce((s, f) => s + Number(f.paid_amount), 0);
    const feesDue = Math.max(0, fees.reduce((s, f) => s + Number(f.net_amount), 0) - feesPaid);

    return res.json({
      scope: 'student',
      metrics: { attendanceAverage, feesPaid, feesDue },
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/group/:groupId', requireAuth, async (req, res, next) => {
  try {
    const isAdmin = hasPermission(req.authUser.roles, 'reports:read');
    const isTeacher = hasPermission(req.authUser.roles, 'reports:read_assigned');
    if (!isAdmin && !isTeacher) return sendError(res, 403, 'FORBIDDEN', 'Missing permission');

    const groupId = Number(req.params.groupId);
    if (!isAdmin) {
      const gIds = await getTeacherAssignedGroupIds(req.authUser.id);
      if (!gIds.includes(groupId)) return sendError(res, 403, 'FORBIDDEN', 'Not assigned to this group');
    }

    const group = await Group.findByPk(groupId);
    if (!group) return sendError(res, 404, 'NOT_FOUND', 'Group not found');

    const enrollments = await Enrollment.findAll({ where: { group_id: groupId, status: 'active' } });
    const stuIds = enrollments.map((e) => e.student_id);

    const att = await Attendance.findAll({ where: { group_id: groupId }, attributes: ['status'] });
    const attended = att.filter((a) => a.status === 'present' || a.status === 'late').length;
    const attendanceAverage = att.length > 0 ? Math.round((attended / att.length) * 100) : 0;

    const exams = await Exam.findAll({ where: { group_id: groupId }, include: [{ model: Subject, as: 'subject' }, { model: Mark, as: 'marks' }] });
    const subjectStats = exams.map((ex) => {
      const validMarks = (ex.marks || []).filter((m) => m.appeared && m.marks_obtained !== null);
      const avg = validMarks.length > 0
        ? Math.round((validMarks.reduce((s, m) => s + Number(m.marks_obtained), 0) / validMarks.length) * 10) / 10
        : 0;
      return {
        exam_title: ex.title,
        subject: ex.subject?.name || '',
        max_marks: ex.max_marks,
        average_marks: avg,
      };
    });

    return res.json({
      group,
      studentCount: stuIds.length,
      attendanceAverage,
      subjectStats,
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/export/csv', requireAuth, requirePermission('reports:read'), async (req, res, next) => {
  try {
    const type = req.query.type || 'students';
    let csv = '';

    if (type === 'students') {
      const students = await Student.findAll({
        include: [
          { model: User, as: 'user', attributes: ['name', 'email', 'phone', 'is_active'] },
          { model: Enrollment, as: 'enrollments', where: { status: 'active' }, required: false, include: [{ model: Group, as: 'group' }] },
        ],
      });
      csv = toCsv(
        ['Roll Number', 'Name', 'Email', 'Phone', 'Group', 'Active'],
        students.map((s) => [
          s.roll_number,
          s.user?.name || '',
          s.user?.email || '',
          s.user?.phone || '',
          s.enrollments?.[0]?.group?.name || '',
          s.user?.is_active ? 'Yes' : 'No',
        ])
      );
    } else if (type === 'fees') {
      const fees = await FeeAssignment.findAll({
        include: [{ model: Student, as: 'student', include: [{ model: User, as: 'user', attributes: ['name'] }] }],
      });
      csv = toCsv(
        ['Student', 'Roll Number', 'Title', 'Net Amount', 'Paid', 'Pending', 'Status'],
        fees.map((f) => [
          f.student?.user?.name || '',
          f.student?.roll_number || '',
          f.title,
          f.net_amount,
          f.paid_amount,
          Math.max(0, f.net_amount - f.paid_amount),
          f.status,
        ])
      );
    } else {
      const att = await Attendance.findAll({
        include: [
          { model: Student, as: 'student', include: [{ model: User, as: 'user', attributes: ['name'] }] },
          { model: Group, as: 'group', attributes: ['name'] },
        ],
      });
      csv = toCsv(
        ['Date', 'Student', 'Roll Number', 'Group', 'Status'],
        att.map((a) => [a.date, a.student?.user?.name || '', a.student?.roll_number || '', a.group?.name || '', a.status])
      );
    }

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${type}-report.csv"`);
    return res.send(csv);
  } catch (err) {
    return next(err);
  }
});

router.get('/export/pdf', requireAuth, requirePermission('reports:read'), async (req, res, next) => {
  try {
    const config = await getEffectiveConfig();
    const totalStudents = await Student.count();
    const fees = await FeeAssignment.findAll({ attributes: ['net_amount', 'paid_amount'] });
    const collected = fees.reduce((s, f) => s + Number(f.paid_amount), 0);
    const due = Math.max(0, fees.reduce((s, f) => s + Number(f.net_amount), 0) - collected);

    const doc = new PDFDocument({ margin: 45, size: 'A4' });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename="institute-summary.pdf"');
    doc.pipe(res);

    doc.fontSize(20).font('Helvetica-Bold').text(config.instituteName, { align: 'center' });
    doc.fontSize(11).font('Helvetica').text(`${config.labels.session}: ${config.academicSession} | Institutional Summary`, { align: 'center' });
    doc.moveDown(1.5);

    doc.fontSize(12);
    doc.text(`Institute Type: ${config.instituteType.toUpperCase()}`);
    doc.text(`Total Students: ${totalStudents}`);
    doc.text(`Total Fees Collected: INR ${collected}`);
    doc.text(`Total Fees Due: INR ${due}`);
    doc.end();
  } catch (err) {
    return next(err);
  }
});

router.get('/activity-logs', requireAuth, requirePermission('activity:read'), async (req, res, next) => {
  try {
    const { page, limit, offset } = getPagination(req.query);
    const { rows, count } = await ActivityLog.findAndCountAll({
      include: [{ model: User, as: 'actor', attributes: ['id', 'name', 'email'] }],
      order: [['id', 'DESC']],
      limit,
      offset,
    });
    return res.json({ items: rows, pagination: { page, limit, total: count } });
  } catch (err) {
    return next(err);
  }
});

router.get('/backup', requireAuth, requirePermission('backup:export'), async (req, res, next) => {
  try {
    const [settings, users, groups, subjects, students, enrollments, attendance, fees, payments, exams, marks, certificates] =
      await Promise.all([
        Setting.findAll(),
        User.findAll({ paranoid: false, attributes: { exclude: ['password_hash'] } }),
        Group.findAll(),
        Subject.findAll(),
        Student.findAll(),
        Enrollment.findAll(),
        Attendance.findAll(),
        FeeAssignment.findAll(),
        Payment.findAll(),
        Exam.findAll(),
        Mark.findAll(),
        Certificate.findAll(),
      ]);

    const dump = {
      exportedAt: new Date().toISOString(),
      settings,
      users,
      groups,
      subjects,
      students,
      enrollments,
      attendance,
      fees,
      payments,
      exams,
      marks,
      certificates,
    };

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="backup-${Date.now()}.json"`);
    return res.send(JSON.stringify(dump, null, 2));
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
