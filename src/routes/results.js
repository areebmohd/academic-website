const { registerEdit, checkEdit } = require('../middleware/edit');
const { readCsv } = require('../utils/csv');
const { teaches, enrolled } = require('../auth/scope');
const express = require('express');
const { Op } = require('sequelize');
const { z } = require('zod');
const { sequelize, Exam, Mark, Student, Enrollment, Group, Subject, User } = require('../db/models');
const { requireAuth, requireFeature } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const { hasPermission } = require('../auth/permissions');
const { getEffectiveConfig } = require('../config/instituteConfig');
const { computeGradeMetrics, computeRankList, streamResultCardPdf } = require('../utils/grading');
const { getTeacherAssignedGroupIds } = require('../utils/pagination');
const { sendError } = require('../utils/errors');

const router = express.Router();
router.use(requireFeature('results'));

const examSchema = z.object({
  group_id: z.coerce.number().int().positive(),
  subject_id: z.coerce.number().int().positive(),
  title: z.string().trim().min(2).max(200),
  exam_type: z.enum(['unit_test', 'mid_term', 'midterm', 'quiz', 'final', 'custom']).default('unit_test'),
  exam_date: z.string().trim().min(4).max(20),
  max_marks: z.coerce.number().positive().default(100),
});

const markSchema = z.object({
  exam_id: z.coerce.number().int().positive(),
  student_id: z.coerce.number().int().positive(),
  appeared: z.boolean().default(true),
  marks_obtained: z.coerce.number().min(0).nullable().optional(),
  remarks: z.string().trim().max(255).optional().nullable(),
});

const csvMarksSchema = z.object({
  exam_id: z.coerce.number().int().positive(),
  csv: z.string().min(1),
});

router.get('/exams', requireAuth, async (req, res, next) => {
  try {
    const isAdmin = hasPermission(req.authUser.roles, 'results:manage');
    const isTeacher = hasPermission(req.authUser.roles, 'results:manage_assigned');
    const where = {};

    let studentObj = null;
    if (!isAdmin) {
      if (isTeacher) {
        const gIds = await getTeacherAssignedGroupIds(req.authUser.id);
        if (gIds.length === 0) return res.json({ items: [] });
        where.group_id = { [Op.in]: gIds };
      } else {
        studentObj = await Student.findOne({ where: { user_id: req.authUser.id } });
        if (!studentObj) return res.json({ items: [] });
        const enrs = await Enrollment.findAll({ where: { student_id: studentObj.id, status: 'active' } });
        const gIds = enrs.map((e) => e.group_id);
        if (gIds.length === 0) return res.json({ items: [] });
        where.group_id = { [Op.in]: gIds };
      }
    }

    const items = await Exam.findAll({
      where,
      include: [
        { model: Group, as: 'group', attributes: ['id', 'name', 'section'] },
        { model: Subject, as: 'subject', attributes: ['id', 'name'] },
      ],
      order: [['exam_date', 'DESC'], ['id', 'DESC']],
    });

    if (studentObj && items.length > 0) {
      const config = await getEffectiveConfig();
      const marks = await Mark.findAll({
        where: { student_id: studentObj.id, exam_id: { [Op.in]: items.map((e) => e.id) } },
      });
      const markMap = new Map(marks.map((m) => [m.exam_id, m]));
      const out = items.map((ex) => {
        const plain = ex.toJSON();
        const mk = markMap.get(ex.id);
        if (mk) {
          const metrics =
            mk.appeared && mk.marks_obtained !== null
              ? computeGradeMetrics(Number(mk.marks_obtained), Number(ex.max_marks), config.grading)
              : null;
          plain.my_mark = {
            appeared: mk.appeared,
            marks_obtained: mk.marks_obtained,
            remarks: mk.remarks,
            gradeDisplay: metrics ? metrics.display : 'Absent',
          };
        } else {
          plain.my_mark = null;
        }
        return plain;
      });
      return res.json({ items: out });
    }

    return res.json({ items });
  } catch (err) {
    return next(err);
  }
});

