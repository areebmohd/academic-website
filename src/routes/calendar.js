const { registerEdit } = require('../middleware/edit');
const { teaches } = require('../auth/scope');
const express = require('express');
const { Op } = require('sequelize');
const { z } = require('zod');
const {
  Setting,
  AcademicEvent,
  Group,
  Subject,
  User,
  Student,
  Enrollment,
  Exam,
  Assignment,
  Quiz,
  FeeAssignment,
  TimetableSlot,
  LeaveRequest,
  PtmSlot,
} = require('../db/models');
const { requireAuth, requirePermission } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const { hasPermission } = require('../auth/permissions');
const { getEffectiveConfig, saveConfigFile, formatSettingsRow } = require('../config/instituteConfig');
const { getTeacherAssignedGroupIds } = require('../utils/pagination');
const { logActivity } = require('../utils/activityLogger');
const { sendError } = require('../utils/errors');

const router = express.Router();

const createEventSchema = z.object({
  title: z.string().trim().min(2).max(200),
  event_date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  event_type: z.enum(['event', 'ptm', 'workshop', 'sports', 'holiday', 'other']).default('event'),
  group_id: z.coerce.number().int().positive().nullable().optional(),
  description: z.string().trim().max(1000).optional().default(''),
});

const toggleHolidaySchema = z.object({
  date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
});

