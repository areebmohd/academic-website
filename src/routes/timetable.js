const express = require('express');
const { Op } = require('sequelize');
const { z } = require('zod');
const { TimetableSlot, Group, Subject, User, Student, Enrollment } = require('../db/models');
const { requireAuth, requirePermission } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const { hasPermission } = require('../auth/permissions');
const { getTeacherAssignedGroupIds } = require('../utils/pagination');
const { sendError } = require('../utils/errors');

const router = express.Router();

const slotSchema = z.object({
  group_id: z.coerce.number().int().positive(),
  subject_id: z.coerce.number().int().positive(),
  teacher_id: z.coerce.number().int().positive().nullable().optional(),
  day_of_week: z.enum(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']),
  period_time: z.string().trim().min(2).max(60),
  room: z.string().trim().max(40).optional().default(''),
});

router.get('/', requireAuth, requirePermission('timetable:read'), async (req, res, next) => {
  try {
    const where = {};
    if (req.query.group_id) {
      where.group_id = Number(req.query.group_id);
    }

    if (!hasPermission(req.authUser.roles, 'timetable:manage')) {
      if (req.authUser.roles.includes('teacher')) {
        const groupIds = await getTeacherAssignedGroupIds(req.authUser.id);
        if (groupIds.length === 0) return res.json({ items: [] });
        where.group_id = { [Op.in]: groupIds };
      } else if (req.authUser.roles.includes('student')) {
        const student = await Student.findOne({ where: { user_id: req.authUser.id } });
        if (!student) return res.json({ items: [] });
        const activeEnrollments = await Enrollment.findAll({
          where: { student_id: student.id, status: 'active' },
          attributes: ['group_id'],
        });
        const stuGroupIds = activeEnrollments.map((e) => e.group_id);
        if (stuGroupIds.length === 0) return res.json({ items: [] });
        where.group_id = { [Op.in]: stuGroupIds };
      }
    }

    const items = await TimetableSlot.findAll({
      where,
      include: [
        { model: Group, as: 'group', attributes: ['id', 'name', 'section'] },
        { model: Subject, as: 'subject', attributes: ['id', 'name', 'code'] },
        { model: User, as: 'teacher', attributes: ['id', 'name'] },
      ],
      order: [['group_id', 'ASC'], ['period_time', 'ASC']],
    });

    return res.json({ items });
  } catch (err) {
    return next(err);
  }
});

router.post('/', requireAuth, requirePermission('timetable:manage'), validateBody(slotSchema), async (req, res, next) => {
  try {
    const item = await TimetableSlot.create(req.validatedBody);
    return res.status(201).json({ item, message: 'Timetable slot created' });
  } catch (err) {
    return next(err);
  }
});

router.delete('/:id', requireAuth, requirePermission('timetable:manage'), async (req, res, next) => {
  try {
    const deleted = await TimetableSlot.destroy({ where: { id: req.params.id } });
    if (!deleted) return sendError(res, 404, 'NOT_FOUND', 'Timetable slot not found');
    return res.json({ message: 'Timetable slot deleted' });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