router.post('/exams', requireAuth, validateBody(examSchema), async (req, res, next) => {
  try {
    const isAdmin = hasPermission(req.authUser.roles, 'results:manage');
    const isTeacher = hasPermission(req.authUser.roles, 'results:manage_assigned');
    if (!isAdmin && !isTeacher) {
      return sendError(res, 403, 'FORBIDDEN', 'Missing permission to create exams');
    }

    const data = req.validatedBody;
    if (!isAdmin) {
      const gIds = await getTeacherAssignedGroupIds(req.authUser.id);
      if (!gIds.includes(data.group_id)) {
        return sendError(res, 403, 'FORBIDDEN', 'You can only create exams for assigned groups');
      }
    }

    const item = await Exam.create({ ...data, created_by: req.authUser.id });
    return res.status(201).json({ item, message: 'Exam created' });
  } catch (err) {
    return next(err);
  }
});

router.get('/marks/:examId', requireAuth, async (req, res, next) => {
  try {
    const isAdmin = hasPermission(req.authUser.roles, 'results:manage');
    const isTeacher = hasPermission(req.authUser.roles, 'results:manage_assigned');
    if (!isAdmin && !isTeacher) {
      return sendError(res, 403, 'FORBIDDEN', 'Missing permission to view exam marks');
    }
    const exam = await Exam.findByPk(req.params.examId);
    if (!exam) return sendError(res, 404, 'NOT_FOUND', 'Exam not found');
    if (!isAdmin) {
      const gIds = await getTeacherAssignedGroupIds(req.authUser.id);
      if (!gIds.includes(exam.group_id)) {
        return sendError(res, 403, 'FORBIDDEN', 'Not assigned to this exam group');
      }
    }
    const items = await Mark.findAll({
      where: { exam_id: exam.id },
      attributes: ['id', 'exam_id', 'student_id', 'appeared', 'marks_obtained', 'remarks'],
    });
    return res.json({ items, max_marks: exam.max_marks });
  } catch (err) {
    return next(err);
  }
});

router.post('/marks', requireAuth, validateBody(markSchema), async (req, res, next) => {
  try {
    const isAdmin = hasPermission(req.authUser.roles, 'results:manage');
    const isTeacher = hasPermission(req.authUser.roles, 'results:manage_assigned');
    if (!isAdmin && !isTeacher) {
      return sendError(res, 403, 'FORBIDDEN', 'Missing permission to enter marks');
    }

    const data = req.validatedBody;
    const exam = await Exam.findByPk(data.exam_id);
    if (!exam) return sendError(res, 404, 'NOT_FOUND', 'Exam not found');

    if (!isAdmin) {
      const gIds = await getTeacherAssignedGroupIds(req.authUser.id);
      if (!gIds.includes(exam.group_id)) {
        return sendError(res, 403, 'FORBIDDEN', 'Not assigned to this exam group');
      }
    }

    if (!await enrolled(data.student_id, exam.group_id)) return sendError(res, 403, 'FORBIDDEN', 'Student is not enrolled in this group');
    const marksVal = data.appeared && data.marks_obtained !== undefined && data.marks_obtained !== null
      ? Number(data.marks_obtained)
      : null;

    if (marksVal !== null && (marksVal < 0 || marksVal > exam.max_marks)) {
      return sendError(res, 400, 'INVALID_MARKS', `Marks must be between 0 and ${exam.max_marks}`);
    }

    const existing = await Mark.findOne({ where: { exam_id: exam.id, student_id: data.student_id } });
    const item = existing
      ? await existing.update({ appeared: data.appeared, marks_obtained: marksVal, remarks: data.remarks || null, entered_by: req.authUser.id })
      : await Mark.create({ exam_id: exam.id, student_id: data.student_id, appeared: data.appeared, marks_obtained: marksVal, remarks: data.remarks || null, entered_by: req.authUser.id });

    return res.json({ item, message: 'Marks saved' });
  } catch (err) {
    return next(err);
  }
});

