const { today } = require('../utils/date');
const express = require('express');
const { Op } = require('sequelize');
const { z } = require('zod');
const {
  SyllabusTopic,
  Group,
  Subject,
  User,
  Student,
  Enrollment,
  TeacherAssignment,
} = require('../db/models');
const { requireAuth, requirePermission } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const { hasPermission } = require('../auth/permissions');
const { logActivity } = require('../utils/activityLogger');
const { sendError } = require('../utils/errors');

const router = express.Router();

const createSchema = z.object({
  group_id: z.coerce.number().int().positive(),
  subject_id: z.coerce.number().int().positive(),
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(1000).optional().default(''),
  unit_order: z.coerce.number().int().min(1).max(999).optional().default(1),
});

const updateSchema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  description: z.string().trim().max(1000).optional(),
  unit_order: z.coerce.number().int().min(1).max(999).optional(),
  status: z.enum(['pending', 'in_progress', 'completed']).optional(),
  completed_date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Completed date must be YYYY-MM-DD')
    .nullable()
    .optional(),
});

function isAdminUser(roles) {
  return hasPermission(roles, 'groups:manage') || hasPermission(roles, 'users:manage');
}

async function getTeacherAssignments(teacherId) {
  return TeacherAssignment.findAll({
    where: { teacher_id: teacherId },
    attributes: ['group_id', 'subject_id'],
  });
}

function buildSummary(items) {
  const total = items.length;
  let completed = 0;
  let in_progress = 0;
  let pending = 0;
  for (const item of items) {
    if (item.status === 'completed') completed += 1;
    else if (item.status === 'in_progress') in_progress += 1;
    else pending += 1;
  }
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
  return { total, completed, in_progress, pending, percent };
}

router.get('/', requireAuth, requirePermission('syllabus:read'), async (req, res, next) => {
  try {
    const admin = isAdminUser(req.authUser.roles);
    const teacher = !admin && hasPermission(req.authUser.roles, 'syllabus:manage');
    const groupId = req.query.group_id ? Number.parseInt(req.query.group_id, 10) : null;
    const subjectId = req.query.subject_id ? Number.parseInt(req.query.subject_id, 10) : null;

    const where = {};
    if (groupId) where.group_id = groupId;
    if (subjectId) where.subject_id = subjectId;

    if (!admin && teacher) {
      const pairs = await getTeacherAssignments(req.authUser.id);
      if (pairs.length === 0) {
        return res.json({ items: [], summary: buildSummary([]) });
      }
      const matching = pairs.filter(
        (p) => (!groupId || p.group_id === groupId) && (!subjectId || p.subject_id === subjectId)
      );
      if (matching.length === 0) {
        return res.json({ items: [], summary: buildSummary([]) });
      }
      where[Op.or] = matching.map((p) => ({ group_id: p.group_id, subject_id: p.subject_id }));
    } else if (!admin) {
      const stu = await Student.findOne({ where: { user_id: req.authUser.id } });
      if (!stu) return res.json({ items: [], summary: buildSummary([]) });
      const enr = await Enrollment.findOne({ where: { student_id: stu.id, status: 'active' } });
      if (!enr) return res.json({ items: [], summary: buildSummary([]) });
      if (groupId && groupId !== enr.group_id) {
        return res.json({ items: [], summary: buildSummary([]) });
      }
      where.group_id = enr.group_id;
    }

    const items = await SyllabusTopic.findAll({
      where,
      include: [
        { model: Group, as: 'group', attributes: ['id', 'name', 'section'] },
        { model: Subject, as: 'subject', attributes: ['id', 'name', 'code'] },
        { model: User, as: 'updater', attributes: ['id', 'name'] },
      ],
      order: [
        ['group_id', 'ASC'],
        ['subject_id', 'ASC'],
        ['unit_order', 'ASC'],
        ['id', 'ASC'],
      ],
    });

    return res.json({ items, summary: buildSummary(items) });
  } catch (err) {
    return next(err);
  }
});

