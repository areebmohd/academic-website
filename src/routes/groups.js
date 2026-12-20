const { registerEdit, checkEdit } = require('../middleware/edit');
const express = require('express');
const { Op } = require('sequelize');
const { z } = require('zod');
const { Group, Subject, GroupSubject, TeacherAssignment, User, Role } = require('../db/models');
const { requireAuth, requirePermission } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const { hasPermission } = require('../auth/permissions');
const { getPagination, getTeacherAssignedGroupIds } = require('../utils/pagination');
const { sendError } = require('../utils/errors');

const router = express.Router();

const groupSchema = z.object({
  name: z.string().trim().min(1).max(120),
  section: z.string().trim().max(60).optional().default(''),
  academic_session: z.string().trim().min(2).max(64).default('2026-27'),
  is_archived: z.boolean().optional(),
});

const linkSubjectSchema = z.object({
  subject_id: z.coerce.number().int().positive(),
});

const assignTeacherSchema = z.object({
  teacher_id: z.coerce.number().int().positive(),
  subject_id: z.coerce.number().int().positive(),
});

router.get('/', requireAuth, requirePermission('groups:read'), async (req, res, next) => {
  try {
    const { page, limit, offset } = getPagination(req.query);
    const search = (req.query.search || '').trim();
    const showArchived = req.query.archived === 'true';

    const where = { is_archived: showArchived };
    if (search) {
      where[Op.or] = [
        { name: { [Op.like]: `%${search}%` } },
        { section: { [Op.like]: `%${search}%` } },
      ];
    }

    // Teacher scoping: only show groups assigned to this teacher unless they have groups:manage
    if (!hasPermission(req.authUser.roles, 'groups:manage')) {
      const assignedIds = await getTeacherAssignedGroupIds(req.authUser.id);
      if (assignedIds.length === 0) {
        return res.json({ items: [], pagination: { page, limit, total: 0 } });
      }
      where.id = { [Op.in]: assignedIds };
    }

    const { rows, count } = await Group.findAndCountAll({
      where,
      include: [
        { model: Subject, as: 'subjects', through: { attributes: [] } },
        {
          model: TeacherAssignment,
          as: 'teacherAssignments',
          include: [
            { model: User, as: 'teacher', attributes: ['id', 'name', 'email'] },
            { model: Subject, as: 'subject', attributes: ['id', 'name', 'code'] },
          ],
        },
      ],
      order: [['id', 'DESC']],
      limit,
      offset,
      distinct: true,
    });

    return res.json({
      items: rows,
      pagination: { page, limit, total: count },
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/', requireAuth, requirePermission('groups:manage'), validateBody(groupSchema), async (req, res, next) => {
  try {
    const group = await Group.create(req.validatedBody);
    return res.status(201).json({ item: group, message: 'Group created' });
  } catch (err) {
    return next(err);
  }
});

router.put('/:id', requireAuth, requirePermission('groups:manage'), validateBody(z.object({
  name: groupSchema.shape.name.optional(),
  section: z.string().trim().max(60).optional(),
  academic_session: z.string().trim().min(2).max(64).optional(),
  is_archived: z.boolean().optional(),
})), async (req, res, next) => {
  try {
    const group = await Group.findByPk(req.params.id);
    if (!group) return sendError(res, 404, 'NOT_FOUND', 'Group not found');
    await group.update(req.validatedBody);
    return res.json({ item: group, message: 'Group updated' });
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/subjects', requireAuth, requirePermission('subjects:manage'), validateBody(linkSubjectSchema), async (req, res, next) => {
  try {
    const group = await Group.findByPk(req.params.id);
    if (!group) return sendError(res, 404, 'NOT_FOUND', 'Group not found');

    const subject = await Subject.findByPk(req.validatedBody.subject_id);
    if (!subject) return sendError(res, 404, 'NOT_FOUND', 'Subject not found');

    await GroupSubject.findOrCreate({
      where: { group_id: group.id, subject_id: subject.id },
      defaults: { group_id: group.id, subject_id: subject.id },
    });

    return res.status(201).json({ message: 'Subject linked to group' });
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/assign-teacher', requireAuth, requirePermission('groups:manage'), validateBody(assignTeacherSchema), async (req, res, next) => {
  try {
    const group = await Group.findByPk(req.params.id);
    if (!group) return sendError(res, 404, 'NOT_FOUND', 'Group not found');

    const subject = await Subject.findByPk(req.validatedBody.subject_id);
    if (!subject) return sendError(res, 404, 'NOT_FOUND', 'Subject not found');

    const teacher = await User.findByPk(req.validatedBody.teacher_id, {
      include: [{ model: Role, as: 'roles', where: { name: 'teacher' }, required: true }],
    });
    if (!teacher) return sendError(res, 404, 'NOT_FOUND', 'Teacher not found');

    await GroupSubject.findOrCreate({
      where: { group_id: group.id, subject_id: subject.id },
      defaults: { group_id: group.id, subject_id: subject.id },
    });

    const [assignment] = await TeacherAssignment.findOrCreate({
      where: { teacher_id: teacher.id, group_id: group.id, subject_id: subject.id },
      defaults: { teacher_id: teacher.id, group_id: group.id, subject_id: subject.id },
    });

    return res.status(201).json({ item: assignment, message: 'Teacher assigned' });
  } catch (err) {
    return next(err);
  }
});

router.delete('/:id/assignments/:assignmentId', requireAuth, requirePermission('groups:manage'), async (req, res, next) => {
  try {
    const deleted = await TeacherAssignment.destroy({
      where: { id: req.params.assignmentId, group_id: req.params.id },
    });
    if (!deleted) return sendError(res, 404, 'NOT_FOUND', 'Assignment not found');
    return res.json({ message: 'Assignment removed' });
  } catch (err) {
    return next(err);
  }
});

registerEdit(router, '/teachers/:id', TeacherAssignment, assignTeacherSchema.pick({ teacher_id: true }), {
  permission: 'groups:manage',
  async prepare(row, fields, transaction) {
    const teacher = await User.findByPk(fields.teacher_id, {
      include: [{ model: Role, as: 'roles', where: { name: 'teacher' }, required: true }], transaction,
    });
    checkEdit(teacher?.is_active, 'Choose an active teacher');
  },
});

module.exports = router;
