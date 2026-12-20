const { registerEdit, checkEdit } = require('../middleware/edit');
const { teaches } = require('../auth/scope');
const express = require('express');
const { Op } = require('sequelize');
const { z } = require('zod');
const {
  sequelize,
  PtmSlot,
  User,
  Group,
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
  slot_date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  start_time: z.string().trim().min(2).max(24),
  end_time: z.string().trim().min(2).max(24),
  slot_type: z.enum(['ptm', 'doubt']).optional().default('doubt'),
  title: z.string().trim().min(2).max(160),
  group_id: z.coerce.number().int().positive().nullable().optional(),
  teacher_id: z.coerce.number().int().positive().optional(),
  meeting_mode: z.enum(['in_person', 'online']).optional().default('in_person'),
  meeting_link: z.string().trim().max(500).optional().default(''),
});

const bookSchema = z.object({
  booking_note: z.string().trim().max(500).optional().default(''),
});

const statusSchema = z.object({
  status: z.enum(['completed', 'cancelled', 'open']),
});

function isAdminUser(roles) {
  return hasPermission(roles, 'users:manage');
}

router.get('/', requireAuth, requirePermission('ptm:read'), async (req, res, next) => {
  try {
    const admin = isAdminUser(req.authUser.roles);
    const teacher = !admin && hasPermission(req.authUser.roles, 'ptm:manage');

    const where = {};
    if (req.query.slot_type && ['ptm', 'doubt'].includes(String(req.query.slot_type))) {
      where.slot_type = String(req.query.slot_type);
    }
    if (teacher) {
      where.teacher_id = req.authUser.id;
    } else if (!admin) {
      const stu = await Student.findOne({ where: { user_id: req.authUser.id } });
      if (!stu) return res.json({ items: [] });
      const enr = await Enrollment.findOne({ where: { student_id: stu.id, status: 'active' } });
      const assignedTeachers = enr
        ? await TeacherAssignment.findAll({ where: { group_id: enr.group_id }, attributes: ['teacher_id'] })
        : [];
      const teacherIds = [...new Set(assignedTeachers.map((t) => t.teacher_id))];

      const openOrConditions = [];
      if (enr) {
        openOrConditions.push({ status: 'open', group_id: enr.group_id });
        if (teacherIds.length > 0) {
          openOrConditions.push({ status: 'open', group_id: null, teacher_id: { [Op.in]: teacherIds } });
        } else {
          openOrConditions.push({ status: 'open', group_id: null });
        }
      } else {
        openOrConditions.push({ status: 'open', group_id: null });
      }
      where[Op.or] = [{ booked_by_student_id: stu.id }, ...openOrConditions];
    }

    const items = await PtmSlot.findAll({
      where,
      include: [
        { model: User, as: 'teacher', attributes: ['id', 'name', 'email'] },
        { model: Group, as: 'group', attributes: ['id', 'name', 'section'] },
        {
          model: Student,
          as: 'bookedStudent',
          attributes: ['id', 'roll_number'],
          include: [{ model: User, as: 'user', attributes: ['id', 'name', 'email'] }],
        },
      ],
      order: [
        ['slot_date', 'ASC'],
        ['start_time', 'ASC'],
        ['id', 'ASC'],
      ],
      limit: 200,
    });

    return res.json({ items });
  } catch (err) {
    return next(err);
  }
});

router.post('/', requireAuth, requirePermission('ptm:manage'), validateBody(createSchema), async (req, res, next) => {
  try {
    const admin = isAdminUser(req.authUser.roles);
    const data = req.validatedBody;
    const teacherId = admin && data.teacher_id ? data.teacher_id : req.authUser.id;

    if (data.group_id) {
      if (!await teaches(req.authUser, data.group_id)) return sendError(res, 403, 'FORBIDDEN', 'Not assigned to this group');
      const grp = await Group.findByPk(data.group_id);
      if (!grp) return sendError(res, 404, 'NOT_FOUND', 'Group not found');
    }

    const item = await PtmSlot.create({
      teacher_id: teacherId,
      group_id: data.group_id || null,
      slot_date: data.slot_date,
      start_time: data.start_time,
      end_time: data.end_time,
      slot_type: data.slot_type,
      title: data.title,
      meeting_mode: data.meeting_mode,
      meeting_link: data.meeting_link || null,
      status: 'open',
    });

    await logActivity({
      userId: req.authUser.id,
      action: 'CREATE',
      entityType: 'PtmSlot',
      entityId: item.id,
      details: { slot_date: item.slot_date, start_time: item.start_time, title: item.title },
    });

    return res.status(201).json({ item, message: 'PTM / Doubt slot created' });
  } catch (err) {
    return next(err);
  }
});

