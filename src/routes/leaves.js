const { registerEdit, checkEdit } = require('../middleware/edit');
const express = require('express');
const { Op } = require('sequelize');
const { z } = require('zod');
const { sequelize, LeaveRequest, Student, User, Enrollment, Group, Attendance } = require('../db/models');
const { requireAuth, requirePermission, requireFeature } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const { hasPermission } = require('../auth/permissions');
const { getEffectiveConfig } = require('../config/instituteConfig');
const { getTeacherAssignedGroupIds } = require('../utils/pagination');
const { logActivity } = require('../utils/activityLogger');
const { sendError } = require('../utils/errors');

const router = express.Router();
router.use(requireFeature('attendance'));

const applySchema = z.object({
  from_date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'From date must be YYYY-MM-DD'),
  to_date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'To date must be YYYY-MM-DD'),
  reason: z.string().trim().min(3).max(1000),
});

const reviewSchema = z.object({
  status: z.enum(['approved', 'rejected']),
  review_note: z.string().trim().max(500).optional().default(''),
});

function expandDateRange(fromIso, toIso) {
  const out = [];
  const start = new Date(`${fromIso}T12:00:00Z`);
  const end = new Date(`${toIso}T12:00:00Z`);
  for (let d = new Date(start); d <= end && out.length < 31; d.setUTCDate(d.getUTCDate() + 1)) {
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const isAdmin = hasPermission(req.authUser.roles, 'leaves:read_all');
    const isTeacher = !isAdmin && hasPermission(req.authUser.roles, 'leaves:read_assigned');
    const isStudent = !isAdmin && !isTeacher && hasPermission(req.authUser.roles, 'leaves:read_own');

    if (!isAdmin && !isTeacher && !isStudent) {
      return sendError(res, 403, 'FORBIDDEN', 'Missing permission to view leave requests');
    }

    const where = {};
    if (isStudent) {
      const stu = await Student.findOne({ where: { user_id: req.authUser.id } });
      if (!stu) return res.json({ items: [] });
      where.student_id = stu.id;
    } else if (isTeacher) {
      const gIds = await getTeacherAssignedGroupIds(req.authUser.id);
      if (gIds.length === 0) return res.json({ items: [] });
      where.group_id = { [Op.in]: gIds };
    }

    const items = await LeaveRequest.findAll({
      where,
      include: [
        { model: Student, as: 'student', include: [{ model: User, as: 'user', attributes: ['id', 'name', 'avatar_path'] }] },
        { model: Group, as: 'group', attributes: ['id', 'name', 'section'] },
        { model: User, as: 'reviewer', attributes: ['id', 'name'] },
      ],
      order: [['id', 'DESC']],
      limit: 100,
    });

    return res.json({ items });
  } catch (err) {
    return next(err);
  }
});

router.post('/', requireAuth, requirePermission('leaves:apply'), validateBody(applySchema), async (req, res, next) => {
  try {
    const { from_date, to_date, reason } = req.validatedBody;
    if (to_date < from_date) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'End date must be on or after start date');
    }
    const dates = expandDateRange(from_date, to_date);
    if (dates.length > 30) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Leave request cannot exceed 30 days');
    }

    const stu = await Student.findOne({ where: { user_id: req.authUser.id } });
    if (!stu) return sendError(res, 404, 'NOT_FOUND', 'Student profile not found');

    const enr = await Enrollment.findOne({ where: { student_id: stu.id, status: 'active' } });
    const item = await LeaveRequest.create({
      student_id: stu.id,
      group_id: enr ? enr.group_id : null,
      from_date,
      to_date,
      reason,
      status: 'pending',
    });

    return res.status(201).json({ item, message: 'Leave request submitted' });
  } catch (err) {
    return next(err);
  }
});

router.put('/:id/review', requireAuth, requirePermission('leaves:review'), validateBody(reviewSchema), async (req, res, next) => {
  try {
    const item = await LeaveRequest.findByPk(req.params.id);
    if (!item) return sendError(res, 404, 'NOT_FOUND', 'Leave request not found');
    if (item.status !== 'pending') {
      return sendError(res, 400, 'ALREADY_REVIEWED', `Leave request is already ${item.status}`);
    }

    const isAdmin = hasPermission(req.authUser.roles, 'leaves:read_all');
    if (!isAdmin) {
      const gIds = await getTeacherAssignedGroupIds(req.authUser.id);
      if (!item.group_id || !gIds.includes(item.group_id)) {
        return sendError(res, 403, 'FORBIDDEN', 'You can only review leave requests for your assigned groups');
      }
    }

    const { status, review_note } = req.validatedBody;
    const config = await getEffectiveConfig();
    const holidaySet = new Set(config.holidays || []);
    const workingSet = new Set(config.workingDays || []);
    const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

    await sequelize.transaction(async (t) => {
      await item.update(
        {
          status,
          reviewed_by: req.authUser.id,
          review_note: review_note || null,
          reviewed_at: new Date(),
        },
        { transaction: t }
      );

      if (status === 'approved' && item.group_id) {
        const allDates = expandDateRange(item.from_date, item.to_date);
        for (const dt of allDates) {
          if (holidaySet.has(dt)) continue;
          const dayName = weekdays[new Date(`${dt}T12:00:00Z`).getUTCDay()];
          if (workingSet.size > 0 && !workingSet.has(dayName)) continue;

          const existing = await Attendance.findOne({
            where: {
              student_id: item.student_id,
              group_id: item.group_id,
              subject_id: null,
              date: dt,
            },
            transaction: t,
          });
          if (existing) {
            await existing.update({ status: 'leave', marked_by: req.authUser.id }, { transaction: t });
          } else {
            await Attendance.create(
              {
                student_id: item.student_id,
                group_id: item.group_id,
                subject_id: null,
                date: dt,
                status: 'leave',
                marked_by: req.authUser.id,
              },
              { transaction: t }
            );
          }
        }
      }
    });

    await logActivity({
      userId: req.authUser.id,
      action: status === 'approved' ? 'approve' : 'reject',
      entityType: 'leave_request',
      entityId: item.id,
      details: { from: item.from_date, to: item.to_date },
    });

    return res.json({ item, message: `Leave request ${status}` });
  } catch (err) {
    return next(err);
  }
});

registerEdit(router, '/:id', LeaveRequest, applySchema.extend({ from_date: z.iso.date(), to_date: z.iso.date() }), {
  permission: 'leaves:apply',
  owns: (user, row, transaction) => Student.count({ where: { id: row.student_id, user_id: user.id }, transaction }),
  prepare(row, fields) {
    checkEdit(row.status === 'pending', 'Reviewed leave requests are locked');
    checkEdit(fields.to_date >= fields.from_date && expandDateRange(fields.from_date, fields.to_date).length <= 30,
      'Choose a valid range of up to 30 days');
  },
});

module.exports = router;