router.post('/marks/import-csv', requireAuth, validateBody(csvMarksSchema), async (req, res, next) => {
  try {
    const isAdmin = hasPermission(req.authUser.roles, 'results:manage');
    const isTeacher = hasPermission(req.authUser.roles, 'results:manage_assigned');
    if (!isAdmin && !isTeacher) {
      return sendError(res, 403, 'FORBIDDEN', 'Missing permission to import marks');
    }

    const exam = await Exam.findByPk(req.validatedBody.exam_id);
    if (!exam) return sendError(res, 404, 'NOT_FOUND', 'Exam not found');

    if (!await teaches(req.authUser, exam.group_id)) return sendError(res, 403, 'FORBIDDEN', 'Not assigned to this group');
    const rows = readCsv(req.validatedBody.csv, ['roll_number', 'marks_obtained']);
    let savedCount = 0;

    await sequelize.transaction(async (t) => {
      const roster = await Student.findAll({
        include: [{ model: Enrollment, as: 'enrollments', where: { group_id: exam.group_id, status: 'active' } }],
        transaction: t,
      });
      const students = new Map(roster.map((s) => [s.roll_number, s]));
      for (const row of rows) {
        const student = students.get(row.roll_number);
        if (!student) throw Object.assign(new Error('Student not enrolled in exam group'), { status: 400, code: 'INVALID_ROSTER' });

        const attendance = (row.appeared || '').toLowerCase();
        if (!['', 'true', 'false', '1', '0'].includes(attendance)) {
          throw Object.assign(new Error('Invalid appeared value'), { status: 400, code: 'INVALID_CSV' });
        }
        const appeared = !['false', '0'].includes(attendance);
        const marksVal = appeared && row.marks_obtained !== '' ? Number(row.marks_obtained) : null;
        if (marksVal !== null && (Number.isNaN(marksVal) || marksVal < 0 || marksVal > exam.max_marks)) {
          throw Object.assign(new Error('Marks outside exam range'), { status: 400, code: 'INVALID_MARKS' });
        }

        const existing = await Mark.findOne({ where: { exam_id: exam.id, student_id: student.id }, transaction: t });
        if (existing) {
          await existing.update({ appeared, marks_obtained: marksVal, remarks: row.remarks || null, entered_by: req.authUser.id }, { transaction: t });
        } else {
          await Mark.create({ exam_id: exam.id, student_id: student.id, appeared, marks_obtained: marksVal, remarks: row.remarks || null, entered_by: req.authUser.id }, { transaction: t });
        }
        savedCount += 1;
      }
    });

    return res.json({ savedCount, message: `Imported marks for ${savedCount} students` });
  } catch (err) {
    return next(err);
  }
});

async function buildReportCardData(studentId, user) {
  const cfg = await getEffectiveConfig();
  const student = await Student.findByPk(studentId, {
    include: [
      { model: User, as: 'user', attributes: ['id', 'name', 'email'] },
      { model: Enrollment, as: 'enrollments', where: { status: 'active' }, required: false, include: [{ model: Group, as: 'group' }] },
    ],
  });
  if (!student) return null;

  const activeEnr = (student.enrollments || [])[0];
  if (!user.roles.includes('admin') && student.user_id !== user.id && (!activeEnr || !await teaches(user, activeEnr.group_id))) {
    throw Object.assign(new Error('Student not assigned'), { status: 403, code: 'FORBIDDEN' });
  }
  const groupId = activeEnr?.group_id;
  const exams = groupId
    ? await Exam.findAll({
        where: { group_id: groupId },
        include: [
          { model: Subject, as: 'subject', attributes: ['id', 'name'] },
          { model: Mark, as: 'marks', where: { student_id: student.id }, required: false },
        ],
        order: [['exam_date', 'ASC']],
      })
    : [];

  let totalObtained = 0;
  let totalMax = 0;

  const items = exams.map((ex) => {
    const m = ex.marks && ex.marks[0];
    const appeared = m ? m.appeared : false;
    const obtained = m && m.marks_obtained !== null ? Number(m.marks_obtained) : null;
    if (appeared && obtained !== null) {
      totalObtained += obtained;
      totalMax += Number(ex.max_marks);
    }
    const grade = appeared && obtained !== null ? computeGradeMetrics(obtained, ex.max_marks, cfg.grading) : null;
    return {
      exam_id: ex.id,
      title: ex.title,
      exam_type: ex.exam_type,
      exam_date: ex.exam_date,
      max_marks: ex.max_marks,
      subjectName: ex.subject?.name || '',
      appeared,
      marks_obtained: obtained,
      remarks: m?.remarks || '',
      gradeDisplay: grade ? grade.display : '—',
      percentage: grade ? grade.percentage : null,
    };
  });

  const summary = computeGradeMetrics(totalObtained, totalMax, cfg.grading);
  return {
    config: cfg,
    student: {
      ...student.toJSON(),
      groupName: activeEnr?.group ? `${activeEnr.group.name}${activeEnr.group.section ? ` - ${activeEnr.group.section}` : ''}` : '',
    },
    summary: { ...summary, totalObtained, totalMax },
    items,
  };
}

