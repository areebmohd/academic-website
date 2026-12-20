const { registerEdit } = require('../middleware/edit');
const express = require('express');
const { Op } = require('sequelize');
const { z } = require('zod');
const { TeacherAttendance, User, Role } = require('../db/models');
const { requireAuth } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const { hasPermission } = require('../auth/permissions');
const { logActivity } = require('../utils/activityLogger');
const { sendError } = require('../utils/errors');

const router = express.Router();

const bulkMarkSchema = z.object({
  date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  records: z
    .array(
      z.object({
        teacher_id: z.coerce.number().int().positive(),
        status: z.enum(['present', 'absent', 'late', 'leave']),
        remarks: z.string().trim().max(255).optional().default(''),
      })
    )
    .min(1),
});

router.get('/teachers', requireAuth, async (req, res, next) => {
  try {
    if (!hasPermission(req.authUser.roles, 'teacher_attendance:manage')) {
      return sendError(res, 403, 'FORBIDDEN', 'Missing permission to list teachers');
    }
    const teachers = await User.findAll({
      include: [{ model: Role, as: 'roles', where: { name: 'teacher' }, required: true }],
      attributes: ['id', 'name', 'email', 'phone', 'is_active', 'avatar_path'],
      order: [['name', 'ASC']],
    });
    return res.json({ items: teachers });
  } catch (err) {
    return next(err);
  }
});

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const canManage = hasPermission(req.authUser.roles, 'teacher_attendance:manage');
    const canReadOwn = hasPermission(req.authUser.roles, 'teacher_attendance:read_own');
    if (!canManage && !canReadOwn) {
      return sendError(res, 403, 'FORBIDDEN', 'Missing permission to view teacher attendance');
    }

    const where = {};
    if (!canManage) {
      where.teacher_id = req.authUser.id;
    } else if (req.query.teacher_id) {
      where.teacher_id = Number.parseInt(req.query.teacher_id, 10);
    }
    if (req.query.date) {
      where.date = String(req.query.date).slice(0, 10);
    } else if (req.query.month && /^\d{4}-\d{2}$/.test(String(req.query.month))) {
      where.date = { [Op.like]: `${req.query.month}%` };
    }

    const items = await TeacherAttendance.findAll({
      where,
      include: [
        { model: User, as: 'teacher', attributes: ['id', 'name', 'email', 'avatar_path'] },
        { model: User, as: 'marker', attributes: ['id', 'name'] },
      ],
      order: [
        ['date', 'DESC'],
        ['id', 'DESC'],
      ],
      limit: 300,
    });

    return res.json({ items });
  } catch (err) {
    return next(err);
  }
});

router.get('/report', requireAuth, async (req, res, next) => {
  try {
    const canManage = hasPermission(req.authUser.roles, 'teacher_attendance:manage');
    const canReadOwn = hasPermission(req.authUser.roles, 'teacher_attendance:read_own');
    if (!canManage && !canReadOwn) {
      return sendError(res, 403, 'FORBIDDEN', 'Missing permission to view teacher attendance report');
    }

    const where = {};
    if (!canManage) where.teacher_id = req.authUser.id;
    if (req.query.month && /^\d{4}-\d{2}$/.test(String(req.query.month))) {
      where.date = { [Op.like]: `${req.query.month}%` };
    }

    const rows = await TeacherAttendance.findAll({
      where,
      include: [{ model: User, as: 'teacher', attributes: ['id', 'name', 'email'] }],
    });

    const map = new Map();
    for (const r of rows) {
      const tid = r.teacher_id;
      if (!map.has(tid)) {
        map.set(tid, {
          teacher_id: tid,
          teacher_name: r.teacher?.name || `Teacher #${tid}`,
          present: 0,
          absent: 0,
          late: 0,
          leave: 0,
          total: 0,
        });
      }
      const entry = map.get(tid);
      entry[r.status] = (entry[r.status] || 0) + 1;
      entry.total += 1;
    }

    const items = Array.from(map.values()).map((e) => ({
      ...e,
      percentage: e.total > 0 ? Math.round(((e.present + e.late) / e.total) * 1000) / 10 : 0,
    }));

    return res.json({ items });
  } catch (err) {
    return next(err);
  }
});

router.post('/bulk', requireAuth, validateBody(bulkMarkSchema), async (req, res, next) => {
  try {
    if (!hasPermission(req.authUser.roles, 'teacher_attendance:manage')) {
      return sendError(res, 403, 'FORBIDDEN', 'Missing permission to mark teacher attendance');
    }

    const { date, records } = req.validatedBody;
    const saved = records.length;
    const ids = records.map((r) => r.teacher_id);
    const count = await User.count({
      where: { id: ids }, include: [{ model: Role, as: 'roles', where: { name: 'teacher' } }],
    });
    if (count !== ids.length) return sendError(res, 400, 'INVALID_TEACHERS', 'Check for duplicate or invalid teachers');
    await TeacherAttendance.bulkCreate(records.map((rec) => ({
      date, teacher_id: rec.teacher_id, status: rec.status, remarks: rec.remarks || null, marked_by: req.authUser.id,
    })), {
      conflictAttributes: ['teacher_id', 'date'],
      updateOnDuplicate: ['status', 'remarks', 'marked_by', 'updatedAt'],
    });

    await logActivity({
      userId: req.authUser.id,
      action: 'MARK_TEACHER_ATTENDANCE',
      entityType: 'TeacherAttendance',
      entityId: null,
      details: { date, count: saved },
    });

    return res.json({ saved, date, message: `Teacher attendance saved for ${saved} teacher(s)` });
  } catch (err) {
    return next(err);
  }
});

registerEdit(router, '/:id', TeacherAttendance, bulkMarkSchema.shape.records.element.pick({ status: true, remarks: true }), {
  permission: 'teacher_attendance:manage',
  prepare(row, fields, transaction, user) {
    fields.marked_by = user.id;
  },
});

module.exports = router;
