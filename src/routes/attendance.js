const { registerEdit } = require('../middleware/edit');
const { teaches } = require('../auth/scope');
const express = require('express');
const { Op } = require('sequelize');
const { z } = require('zod');
const { sequelize, Attendance, Student, User, Group, Subject, Enrollment } = require('../db/models');
const { requireAuth, requirePermission, requireFeature } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const { hasPermission } = require('../auth/permissions');
const { getPagination, getTeacherAssignedGroupIds } = require('../utils/pagination');
const { sendMail } = require('../utils/mailer');
const { sendError } = require('../utils/errors');

const router = express.Router();
router.use(requireFeature('attendance'));

const bulkAttendanceSchema = z.object({
  group_id: z.coerce.number().int().positive(),
  subject_id: z.coerce.number().int().positive().nullable().optional(),
  date: z.iso.date(),
  notify_absent: z.boolean().optional().default(false),
  entries: z
    .array(
      z.object({
        student_id: z.coerce.number().int().positive(),
        status: z.enum(['present', 'absent', 'late', 'leave']),
        remarks: z.string().trim().max(255).optional().nullable(),
      })
    )
    .min(1),
});

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const isAdmin = hasPermission(req.authUser.roles, 'attendance:read_all');
    const isTeacher = hasPermission(req.authUser.roles, 'attendance:read_assigned');
    const isStudent = hasPermission(req.authUser.roles, 'attendance:read_own');

    if (!isAdmin && !isTeacher && !isStudent) {
      return sendError(res, 403, 'FORBIDDEN', 'Missing permission to view attendance');
    }

    const { page, limit, offset } = getPagination(req.query);
    const where = {};

    if (req.query.subject_id) where.subject_id = Number(req.query.subject_id);
    if (req.query.status) where.status = req.query.status;
    if (req.query.start_date && req.query.end_date) {
      where.date = { [Op.between]: [req.query.start_date, req.query.end_date] };
    } else if (req.query.date) {
      where.date = req.query.date;
    }

    if (isAdmin) {
      if (req.query.group_id) where.group_id = Number(req.query.group_id);
      if (req.query.student_id) where.student_id = Number(req.query.student_id);
    } else if (isTeacher) {
      const assignedIds = await getTeacherAssignedGroupIds(req.authUser.id);
      if (assignedIds.length === 0) return res.json({ items: [], pagination: { page, limit, total: 0 } });
      if (req.query.group_id) {
        const gid = Number(req.query.group_id);
        if (!assignedIds.includes(gid)) return sendError(res, 403, 'FORBIDDEN', 'Not assigned to this group');
        where.group_id = gid;
      } else {
        where.group_id = { [Op.in]: assignedIds };
      }
      if (req.query.student_id) where.student_id = Number(req.query.student_id);
    } else {
      const student = await Student.findOne({ where: { user_id: req.authUser.id } });
      if (!student) return res.json({ items: [], pagination: { page, limit, total: 0 } });
      where.student_id = student.id;
    }

    const { rows, count } = await Attendance.findAndCountAll({
      where,
      include: [
        {
          model: Student,
          as: 'student',
          include: [{ model: User, as: 'user', attributes: ['id', 'name', 'email'] }],
        },
        { model: Group, as: 'group', attributes: ['id', 'name', 'section'] },
        { model: Subject, as: 'subject', attributes: ['id', 'name'] },
        { model: User, as: 'marker', attributes: ['id', 'name'] },
      ],
      order: [['date', 'DESC'], ['id', 'DESC']],
      limit,
      offset,
    });

    return res.json({ items: rows, pagination: { page, limit, total: count } });
  } catch (err) {
    return next(err);
  }
});

router.post(
  '/bulk',
  requireAuth,
  requirePermission('attendance:mark'),
  validateBody(bulkAttendanceSchema),
  async (req, res, next) => {
    try {
      const { group_id, subject_id, date, entries, notify_absent } = req.validatedBody;
      const isAdmin = hasPermission(req.authUser.roles, 'attendance:read_all');

      if (!isAdmin) {
        const assignedIds = await getTeacherAssignedGroupIds(req.authUser.id);
        if (!assignedIds.includes(group_id)) {
          return sendError(res, 403, 'FORBIDDEN', 'You can only mark attendance for your assigned groups');
        }
      }

      const ids = entries.map((entry) => entry.student_id);
      if (new Set(ids).size !== ids.length) return sendError(res, 400, 'DUPLICATE_STUDENT', 'Duplicate attendance entry');
      const absentStudentIds = entries.filter((e) => e.status === 'absent').map((e) => e.student_id);
      await sequelize.transaction({ type: 'IMMEDIATE' }, async (transaction) => {
        const count = await Enrollment.count({
          where: { group_id, student_id: ids, status: 'active' }, distinct: true, col: 'student_id', transaction,
        });
        if (count !== ids.length) throw Object.assign(new Error('Student not enrolled in group'), { status: 403, code: 'FORBIDDEN' });
        const key = { group_id, subject_id: subject_id || null, date };
        const existing = await Attendance.findAll({ where: { ...key, student_id: ids }, transaction });
        const byStudent = new Map(existing.map((a) => [a.student_id, a]));
        const inserts = [];
        for (const entry of entries) {
          const values = { status: entry.status, remarks: entry.remarks || null, marked_by: req.authUser.id };
          const record = byStudent.get(entry.student_id);
          if (record) await record.update(values, { transaction });
          else inserts.push({ ...key, ...values, student_id: entry.student_id });
        }
        if (inserts.length) await Attendance.bulkCreate(inserts, { transaction });
      });

      if (notify_absent && absentStudentIds.length > 0) {
        const absentStudents = await Student.findAll({
          where: { id: { [Op.in]: absentStudentIds } },
          include: [{ model: User, as: 'user', attributes: ['name', 'email'] }],
        });
        for (const stu of absentStudents) {
          const targetEmail = stu.guardian_email || stu.user?.email;
          if (targetEmail) {
            await sendMail({
              to: targetEmail,
              subject: `Absence Notice: ${stu.user?.name || 'Student'} (${date})`,
              text: `${stu.user?.name || 'Student'} was marked absent on ${date}.`,
            });
          }
        }
      }

      return res.status(201).json({ savedCount: entries.length, message: `Attendance saved for ${entries.length} students` });
    } catch (err) {
      return next(err);
    }
  }
);

