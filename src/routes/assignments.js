const { registerEdit, checkEdit } = require('../middleware/edit');
const { teaches } = require('../auth/scope');
const express = require('express');
const { Op } = require('sequelize');
const { z } = require('zod');
const { Assignment, Submission, Student, Enrollment, Group, Subject, User } = require('../db/models');
const { requireAuth, requirePermission, requireFeature } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const { hasPermission } = require('../auth/permissions');
const { createDocUpload } = require('../utils/upload');
const { getPagination, getTeacherAssignedGroupIds } = require('../utils/pagination');
const { sendError } = require('../utils/errors');

const router = express.Router();
router.use(requireFeature('assignments'));

const upload = createDocUpload(10);

const assignmentSchema = z.object({
  group_id: z.coerce.number().int().positive(),
  subject_id: z.coerce.number().int().positive(),
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().optional().default(''),
  deadline: z.string().trim().min(4).max(30),
  max_marks: z.coerce.number().int().min(1).max(1000).default(100),
});

const gradeSchema = z.object({
  marks_obtained: z.coerce.number().min(0),
  feedback: z.string().trim().max(1000).optional().default(''),
});

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const { page, limit, offset } = getPagination(req.query);
    const isAdmin = hasPermission(req.authUser.roles, 'users:manage');
    const isTeacher = hasPermission(req.authUser.roles, 'assignments:manage');
    const where = {};
    let studentId;

    if (!isAdmin) {
      if (isTeacher) {
        const gIds = await getTeacherAssignedGroupIds(req.authUser.id);
        if (gIds.length === 0) return res.json({ items: [], pagination: { page, limit, total: 0 } });
        where.group_id = { [Op.in]: gIds };
      } else {
        const stu = await Student.findOne({ where: { user_id: req.authUser.id } });
        if (!stu) return res.json({ items: [], pagination: { page, limit, total: 0 } });
        studentId = stu.id;
        const enrs = await Enrollment.findAll({ where: { student_id: stu.id, status: 'active' } });
        const gIds = enrs.map((e) => e.group_id);
        if (gIds.length === 0) return res.json({ items: [], pagination: { page, limit, total: 0 } });
        where.group_id = { [Op.in]: gIds };
      }
    }

    const { rows, count } = await Assignment.findAndCountAll({
      where,
      include: [
        { model: Group, as: 'group', attributes: ['id', 'name', 'section'] },
        { model: Subject, as: 'subject', attributes: ['id', 'name'] },
        { model: User, as: 'author', attributes: ['id', 'name'] },
      ],
      order: [['id', 'DESC']],
      limit,
      offset,
    });

    if (studentId && rows.length) {
      const submissions = await Submission.findAll({
        where: { assignment_id: rows.map((a) => a.id), student_id: studentId },
      });
      const byAssignment = new Map(submissions.map((s) => [s.assignment_id, s]));
      for (const row of rows) row.setDataValue('my_submission', byAssignment.get(row.id) || null);
    }
    return res.json({ items: rows, pagination: { page, limit, total: count } });
  } catch (err) {
    return next(err);
  }
});