router.post('/', requireAuth, requirePermission('syllabus:manage'), validateBody(createSchema), async (req, res, next) => {
  try {
    const { group_id, subject_id, title, description, unit_order } = req.validatedBody;
    const admin = isAdminUser(req.authUser.roles);
    if (!admin) {
      const assigned = await TeacherAssignment.findOne({
        where: { teacher_id: req.authUser.id, group_id, subject_id },
      });
      if (!assigned) {
        return sendError(res, 403, 'FORBIDDEN', 'You can only manage syllabus for your assigned groups and subjects');
      }
    }

    const [group, subject] = await Promise.all([Group.findByPk(group_id), Subject.findByPk(subject_id)]);
    if (!group || !subject) {
      return sendError(res, 404, 'NOT_FOUND', 'Group or subject not found');
    }

    const item = await SyllabusTopic.create({
      group_id,
      subject_id,
      title,
      description: description || null,
      unit_order,
      status: 'pending',
      updated_by: req.authUser.id,
    });

    await logActivity({
      userId: req.authUser.id,
      action: 'CREATE',
      entityType: 'SyllabusTopic',
      entityId: item.id,
      details: { group_id, subject_id, title, unit_order },
    });

    return res.status(201).json({ item, message: 'Topic added to syllabus' });
  } catch (err) {
    return next(err);
  }
});

router.put('/:id', requireAuth, requirePermission('syllabus:manage'), validateBody(updateSchema), async (req, res, next) => {
  try {
    const item = await SyllabusTopic.findByPk(req.params.id);
    if (!item) return sendError(res, 404, 'NOT_FOUND', 'Syllabus topic not found');

    const admin = isAdminUser(req.authUser.roles);
    if (!admin) {
      const assigned = await TeacherAssignment.findOne({
        where: { teacher_id: req.authUser.id, group_id: item.group_id, subject_id: item.subject_id },
      });
      if (!assigned) {
        return sendError(res, 403, 'FORBIDDEN', 'You can only update syllabus for your assigned groups and subjects');
      }
    }

    const data = req.validatedBody;
    const updates = { updated_by: req.authUser.id };
    if (data.title !== undefined) updates.title = data.title;
    if (data.description !== undefined) updates.description = data.description || null;
    if (data.unit_order !== undefined) updates.unit_order = data.unit_order;
    if (data.status !== undefined) {
      updates.status = data.status;
      if (data.status === 'completed') {
        updates.completed_date = data.completed_date || item.completed_date || today();
      } else {
        updates.completed_date = null;
      }
    } else if (data.completed_date !== undefined) {
      updates.completed_date = data.completed_date;
    }

    await item.update(updates);

    await logActivity({
      userId: req.authUser.id,
      action: 'UPDATE',
      entityType: 'SyllabusTopic',
      entityId: item.id,
      details: updates,
    });

    return res.json({ item, message: 'Syllabus topic updated' });
  } catch (err) {
    return next(err);
  }
});

router.delete('/:id', requireAuth, requirePermission('syllabus:manage'), async (req, res, next) => {
  try {
    const item = await SyllabusTopic.findByPk(req.params.id);
    if (!item) return sendError(res, 404, 'NOT_FOUND', 'Syllabus topic not found');

    const admin = isAdminUser(req.authUser.roles);
    if (!admin) {
      const assigned = await TeacherAssignment.findOne({
        where: { teacher_id: req.authUser.id, group_id: item.group_id, subject_id: item.subject_id },
      });
      if (!assigned) {
        return sendError(res, 403, 'FORBIDDEN', 'You can only delete syllabus for your assigned groups and subjects');
      }
    }

    await item.destroy();

    await logActivity({
      userId: req.authUser.id,
      action: 'DELETE',
      entityType: 'SyllabusTopic',
      entityId: item.id,
      details: { title: item.title, group_id: item.group_id, subject_id: item.subject_id },
    });

    return res.json({ message: 'Syllabus topic removed' });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