router.put('/:id/book', requireAuth, requirePermission('ptm:book'), validateBody(bookSchema), async (req, res, next) => {
  try {
    const stu = await Student.findOne({ where: { user_id: req.authUser.id } });
    if (!stu) return sendError(res, 404, 'NOT_FOUND', 'Student profile not found');

    const enr = await Enrollment.findOne({ where: { student_id: stu.id, status: 'active' } });
    let updatedSlot = null;

    await sequelize.transaction({ type: 'IMMEDIATE' }, async (t) => {
      const slot = await PtmSlot.findByPk(req.params.id, { transaction: t, lock: t.LOCK.UPDATE });
      if (!slot) {
        const err = new Error('Slot not found');
        err.statusCode = 404;
        err.code = 'NOT_FOUND';
        throw err;
      }
      if (slot.status !== 'open') {
        const err = new Error(`Slot is already ${slot.status}`);
        err.statusCode = 409;
        err.code = 'SLOT_UNAVAILABLE';
        throw err;
      }
      if (slot.group_id && (!enr || enr.group_id !== slot.group_id)) {
        const err = new Error('This slot is restricted to another group');
        err.statusCode = 403;
        err.code = 'FORBIDDEN';
        throw err;
      }

      if (!slot.group_id && enr) {
        const assignments = await TeacherAssignment.findAll({ where: { group_id: enr.group_id }, transaction: t });
        if (assignments.length && !assignments.some((a) => a.teacher_id === slot.teacher_id)) {
          throw Object.assign(new Error('Teacher not assigned'), { statusCode: 403, code: 'FORBIDDEN' });
        }
      }
      updatedSlot = await slot.update(
        {
          status: 'booked',
          booked_by_student_id: stu.id,
          booking_note: req.validatedBody.booking_note || null,
          booked_at: new Date(),
        },
        { transaction: t }
      );
    });

    await logActivity({
      userId: req.authUser.id,
      action: 'BOOK',
      entityType: 'PtmSlot',
      entityId: updatedSlot.id,
      details: { student_id: stu.id },
    });

    return res.json({ item: updatedSlot, message: 'Slot booked successfully' });
  } catch (err) {
    if (err.statusCode) {
      return sendError(res, err.statusCode, err.code || 'ERROR', err.message);
    }
    return next(err);
  }
});

router.put('/:id/cancel', requireAuth, async (req, res, next) => {
  try {
    const slot = await PtmSlot.findByPk(req.params.id);
    if (!slot) return sendError(res, 404, 'NOT_FOUND', 'Slot not found');

    const admin = isAdminUser(req.authUser.roles);
    const canManage = hasPermission(req.authUser.roles, 'ptm:manage');

    if (admin || (canManage && slot.teacher_id === req.authUser.id)) {
      await slot.update({ status: 'cancelled' });
      await logActivity({
        userId: req.authUser.id,
        action: 'CANCEL',
        entityType: 'PtmSlot',
        entityId: slot.id,
        details: { by: 'staff' },
      });
      return res.json({ item: slot, message: 'Slot cancelled' });
    }

    if (hasPermission(req.authUser.roles, 'ptm:book')) {
      const stu = await Student.findOne({ where: { user_id: req.authUser.id } });
      if (!stu || slot.booked_by_student_id !== stu.id) {
        return sendError(res, 403, 'FORBIDDEN', 'You can only cancel your own booking');
      }
      const [changed] = await PtmSlot.update({
        status: 'open',
        booked_by_student_id: null,
        booking_note: null,
        booked_at: null,
      }, { where: { id: slot.id, status: 'booked', booked_by_student_id: stu.id } });
      if (!changed) return sendError(res, 409, 'SLOT_UNAVAILABLE', 'Booking is no longer active');
      await slot.reload();
      await logActivity({
        userId: req.authUser.id,
        action: 'CANCEL_BOOKING',
        entityType: 'PtmSlot',
        entityId: slot.id,
        details: { student_id: stu.id },
      });
      return res.json({ item: slot, message: 'Booking cancelled and slot reopened' });
    }

    return sendError(res, 403, 'FORBIDDEN', 'Missing permission to cancel slot');
  } catch (err) {
    return next(err);
  }
});

