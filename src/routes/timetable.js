const express = require('express');
const { Op } = require('sequelize');
const { z } = require('zod');
const { sequelize, TimetableSlot, Group, Subject, User, Student, Enrollment } = require('../db/models');
const { requireAuth, requirePermission } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const { hasPermission } = require('../auth/permissions');
const { getTeacherAssignedGroupIds } = require('../utils/pagination');
const { AppError, sendError } = require('../utils/errors');

const router = express.Router();

function interval(period) {
  const times = period.split('-').map((text) => {
    const match = text.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
    if (!match) return NaN;
    const hour = Number(match[1]);
    const minute = Number(match[2]);
    if (minute > 59 || (match[3] ? hour < 1 || hour > 12 : hour > 23)) return NaN;
    return 60 * (match[3] ? hour % 12 + (match[3].toUpperCase() === 'PM' ? 12 : 0) : hour) + minute;
  });
  return times.length === 2 && times[0] < times[1] ? times : null;
}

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

async function saveSlot(req, res, next) {
  try {
    const data = req.validatedBody;
    const range = interval(data.period_time);
    if (!range) return sendError(res, 400, 'INVALID_PERIOD', 'Enter a valid start and end time');
    const item = await sequelize.transaction({ type: 'IMMEDIATE' }, async (transaction) => {
      if (sequelize.getDialect() === 'postgres') {
        await sequelize.query('LOCK TABLE timetable_slots IN SHARE ROW EXCLUSIVE MODE', { transaction });
      }
      const current = req.params.id ? await TimetableSlot.findByPk(req.params.id, { transaction }) : null;
      if (req.params.id && !current) throw new AppError(404, 'NOT_FOUND', 'Timetable slot not found');
      const slots = await TimetableSlot.findAll({ where: { day_of_week: data.day_of_week }, transaction });
      const clash = slots.some((slot) => {
        if (slot.id === current?.id) return false;
        const other = interval(slot.period_time);
        const shared = slot.group_id === data.group_id || (data.teacher_id && slot.teacher_id === data.teacher_id)
          || (data.room && slot.room?.trim().toLowerCase() === data.room.toLowerCase());
        return shared && other && range[0] < other[1] && other[0] < range[1];
      });
      if (clash) throw Object.assign(new Error('Group, teacher or room already scheduled for this time'), {
        status: 409, code: 'SLOT_CONFLICT',
      });
      return current ? current.update(data, { transaction }) : TimetableSlot.create(data, { transaction });
    });
    return res.status(req.params.id ? 200 : 201).json({ item, message: req.params.id ? 'Timetable slot updated' : 'Timetable slot created' });
  } catch (err) {
    return next(err);
  }
}

router.post('/', requireAuth, requirePermission('timetable:manage'), validateBody(slotSchema), saveSlot);
router.put('/:id', requireAuth, requirePermission('timetable:manage'), validateBody(slotSchema), saveSlot);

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