router.post('/', requireAuth, requirePermission('assignments:manage'), validateBody(assignmentSchema), async (req, res, next) => {
  try {
    const data = req.validatedBody;
    const isAdmin = hasPermission(req.authUser.roles, 'users:manage');
    if (!isAdmin) {
      const gIds = await getTeacherAssignedGroupIds(req.authUser.id);
      if (!gIds.includes(data.group_id)) {
        return sendError(res, 403, 'FORBIDDEN', 'You can only create assignments for assigned groups');
      }
    }

    const item = await Assignment.create({ ...data, created_by: req.authUser.id });
    return res.status(201).json({ item, message: 'Assignment created' });
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/submit', requireAuth, requirePermission('assignments:submit'), upload.single('file'), async (req, res, next) => {
  try {
    const assignment = await Assignment.findByPk(req.params.id);
    if (!assignment) return sendError(res, 404, 'NOT_FOUND', 'Assignment not found');

    const stu = await Student.findOne({ where: { user_id: req.authUser.id } });
    if (!stu) return sendError(res, 403, 'FORBIDDEN', 'Student profile not found');

    const enr = await Enrollment.findOne({ where: { student_id: stu.id, group_id: assignment.group_id, status: 'active' } });
    if (!enr) return sendError(res, 403, 'FORBIDDEN', 'You are not enrolled in this group');

    const filePath = req.file ? `/uploads/${req.file.filename}` : null;
    const contentText = req.body?.content_text ? String(req.body.content_text).trim() : null;
    const existing = await Submission.findOne({ where: { assignment_id: assignment.id, student_id: stu.id } });
    if (!filePath && !contentText && !existing?.file_path) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Provide submission text or file');
    }

    let item;
    if (existing) {
      const [changed] = await Submission.update({
        content_text: contentText, file_path: filePath || existing.file_path, submitted_at: new Date(),
      }, { where: { id: existing.id, marks_obtained: null } });
      if (!changed) return sendError(res, 409, 'GRADED', 'Graded work cannot be replaced');
      item = await existing.reload();
    } else {
      item = await Submission.create({ assignment_id: assignment.id, student_id: stu.id, content_text: contentText, file_path: filePath });
    }

    return res.status(201).json({ item, message: 'Assignment submitted' });
  } catch (err) {
    return next(err);
  }
});

router.get('/:id/submissions', requireAuth, async (req, res, next) => {
  try {
    const assignment = await Assignment.findByPk(req.params.id);
    if (!assignment) return sendError(res, 404, 'NOT_FOUND', 'Assignment not found');

    if (hasPermission(req.authUser.roles, 'assignments:manage')) {
      if (!await teaches(req.authUser, assignment.group_id)) return sendError(res, 403, 'FORBIDDEN', 'Not assigned to this group');
      const items = await Submission.findAll({
        where: { assignment_id: assignment.id },
        include: [{ model: Student, as: 'student', include: [{ model: User, as: 'user', attributes: ['id', 'name'] }] }],
      });
      return res.json({ items });
    }

    const stu = await Student.findOne({ where: { user_id: req.authUser.id } });
    if (!stu) return res.json({ items: [] });
    const items = await Submission.findAll({ where: { assignment_id: assignment.id, student_id: stu.id } });
    return res.json({ items });
  } catch (err) {
    return next(err);
  }
});

router.put('/submissions/:subId/grade', requireAuth, requirePermission('assignments:manage'), validateBody(gradeSchema), async (req, res, next) => {
  try {
    const sub = await Submission.findByPk(req.params.subId, { include: [{ model: Assignment, as: 'assignment' }] });
    if (!sub) return sendError(res, 404, 'NOT_FOUND', 'Submission not found');

    if (!await teaches(req.authUser, sub.assignment.group_id)) return sendError(res, 403, 'FORBIDDEN', 'Not assigned to this group');
    if (req.validatedBody.marks_obtained > (sub.assignment?.max_marks || 100)) {
      return sendError(res, 400, 'INVALID_MARKS', 'Marks exceed assignment maximum');
    }

    await sub.update({
      marks_obtained: req.validatedBody.marks_obtained,
      feedback: req.validatedBody.feedback,
    });
    return res.json({ item: sub, message: 'Submission graded' });
  } catch (err) {
    return next(err);
  }
});

registerEdit(router, '/:id', Assignment, assignmentSchema.pick({ title: true, description: true, deadline: true, max_marks: true })
  .extend({ deadline: z.iso.date() }), {
  permission: 'assignments:manage',
  owns: (user, row) => teaches(user, row.group_id),
  async prepare(row, fields, transaction) {
    if (fields.max_marks !== row.max_marks) {
      checkEdit(!await Submission.count({ where: { assignment_id: row.id }, transaction }),
        'Maximum marks are locked after the first submission');
    }
  },
});

module.exports = router;