router.get('/', requireAuth, requirePermission('calendar:read'), async (req, res, next) => {
  try {
    const config = await getEffectiveConfig();
    const isAdmin = hasPermission(req.authUser.roles, 'users:manage');
    const isTeacher = !isAdmin && hasPermission(req.authUser.roles, 'calendar:manage');

    let allowedGroupIds = null;
    let studentId = null;

    if (!isAdmin) {
      if (isTeacher) {
        allowedGroupIds = await getTeacherAssignedGroupIds(req.authUser.id);
      } else {
        const stu = await Student.findOne({ where: { user_id: req.authUser.id } });
        if (stu) {
          studentId = stu.id;
          const enrs = await Enrollment.findAll({ where: { student_id: stu.id, status: 'active' } });
          allowedGroupIds = enrs.map((e) => e.group_id);
        } else {
          allowedGroupIds = [];
        }
      }
    }

    const groupScopeWhere =
      allowedGroupIds === null
        ? {}
        : { group_id: allowedGroupIds.length ? { [Op.in]: allowedGroupIds } : -1 };

    const eventWhere =
      allowedGroupIds === null
        ? {}
        : {
            [Op.or]: [
              { group_id: null },
              ...(allowedGroupIds.length ? [{ group_id: { [Op.in]: allowedGroupIds } }] : []),
            ],
          };

    const [events, exams, assignments, quizzes, fees, timetable, leaves, ptmSlots] = await Promise.all([
      AcademicEvent.findAll({
        where: eventWhere,
        include: [
          { model: Group, as: 'group', attributes: ['id', 'name', 'section'] },
          { model: User, as: 'creator', attributes: ['id', 'name'] },
        ],
        order: [['event_date', 'ASC']],
      }),
      config.modules.results
        ? Exam.findAll({
            where: groupScopeWhere,
            include: [
              { model: Group, as: 'group', attributes: ['id', 'name', 'section'] },
              { model: Subject, as: 'subject', attributes: ['id', 'name'] },
            ],
            order: [['exam_date', 'ASC']],
          })
        : Promise.resolve([]),
      config.modules.assignments
        ? Assignment.findAll({
            where: groupScopeWhere,
            include: [
              { model: Group, as: 'group', attributes: ['id', 'name', 'section'] },
              { model: Subject, as: 'subject', attributes: ['id', 'name'] },
            ],
            order: [['deadline', 'ASC']],
          })
        : Promise.resolve([]),
      config.modules.quizzes
        ? Quiz.findAll({
            where: { ...groupScopeWhere, closes_at: { [Op.ne]: null } },
            include: [
              { model: Group, as: 'group', attributes: ['id', 'name', 'section'] },
              { model: Subject, as: 'subject', attributes: ['id', 'name'] },
            ],
            order: [['closes_at', 'ASC']],
          })
        : Promise.resolve([]),
      config.modules.fees && (isAdmin || studentId)
        ? FeeAssignment.findAll({
            where: {
              due_date: { [Op.ne]: null },
              status: { [Op.ne]: 'paid' },
              ...(isAdmin ? {} : { student_id: studentId }),
            },
            include: [{ model: Student, as: 'student', include: [{ model: User, as: 'user', attributes: ['name'] }] }],
            order: [['due_date', 'ASC']],
            limit: 100,
          })
        : Promise.resolve([]),
      TimetableSlot.findAll({
        where: isAdmin
          ? {}
          : isTeacher
          ? { [Op.or]: [{ teacher_id: req.authUser.id }, ...(allowedGroupIds.length ? [{ group_id: { [Op.in]: allowedGroupIds } }] : [])] }
          : groupScopeWhere,
        include: [
          { model: Group, as: 'group', attributes: ['id', 'name', 'section'] },
          { model: Subject, as: 'subject', attributes: ['id', 'name'] },
          { model: User, as: 'teacher', attributes: ['id', 'name'] },
        ],
      }),
      config.modules.attendance
        ? LeaveRequest.findAll({
            where: {
              status: 'approved',
              ...(isAdmin ? {} : isTeacher ? groupScopeWhere : studentId ? { student_id: studentId } : { id: -1 }),
            },
            include: [{ model: Student, as: 'student', include: [{ model: User, as: 'user', attributes: ['name'] }] }],
            limit: 100,
          })
        : Promise.resolve([]),
      PtmSlot.findAll({
        where: isAdmin
          ? { status: { [Op.in]: ['open', 'booked'] } }
          : isTeacher
          ? { status: { [Op.in]: ['open', 'booked'] }, teacher_id: req.authUser.id }
          : studentId
          ? {
              [Op.or]: [
                { status: 'booked', booked_by_student_id: studentId },
                { status: 'open', group_id: null },
                ...(allowedGroupIds.length ? [{ status: 'open', group_id: { [Op.in]: allowedGroupIds } }] : []),
              ],
            }
          : { id: -1 },
        include: [
          { model: User, as: 'teacher', attributes: ['id', 'name'] },
          { model: Student, as: 'bookedStudent', include: [{ model: User, as: 'user', attributes: ['name'] }] },
        ],
        limit: 100,
      }),
    ]);

    return res.json({
      workingDays: config.workingDays || [],
      holidays: config.holidays || [],
      events,
      exams,
      assignments,
      quizzes,
      fees,
      timetable,
      leaves,
      ptmSlots,
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/events', requireAuth, requirePermission('calendar:manage'), validateBody(createEventSchema), async (req, res, next) => {
  try {
    const data = req.validatedBody;
    if (data.group_id && !await teaches(req.authUser, data.group_id)) return sendError(res, 403, 'FORBIDDEN', 'Not assigned to this group');
    const item = await AcademicEvent.create({
      title: data.title,
      event_date: data.event_date,
      event_type: data.event_type,
      group_id: data.group_id || null,
      description: data.description || null,
      created_by: req.authUser.id,
    });
    await logActivity({
      userId: req.authUser.id,
      action: 'create',
      entityType: 'calendar_event',
      entityId: item.id,
      details: { title: item.title, date: item.event_date, type: item.event_type },
    });
    return res.status(201).json({ item, message: 'Calendar event added' });
  } catch (err) {
    return next(err);
  }
});

router.delete('/events/:id', requireAuth, requirePermission('calendar:manage'), async (req, res, next) => {
  try {
    const item = await AcademicEvent.findByPk(req.params.id);
    if (!item) return sendError(res, 404, 'NOT_FOUND', 'Event not found');
    const isAdmin = hasPermission(req.authUser.roles, 'users:manage');
    if (!isAdmin && item.created_by !== req.authUser.id) {
      return sendError(res, 403, 'FORBIDDEN', 'You can only delete events you created');
    }
    await item.destroy();
    await logActivity({ userId: req.authUser.id, action: 'delete', entityType: 'calendar_event', entityId: req.params.id });
    return res.json({ message: 'Event deleted' });
  } catch (err) {
    return next(err);
  }
});

router.post('/holidays/toggle', requireAuth, requirePermission('settings:write'), validateBody(toggleHolidaySchema), async (req, res, next) => {
  try {
    const row = await Setting.findOne({ order: [['id', 'ASC']] });
    if (!row) return sendError(res, 404, 'SETTINGS_NOT_FOUND', 'Institute settings not initialized');
    const current = formatSettingsRow(row);
    const list = Array.isArray(current.holidays) ? [...current.holidays] : [];
    const target = req.validatedBody.date;
    const idx = list.indexOf(target);
    let added = false;
    if (idx === -1) {
      list.push(target);
      added = true;
    } else {
      list.splice(idx, 1);
    }
    list.sort();
    await row.update({ holidays_json: JSON.stringify(list) });
    saveConfigFile(formatSettingsRow(row));
    await logActivity({
      userId: req.authUser.id,
      action: 'update',
      entityType: 'holiday',
      entityId: target,
      details: { action: added ? 'added' : 'removed', date: target },
    });
    return res.json({
      holidays: list,
      added,
      message: added ? `Marked ${target} as holiday` : `Removed ${target} from holidays`,
    });
  } catch (err) {
    return next(err);
  }
});

registerEdit(router, '/events/:id', AcademicEvent, createEventSchema.omit({ group_id: true }).extend({ event_date: z.iso.date() }), {
  permission: 'calendar:manage',
  owns: async (user, row) => user.roles.includes('admin') || (user.id === row.created_by
    && (!row.group_id || await teaches(user, row.group_id))),
});

module.exports = router;