router.put('/:id/status', requireAuth, requirePermission('ptm:manage'), validateBody(statusSchema), async (req, res, next) => {
  try {
    const slot = await PtmSlot.findByPk(req.params.id);
    if (!slot) return sendError(res, 404, 'NOT_FOUND', 'Slot not found');

    const admin = isAdminUser(req.authUser.roles);
    if (!admin && slot.teacher_id !== req.authUser.id) {
      return sendError(res, 403, 'FORBIDDEN', 'You can only update your own slots');
    }

    const nextStatus = req.validatedBody.status;
    const updates = { status: nextStatus };
    if (nextStatus === 'open') {
      updates.booked_by_student_id = null;
      updates.booking_note = null;
      updates.booked_at = null;
    }

    await slot.update(updates);
    await logActivity({
      userId: req.authUser.id,
      action: 'UPDATE',
      entityType: 'PtmSlot',
      entityId: slot.id,
      details: { status: nextStatus },
    });

    return res.json({ item: slot, message: 'Slot status updated' });
  } catch (err) {
    return next(err);
  }
});

router.delete('/:id', requireAuth, requirePermission('ptm:manage'), async (req, res, next) => {
  try {
    const slot = await PtmSlot.findByPk(req.params.id);
    if (!slot) return sendError(res, 404, 'NOT_FOUND', 'Slot not found');

    const admin = isAdminUser(req.authUser.roles);
    if (!admin && slot.teacher_id !== req.authUser.id) {
      return sendError(res, 403, 'FORBIDDEN', 'You can only delete your own slots');
    }

    await slot.destroy();
    await logActivity({
      userId: req.authUser.id,
      action: 'DELETE',
      entityType: 'PtmSlot',
      entityId: slot.id,
      details: { title: slot.title, slot_date: slot.slot_date },
    });

    return res.json({ message: 'Slot deleted' });
  } catch (err) {
    return next(err);
  }
});

registerEdit(router, '/:id', PtmSlot, createSchema.omit({ teacher_id: true, group_id: true, slot_type: true })
  .extend({ slot_date: z.iso.date(), start_time: z.iso.time({ precision: -1 }), end_time: z.iso.time({ precision: -1 }) }), {
  permission: 'ptm:manage',
  owns: (user, row) => isAdminUser(user.roles) || row.teacher_id === user.id,
  prepare(row, fields) {
    checkEdit(row.status === 'open', 'Only open slots can be rescheduled');
    checkEdit(fields.start_time < fields.end_time, 'End time must be after start time');
    for (const key of ['start_time', 'end_time']) {
      const [h, m] = fields[key].split(':');
      fields[key] = String(Number(h) % 12 || 12).padStart(2, '0') + ':' + m + (Number(h) >= 12 ? ' PM' : ' AM');
    }
  },
});

registerEdit(router, '/booking/:id', PtmSlot, bookSchema, {
  permission: 'ptm:book',
  owns: (user, row, transaction) => row.booked_by_student_id && Student.count({
    where: { id: row.booked_by_student_id, user_id: user.id }, transaction,
  }),
  prepare(row) { checkEdit(row.status === 'booked', 'Booking is no longer active'); },
});

module.exports = router;