router.get('/report', requireAuth, async (req, res, next) => {
  try {
    const isAdmin = hasPermission(req.authUser.roles, 'attendance:read_all');
    const isTeacher = hasPermission(req.authUser.roles, 'attendance:read_assigned');
    const isStudent = hasPermission(req.authUser.roles, 'attendance:read_own');

    if (!isAdmin && !isTeacher && !isStudent) {
      return sendError(res, 403, 'FORBIDDEN', 'Missing permission');
    }

    const threshold = req.instituteConfig?.lowAttendanceThreshold ?? 75;
    const where = {};
    if (req.query.start_date && req.query.end_date) {
      where.date = { [Op.between]: [req.query.start_date, req.query.end_date] };
    }

    if (isAdmin) {
      if (req.query.group_id) where.group_id = Number(req.query.group_id);
      if (req.query.student_id) where.student_id = Number(req.query.student_id);
    } else if (isTeacher) {
      const assignedIds = await getTeacherAssignedGroupIds(req.authUser.id);
      if (assignedIds.length === 0) return res.json({ threshold, items: [] });
      if (req.query.group_id) {
        const gid = Number(req.query.group_id);
        if (!assignedIds.includes(gid)) return sendError(res, 403, 'FORBIDDEN', 'Not assigned to this group');
        where.group_id = gid;
      } else {
        where.group_id = { [Op.in]: assignedIds };
      }
    } else {
      const student = await Student.findOne({ where: { user_id: req.authUser.id } });
      if (!student) return res.json({ threshold, items: [] });
      where.student_id = student.id;
    }

    // Summarize in SQLite before returning rows to the application.
    const records = await Attendance.findAll({
      where,
      attributes: ['student_id', 'status', [sequelize.fn('COUNT', sequelize.col('Attendance.id')), 'entries']],
      raw: true,
      nest: true,
      group: ['Attendance.student_id', 'Attendance.group_id', 'Attendance.status',
        'student.id', 'student.roll_number', 'student->user.id', 'student->user.name',
        'group.id', 'group.name', 'group.section'],
      order: [[sequelize.fn('MIN', sequelize.col('Attendance.id')), 'ASC']],
      include: [
        {
          model: Student,
          as: 'student', attributes: ['id', 'roll_number'],
          include: [{ model: User, as: 'user', attributes: ['id', 'name'] }],
        },
        { model: Group, as: 'group', attributes: ['id', 'name', 'section'] },
      ],
    });

    const summaryMap = new Map();
    for (const r of records) {
      if (!summaryMap.has(r.student_id)) {
        summaryMap.set(r.student_id, {
          student_id: r.student_id,
          student_name: r.student?.user?.name || 'Unknown',
          roll_number: r.student?.roll_number || '',
          group_name: r.group?.id ? `${r.group.name}${r.group.section ? ` - ${r.group.section}` : ''}` : '',
          total: 0,
          present: 0,
          absent: 0,
          late: 0,
          leave: 0,
        });
      }
      const s = summaryMap.get(r.student_id);
      s.total += Number(r.entries);
      if (s[r.status] !== undefined) s[r.status] += Number(r.entries);
    }

    const items = Array.from(summaryMap.values()).map((s) => {
      const attended = s.present + s.late;
      const percentage = s.total > 0 ? Math.round((attended / s.total) * 100) : 0;
      return {
        ...s,
        percentage,
        lowAttendance: s.total > 0 && percentage < threshold,
      };
    });

    return res.json({ threshold, items });
  } catch (err) {
    return next(err);
  }
});

registerEdit(router, '/:id', Attendance, bulkAttendanceSchema.shape.entries.element.pick({ status: true, remarks: true }), {
  permission: 'attendance:mark',
  owns: (user, row) => teaches(user, row.group_id),
  prepare(row, fields, transaction, user) {
    fields.marked_by = user.id;
  },
});

module.exports = router;
