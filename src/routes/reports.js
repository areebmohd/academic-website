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
  LeaveRequest,
  SyllabusTopic,
  PtmSlot,
  TeacherAttendance,
  TeacherSalary,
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
      const [
        totalStudents,
        totalTeachers,
        totalGroups,
        totalSubjects,
        totalCertificates,
        pendingCertificates,
        pendingLeaves,
        totalExams,
        totalAssignments,
        totalQuizzes,
        totalNotices,
        openSlots,
        bookedSlots,
        attAll,
        tchAttAll,
        feesAll,
        salariesAll,
        syllabusAll,
      ] = await Promise.all([
        Student.count(),
        User.count({ include: [{ model: Role, as: 'roles', where: { name: 'teacher' }, required: true }] }),
        Group.count({ where: { is_archived: false } }),
        Subject.count(),
        Certificate.count({ where: { status: 'approved' } }),
        Certificate.count({ where: { status: 'requested' } }),
        LeaveRequest.count({ where: { status: 'pending' } }),
        Exam.count(),
        Assignment.count(),
        Quiz.count(),
        Notice.count(),
        PtmSlot.count({ where: { status: 'open' } }),
        PtmSlot.count({ where: { status: 'booked' } }),
        Attendance.findAll({ attributes: ['status'] }),
        TeacherAttendance.findAll({ attributes: ['status'] }),
        FeeAssignment.findAll({ attributes: ['net_amount', 'paid_amount'] }),
        TeacherSalary.findAll({ attributes: ['net_salary', 'status'] }),
        SyllabusTopic.findAll({ attributes: ['status'] }),
      ]);

      const attAttended = attAll.filter((a) => a.status === 'present' || a.status === 'late').length;
      const attendanceAverage = attAll.length > 0 ? Math.round((attAttended / attAll.length) * 100) : 0;

      const tchAttended = tchAttAll.filter((a) => a.status === 'present' || a.status === 'late').length;
      const teacherAttendanceAverage = tchAttAll.length > 0 ? Math.round((tchAttended / tchAttAll.length) * 100) : 0;

      const feesCollected = feesAll.reduce((s, f) => s + Number(f.paid_amount), 0);
      const feesNet = feesAll.reduce((s, f) => s + Number(f.net_amount), 0);
      const feesDue = Math.max(0, feesNet - feesCollected);

      const salariesPaid = salariesAll.filter((s) => s.status === 'paid').reduce((sum, s) => sum + Number(s.net_salary), 0);
      const salariesPending = salariesAll.filter((s) => s.status !== 'paid').reduce((sum, s) => sum + Number(s.net_salary), 0);

      const sylDone = syllabusAll.filter((t) => t.status === 'completed').length;
      const syllabusPercent = syllabusAll.length > 0 ? Math.round((sylDone / syllabusAll.length) * 100) : 0;

      return res.json({
        scope: 'admin',
        metrics: {
          totalStudents,
          totalTeachers,
          totalGroups,
          totalSubjects,
          attendanceAverage,
          teacherAttendanceAverage,
          pendingLeaves,
          feesCollected,
          feesDue,
          salariesPaid,
          salariesPending,
          totalCertificates,
          pendingCertificates,
          totalExams,
          totalAssignments,
          totalQuizzes,
          totalNotices,
          openSlots,
          bookedSlots,
          syllabusTotal: syllabusAll.length,
          syllabusCompleted: sylDone,
          syllabusPercent,
        },
      });
    }

    if (isTeacher) {
      const gIds = await getTeacherAssignedGroupIds(req.authUser.id);
      const assignments = await TeacherAssignment.findAll({
        where: { teacher_id: req.authUser.id },
        attributes: ['group_id', 'subject_id'],
      });
      const enrollments = gIds.length
        ? await Enrollment.findAll({ where: { group_id: { [Op.in]: gIds }, status: 'active' } })
        : [];
      const stuIds = [...new Set(enrollments.map((e) => e.student_id))];

      const [
        attRecords,
        myTchAtt,
        mySalaries,
        pendingLeaves,
        myOpenSlots,
        myBookedSlots,
        examsCount,
        assignmentsCount,
        quizzesCount,
        sylTopics,
      ] = await Promise.all([
        gIds.length ? Attendance.findAll({ where: { group_id: { [Op.in]: gIds } }, attributes: ['status'] }) : Promise.resolve([]),
        TeacherAttendance.findAll({ where: { teacher_id: req.authUser.id }, attributes: ['status'] }),
        TeacherSalary.findAll({ where: { teacher_id: req.authUser.id }, order: [['month', 'DESC'], ['id', 'DESC']], limit: 1 }),
        gIds.length ? LeaveRequest.count({ where: { group_id: { [Op.in]: gIds }, status: 'pending' } }) : Promise.resolve(0),
        PtmSlot.count({ where: { teacher_id: req.authUser.id, status: 'open' } }),
        PtmSlot.count({ where: { teacher_id: req.authUser.id, status: 'booked' } }),
        gIds.length ? Exam.count({ where: { group_id: { [Op.in]: gIds } } }) : Promise.resolve(0),
        gIds.length ? Assignment.count({ where: { group_id: { [Op.in]: gIds } } }) : Promise.resolve(0),
        gIds.length ? Quiz.count({ where: { group_id: { [Op.in]: gIds } } }) : Promise.resolve(0),
        assignments.length
          ? SyllabusTopic.findAll({
              where: { [Op.or]: assignments.map((a) => ({ group_id: a.group_id, subject_id: a.subject_id })) },
              attributes: ['status'],
            })
          : Promise.resolve([]),
      ]);

      const attended = attRecords.filter((a) => a.status === 'present' || a.status === 'late').length;
      const attendanceAverage = attRecords.length > 0 ? Math.round((attended / attRecords.length) * 100) : 0;

      const myAttended = myTchAtt.filter((a) => a.status === 'present' || a.status === 'late').length;
      const myAttendanceAverage = myTchAtt.length > 0 ? Math.round((myAttended / myTchAtt.length) * 100) : 0;

      const sylDone = sylTopics.filter((t) => t.status === 'completed').length;
      const syllabusPercent = sylTopics.length > 0 ? Math.round((sylDone / sylTopics.length) * 100) : 0;

      const latestSal = mySalaries[0] || null;

      return res.json({
        scope: 'teacher',
        metrics: {
          assignedGroups: gIds.length,
          assignedStudents: stuIds.length,
          assignedSubjects: [...new Set(assignments.map((a) => a.subject_id))].length,
          attendanceAverage,
          myAttendanceAverage,
          pendingLeaves,
          myOpenSlots,
          myBookedSlots,
          examsCount,
          assignmentsCount,
          quizzesCount,
          syllabusTotal: sylTopics.length,
          syllabusCompleted: sylDone,
          syllabusPercent,
          latestSalary: latestSal
            ? { month: latestSal.month, net_salary: latestSal.net_salary, status: latestSal.status }
            : null,
        },
      });
    }

    // Student personal summary
    const stu = await Student.findOne({ where: { user_id: req.authUser.id } });
    if (!stu) return res.json({ scope: 'student', metrics: {} });

    const enr = await Enrollment.findOne({
      where: { student_id: stu.id, status: 'active' },
      include: [{ model: Group, as: 'group', attributes: ['id', 'name', 'section'] }],
    });
    const gid = enr ? enr.group_id : null;

    const [
      att,
      fees,
      pendingLeaves,
      approvedLeaves,
      bookedSlots,
      certificatesCount,
      assignmentsCount,
      submissionsCount,
      quizzesCount,
      quizAttemptsCount,
      marks,
      sylTopics,
    ] = await Promise.all([
      Attendance.findAll({ where: { student_id: stu.id }, attributes: ['status'] }),
      FeeAssignment.findAll({ where: { student_id: stu.id }, attributes: ['net_amount', 'paid_amount'] }),
      LeaveRequest.count({ where: { student_id: stu.id, status: 'pending' } }),
      LeaveRequest.count({ where: { student_id: stu.id, status: 'approved' } }),
      PtmSlot.count({ where: { booked_by_student_id: stu.id, status: 'booked' } }),
      Certificate.count({ where: { student_id: stu.id, status: 'approved' } }),
      gid ? Assignment.count({ where: { group_id: gid } }) : Promise.resolve(0),
      Submission.count({ where: { student_id: stu.id } }),
      gid ? Quiz.count({ where: { group_id: gid } }) : Promise.resolve(0),
      QuizAttempt.count({ where: { student_id: stu.id } }),
      Mark.findAll({
        where: { student_id: stu.id },
        include: [{ model: Exam, as: 'exam', attributes: ['max_marks'] }],
      }),
      gid ? SyllabusTopic.findAll({ where: { group_id: gid }, attributes: ['status'] }) : Promise.resolve([]),
    ]);

    const attended = att.filter((a) => a.status === 'present' || a.status === 'late').length;
    const attendanceAverage = att.length > 0 ? Math.round((attended / att.length) * 100) : 0;

    const feesPaid = fees.reduce((s, f) => s + Number(f.paid_amount), 0);
    const feesDue = Math.max(0, fees.reduce((s, f) => s + Number(f.net_amount), 0) - feesPaid);

    const marksObt = marks.reduce((s, m) => s + (m.appeared && m.marks_obtained !== null ? Number(m.marks_obtained) : 0), 0);
    const marksMax = marks.reduce((s, m) => s + Number(m.exam?.max_marks || 0), 0);
    const examPercent = marksMax > 0 ? Math.round((marksObt / marksMax) * 100) : 0;

    const sylDone = sylTopics.filter((t) => t.status === 'completed').length;
    const syllabusPercent = sylTopics.length > 0 ? Math.round((sylDone / sylTopics.length) * 100) : 0;

    return res.json({
      scope: 'student',
      metrics: {
        groupName: enr?.group ? `${enr.group.name}${enr.group.section ? ` (${enr.group.section})` : ''}` : null,
        attendanceAverage,
        feesPaid,
        feesDue,
        pendingLeaves,
        approvedLeaves,
        bookedSlots,
        certificatesCount,
        assignmentsCount,
        submissionsCount,
        quizzesCount,
        quizAttemptsCount,
        examsCount: marks.length,
        examPercent,
        syllabusTotal: sylTopics.length,
        syllabusCompleted: sylDone,
        syllabusPercent,
      },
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

    doc.fontSize(20).font('Helvetica-Bold').fillColor('#111111').text(config.instituteName, { align: 'center' });
    doc
      .fontSize(10.5)
      .font('Helvetica')
      .fillColor('#6b7280')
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
      if (doc.y > 720) doc.addPage();
      doc.fontSize(12.5).font('Helvetica-Bold').fillColor('#2557f6').text(title, 42, doc.y);
      doc.moveTo(42, doc.y + 3).lineTo(553, doc.y + 3).lineWidth(0.8).stroke('#e5e7eb');
      doc.y += 10;
    };

    const drawTable = (headers, rows, widths) => {
      const startX = 42;
      const padX = 6;
      const padY = 5;
      let y = doc.y;

      const drawHeader = () => {
        const hdrH = 22;
        doc.rect(startX, y, widths.reduce((a, b) => a + b, 0), hdrH).fill('#eef2ff');
        doc.fontSize(9).font('Helvetica-Bold').fillColor('#2557f6');
        let cx = startX;
        headers.forEach((h, idx) => {
          doc.text(String(h), cx + padX, y + 6, { width: widths[idx] - padX * 2, align: 'left' });
          cx += widths[idx];
        });
        y += hdrH;
        doc.moveTo(startX, y).lineTo(startX + widths.reduce((a, b) => a + b, 0), y).lineWidth(0.8).stroke('#e5e7eb');
      };

      drawHeader();

      rows.forEach((row, rIdx) => {
        doc.fontSize(9).font('Helvetica');
        let maxH = 18;
        row.forEach((cell, cIdx) => {
          const h = doc.heightOfString(String(cell ?? ''), { width: widths[cIdx] - padX * 2 });
          if (h + padY * 2 > maxH) maxH = h + padY * 2;
        });

        if (y + maxH > 785) {
          doc.addPage();
          y = 44;
          drawHeader();
        }

        const totalW = widths.reduce((a, b) => a + b, 0);
        if (rIdx % 2 === 1) {
          doc.rect(startX, y, totalW, maxH).fill('#f7f7f9');
        }

        let cx = startX;
        doc.fontSize(9).font('Helvetica').fillColor('#111111');
        row.forEach((cell, cIdx) => {
          doc.text(String(cell ?? ''), cx + padX, y + padY, { width: widths[cIdx] - padX * 2, align: 'left' });
          cx += widths[cIdx];
        });
        y += maxH;
        doc.moveTo(startX, y).lineTo(startX + totalW, y).lineWidth(0.5).stroke('#e5e7eb');
      });

      doc.x = 42;
      doc.y = y + 14;
    };

    sectionHeading('1. Institute Overview');
    drawTable(
      ['Metric', 'Value', 'Metric', 'Value'],
      [
        ['Total Students', totalStudents, 'Total Teachers', totalTeachers],
        [`Total ${config.labels.groupPlural}`, groups.length, `Total ${config.labels.subjectPlural}`, totalSubjects],
        ['Attendance Records', attTotal, 'Attendance Average', `${attAvg}%`],
        ['Certificates Issued', totalCerts, 'Exams', totalExams],
        ['Assignments', totalAssignments, 'Quizzes', totalQuizzes],
        ['Notices', totalNotices, 'Study Documents', totalDocs],
      ],
      [145, 110, 145, 111]
    );

    sectionHeading('2. Fees & Collection Summary');
    drawTable(
      ['Fee Metric', 'Amount', 'Status Breakdown', 'Count'],
      [
        ['Total Net Billed', `INR ${netTotal.toLocaleString('en-IN')}`, 'Paid Records', paidCount],
        ['Total Collected', `INR ${collected.toLocaleString('en-IN')}`, 'Partial Records', partialCount],
        ['Total Pending Due', `INR ${due.toLocaleString('en-IN')}`, 'Pending Records', pendingCount],
      ],
      [145, 110, 145, 111]
    );

    sectionHeading(`3. ${config.labels.groupPlural} Breakdown`);
    if (groups.length === 0) {
      doc.fontSize(10).font('Helvetica').fillColor('#6b7280').text('No groups created yet.', 42);
      doc.moveDown(1);
    } else {
      drawTable(
        [config.labels.group, 'Students', config.labels.subjectPlural, 'Teachers'],
        groups.map((g) => [
          `${g.name}${g.section ? ` (${g.section})` : ''}`,
          (g.enrollments || []).length,
          (g.subjects || []).map((s) => s.name).join(', ') || 'None',
          (g.teacherAssignments || []).map((t) => `${t.teacher?.name || 'Teacher'} (${t.subject?.name || ''})`).join(', ') || 'None',
        ]),
        [125, 55, 155, 176]
      );
    }

    sectionHeading('4. Recent Activity Audit Log');
    if (recentLogs.length === 0) {
      doc.fontSize(10).font('Helvetica').fillColor('#6b7280').text('No activity logs recorded yet.', 42);
    } else {
      drawTable(
        ['Timestamp', 'Actor', 'Action', 'Target'],
        recentLogs.map((l) => {
          const rawTs = l.createdAt || l.created_at;
          const ts = rawTs ? new Date(rawTs).toISOString().slice(0, 16).replace('T', ' ') : '';
          const actor = l.actor?.name || 'System';
          const target = `${l.entity_type}${l.entity_id ? ` #${l.entity_id}` : ''}`;
          return [ts, actor, l.action.toUpperCase(), target];
        }),
        [105, 115, 85, 206]
      );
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