router.get('/report-card/:studentId', requireAuth, async (req, res, next) => {
  try {
    const targetStuId = Number(req.params.studentId);
    const isAdmin = hasPermission(req.authUser.roles, 'results:manage');
    const isTeacher = hasPermission(req.authUser.roles, 'results:manage_assigned');

    if (!isAdmin && !isTeacher) {
      const ownStu = await Student.findOne({ where: { user_id: req.authUser.id } });
      if (!ownStu || ownStu.id !== targetStuId) {
        return sendError(res, 403, 'FORBIDDEN', 'Students can only view their own report card');
      }
    }

    const report = await buildReportCardData(targetStuId, req.authUser);
    if (!report) return sendError(res, 404, 'NOT_FOUND', 'Student not found');
    return res.json(report);
  } catch (err) {
    return next(err);
  }
});

router.get('/report-card/:studentId/pdf', requireAuth, async (req, res, next) => {
  try {
    const targetStuId = Number(req.params.studentId);
    const isAdmin = hasPermission(req.authUser.roles, 'results:manage');
    const isTeacher = hasPermission(req.authUser.roles, 'results:manage_assigned');

    if (!isAdmin && !isTeacher) {
      const ownStu = await Student.findOne({ where: { user_id: req.authUser.id } });
      if (!ownStu || ownStu.id !== targetStuId) {
        return sendError(res, 403, 'FORBIDDEN', 'Students can only download their own report card');
      }
    }

    const report = await buildReportCardData(targetStuId, req.authUser);
    if (!report) return sendError(res, 404, 'NOT_FOUND', 'Student not found');
    return streamResultCardPdf(res, report);
  } catch (err) {
    return next(err);
  }
});

router.get('/rank-list/:groupId', requireAuth, async (req, res, next) => {
  try {
    const isAdmin = hasPermission(req.authUser.roles, 'results:manage');
    const isTeacher = hasPermission(req.authUser.roles, 'results:manage_assigned');
    if (!isAdmin && !isTeacher) {
      return sendError(res, 403, 'FORBIDDEN', 'Missing permission to view rank list');
    }

    const groupId = Number(req.params.groupId);
    if (!isAdmin) {
      const gIds = await getTeacherAssignedGroupIds(req.authUser.id);
      if (!gIds.includes(groupId)) {
        return sendError(res, 403, 'FORBIDDEN', 'Not assigned to this group');
      }
    }

    const enrollments = await Enrollment.findAll({
      where: { group_id: groupId, status: 'active' },
      include: [{ model: Student, as: 'student', include: [{ model: User, as: 'user', attributes: ['id', 'name'] }] }],
    });

    const examWhere = { group_id: groupId };
    if (req.query.exam_id) {
      examWhere.id = Number.parseInt(req.query.exam_id, 10);
    }
    const exams = await Exam.findAll({ where: examWhere, include: [{ model: Mark, as: 'marks' }] });
    const cfg = await getEffectiveConfig();

    const indexed = exams.map((exam) => ({
      max: Number(exam.max_marks), marks: new Map(exam.marks.map((m) => [m.student_id, m])),
    }));
    const rawEntries = enrollments.map((enr) => {
      let totalObtained = 0;
      let totalMax = 0;
      for (const exam of indexed) {
        const m = exam.marks.get(enr.student_id);
        if (m?.appeared && m.marks_obtained !== null) {
          totalMax += exam.max;
          totalObtained += Number(m.marks_obtained);
        }
      }
      const metrics = computeGradeMetrics(totalObtained, totalMax, cfg.grading);
      return {
        student_id: enr.student_id,
        student_name: enr.student?.user?.name || '',
        roll_number: enr.student?.roll_number || '',
        totalObtained,
        totalMax,
        ...metrics,
      };
    });

    return res.json({ items: computeRankList(rawEntries) });
  } catch (err) {
    return next(err);
  }
});

registerEdit(router, '/exams/:id', Exam, examSchema.pick({ title: true, exam_type: true, exam_date: true, max_marks: true })
  .extend({ exam_date: z.iso.date() }), {
  permission: ['results:manage', 'results:manage_assigned'],
  owns: (user, row) => teaches(user, row.group_id),
  async prepare(row, fields, transaction) {
    if (fields.max_marks !== row.max_marks) {
      checkEdit(!await Mark.count({ where: { exam_id: row.id }, transaction }), 'Maximum marks are locked after marks entry');
    }
  },
});

module.exports = router;
