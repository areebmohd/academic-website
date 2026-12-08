const express = require('express');
const PDFDocument = require('pdfkit');
const { Op } = require('sequelize');
const {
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
  UserDocument,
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
    const [
      totalStudents,
      totalTeachers,
      groups,
      totalSubjects,
      attRecords,
      fees,
      totalCerts,
      totalExams,
      totalAssignments,
      totalQuizzes,
      totalNotices,
      totalDocs,
      recentLogs,
    ] = await Promise.all([
      Student.count(),
      User.count({
        include: [{ model: Role, as: 'roles', where: { name: 'teacher' }, required: true }],
      }),
      Group.findAll({
        include: [
          { model: Enrollment, as: 'enrollments', where: { status: 'active' }, required: false },
          { model: Subject, as: 'subjects', through: { attributes: [] } },
          {
            model: TeacherAssignment,
            as: 'teacherAssignments',
            include: [
              { model: User, as: 'teacher', attributes: ['name'] },
              { model: Subject, as: 'subject', attributes: ['name'] },
            ],
          },
        ],
        order: [['id', 'ASC']],
      }),
      Subject.count(),
      Attendance.findAll({ attributes: ['status'] }),
      FeeAssignment.findAll({ attributes: ['net_amount', 'paid_amount', 'status'] }),
      Certificate.count({ where: { status: 'approved' } }),
      Exam.count(),
      Assignment.count(),
      Quiz.count(),
      Notice.count(),
      StudyDocument.count(),
      ActivityLog.findAll({
        include: [{ model: User, as: 'actor', attributes: ['name', 'email'] }],
        order: [['id', 'DESC']],
        limit: 12,
      }),
    ]);

    const attTotal = attRecords.length;
    const attPresent = attRecords.filter((a) => a.status === 'present' || a.status === 'late').length;
    const attAvg = attTotal > 0 ? Math.round((attPresent / attTotal) * 100) : 0;

    const netTotal = fees.reduce((s, f) => s + Number(f.net_amount || 0), 0);
    const collected = fees.reduce((s, f) => s + Number(f.paid_amount || 0), 0);
    const due = Math.max(0, netTotal - collected);
    const paidCount = fees.filter((f) => f.status === 'paid').length;
    const partialCount = fees.filter((f) => f.status === 'partial').length;
    const pendingCount = fees.filter((f) => f.status === 'pending').length;

    const doc = new PDFDocument({ margin: 42, size: 'A4' });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename="institute-summary.pdf"');
    doc.pipe(res);

    doc.fontSize(20).font('Helvetica-Bold').fillColor('#0f172a').text(config.instituteName, { align: 'center' });
    doc
      .fontSize(10.5)
      .font('Helvetica')
      .fillColor('#475569')
      .text(
        `${config.labels.session} ${config.academicSession}  |  ${config.instituteType.toUpperCase()}  |  Generated ${new Date().toISOString().slice(0, 10)}`,
        { align: 'center' }
      );
    if (config.phone || config.email || config.address) {
      doc
        .fontSize(9.5)
        .text([config.phone, config.email, config.address].filter(Boolean).join('  |  '), { align: 'center' });
    }
    doc.moveDown(1.2);

    const sectionHeading = (title) => {
      doc.fontSize(13).font('Helvetica-Bold').fillColor('#1d4ed8').text(title);
      doc.moveTo(42, doc.y + 2).lineTo(553, doc.y + 2).lineWidth(0.8).stroke('#cbd5e1');
      doc.moveDown(0.5);
      doc.fontSize(10.5).font('Helvetica').fillColor('#0f172a');
    };

    sectionHeading('1. Institute Overview');
    doc.text(`Total Students   ${totalStudents}          Total Teachers   ${totalTeachers}`);
    doc.text(`Total ${config.labels.groupPlural}   ${groups.length}          Total ${config.labels.subjectPlural}   ${totalSubjects}`);
    doc.text(`Attendance Records   ${attTotal}          Attendance Average   ${attAvg}%`);
    doc.text(`Certificates Issued   ${totalCerts}          Exams   ${totalExams}          Assignments   ${totalAssignments}`);
    doc.text(`Quizzes   ${totalQuizzes}          Notices   ${totalNotices}          Study Documents   ${totalDocs}`);
    doc.moveDown(1);

    sectionHeading('2. Fees & Collection Summary');
    doc.text(`Total Net Billed   INR ${netTotal.toLocaleString('en-IN')}`);
    doc.text(`Total Collected    INR ${collected.toLocaleString('en-IN')}`);
    doc.text(`Total Pending Due  INR ${due.toLocaleString('en-IN')}`);
    doc.text(`Fee Records        Paid ${paidCount}   |   Partial ${partialCount}   |   Pending ${pendingCount}`);
    doc.moveDown(1);

    sectionHeading(`3. ${config.labels.groupPlural} Breakdown`);
    if (groups.length === 0) {
      doc.text('No groups created yet.');
    } else {
      for (const g of groups) {
        const stuCount = (g.enrollments || []).length;
        const subNames = (g.subjects || []).map((s) => s.name).join(', ') || 'None';
        const teachers =
          (g.teacherAssignments || []).map((t) => `${t.teacher?.name || 'Teacher'} (${t.subject?.name || ''})`).join(', ') ||
          'None';
        doc.font('Helvetica-Bold').text(`${g.name}${g.section ? ` (${g.section})` : ''}  |  Students ${stuCount}`);
        doc.font('Helvetica').fillColor('#334155').text(`   ${config.labels.subjectPlural}   ${subNames}`);
        doc.text(`   Teachers   ${teachers}`);
        doc.fillColor('#0f172a');
      }
    }
    doc.moveDown(1);

    sectionHeading('4. Recent Activity Audit Log');
    if (recentLogs.length === 0) {
      doc.text('No activity logs recorded yet.');
    } else {
      for (const l of recentLogs) {
        const ts = String(l.createdAt || l.created_at || '').slice(0, 16).replace('T', ' ');
        const actor = l.actor?.name || 'System';
        const target = `${l.entity_type}${l.entity_id ? ` #${l.entity_id}` : ''}`;
        doc.text(`${ts}  |  ${actor}  |  ${l.action.toUpperCase()}  |  ${target}`);
      }
    }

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
    const [
      settings,
      users,
      roles,
      userRoles,
      groups,
      subjects,
      groupSubjects,
      teacherAssignments,
      students,
      enrollments,
      timetableSlots,
      userDocuments,
      attendance,
      notices,
      noticeRecipients,
      assignments,
      submissions,
      quizzes,
      quizQuestions,
      quizAttempts,
      exams,
      marks,
      feeStructures,
      fees,
      payments,
      receipts,
      certificateTemplates,
      certificates,
      studyDocuments,
      activityLogs,
    ] = await Promise.all([
      Setting.findAll(),
      User.findAll({ paranoid: false, attributes: { exclude: ['password_hash'] } }),
      Role.findAll(),
      UserRole.findAll(),
      Group.findAll(),
      Subject.findAll(),
      GroupSubject.findAll(),
      TeacherAssignment.findAll(),
      Student.findAll(),
      Enrollment.findAll(),
      TimetableSlot.findAll(),
      UserDocument.findAll(),
      Attendance.findAll(),
      Notice.findAll(),
      NoticeRecipient.findAll(),
      Assignment.findAll(),
      Submission.findAll(),
      Quiz.findAll(),
      QuizQuestion.findAll(),
      QuizAttempt.findAll(),
      Exam.findAll(),
      Mark.findAll(),
      FeeStructure.findAll(),
      FeeAssignment.findAll(),
      Payment.findAll(),
      Receipt.findAll(),
      CertificateTemplate.findAll(),
      Certificate.findAll(),
      StudyDocument.findAll(),
      ActivityLog.findAll({ order: [['id', 'DESC']] }),
    ]);

    const dump = {
      exportedAt: new Date().toISOString(),
      settings,
      users,
      roles,
      userRoles,
      groups,
      subjects,
      groupSubjects,
      teacherAssignments,
      students,
      enrollments,
      timetableSlots,
      userDocuments,
      attendance,
      notices,
      noticeRecipients,
      assignments,
      submissions,
      quizzes,
      quizQuestions,
      quizAttempts,
      exams,
      marks,
      feeStructures,
      fees,
      payments,
      receipts,
      certificateTemplates,
      certificates,
      studyDocuments,
      activityLogs,
    };

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="backup-${Date.now()}.json"`);
    return res.send(JSON.stringify(dump, null, 2));
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
