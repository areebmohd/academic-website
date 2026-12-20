const { registerEdit } = require('../middleware/edit');
const { canReadNotice, teaches, teachesStudent } = require('../auth/scope');
const express = require('express');
const { Op } = require('sequelize');
const { z } = require('zod');
const { sequelize, Notice, NoticeRecipient, User, Group, Student, Enrollment, TeacherAssignment } = require('../db/models');
const { requireAuth, requirePermission, requireFeature } = require('../middleware/auth');
const { hasPermission } = require('../auth/permissions');
const { createDocUpload } = require('../utils/upload');
const { getPagination } = require('../utils/pagination');
const { sendMail } = require('../utils/mailer');
const { sendError } = require('../utils/errors');

const router = express.Router();
router.use(requireFeature('notices'));

const upload = createDocUpload(5);

const noticeSchema = z.object({
  title: z.string().trim().min(2).max(200),
  message: z.string().trim().min(2),
  target_type: z.enum(['all', 'group', 'student']).default('all'),
  target_group_id: z.coerce.number().int().positive().nullable().optional(),
  target_user_id: z.coerce.number().int().positive().nullable().optional(),
  send_email: z.union([z.boolean(), z.string()]).optional(),
});

router.get('/', requireAuth, requirePermission('notices:read'), async (req, res, next) => {
  try {
    const { page, limit, offset } = getPagination(req.query);
    const isAdmin = hasPermission(req.authUser.roles, 'notices:manage');

    let where = {};
    if (!isAdmin) {
      const recipientRows = await NoticeRecipient.findAll({
        where: { user_id: req.authUser.id },
        attributes: ['notice_id'],
      });
      const recIds = recipientRows.map((r) => r.notice_id);
      where = {
        [Op.or]: [
          { target_type: 'all' },
          { created_by: req.authUser.id },
          ...(recIds.length > 0 ? [{ id: { [Op.in]: recIds } }] : []),
        ],
      };
    }

    const { rows, count } = await Notice.findAndCountAll({
      where,
      include: [
        { model: User, as: 'author', attributes: ['id', 'name'] },
        { model: Group, as: 'targetGroup', attributes: ['id', 'name', 'section'] },
        {
          model: NoticeRecipient,
          as: 'recipients',
          where: { user_id: req.authUser.id },
          required: false,
        },
      ],
      order: [['id', 'DESC']],
      limit,
      offset,
      distinct: true,
    });

    const items = rows.map((n) => {
      const rec = n.recipients && n.recipients[0];
      return {
        id: n.id,
        title: n.title,
        message: n.message,
        target_type: n.target_type,
        target_group_id: n.target_group_id,
        target_user_id: n.target_user_id,
        targetGroup: n.targetGroup || null,
        attachment_path: n.attachment_path,
        author: n.author || null,
        created_at: n.created_at,
        is_read: rec ? rec.is_read : true,
      };
    });

    const unreadCount = await NoticeRecipient.count({
      where: { user_id: req.authUser.id, is_read: false },
    });

    return res.json({ items, unreadCount, pagination: { page, limit, total: count } });
  } catch (err) {
    return next(err);
  }
});

router.post('/', requireAuth, upload.single('attachment'), async (req, res, next) => {
  try {
    const canManage = hasPermission(req.authUser.roles, 'notices:manage');
    const canCreate = hasPermission(req.authUser.roles, 'notices:create');
    if (!canManage && !canCreate) {
      return sendError(res, 403, 'FORBIDDEN', 'Missing permission to publish notices');
    }

    const parsed = noticeSchema.safeParse({
      ...req.body,
      target_group_id: req.body?.target_group_id || null,
      target_user_id: req.body?.target_user_id || null,
    });
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid notice data', parsed.error.flatten());
    }

    const data = parsed.data;
    if (data.target_type === 'group' && (!data.target_group_id || !await teaches(req.authUser, data.target_group_id))) {
      return sendError(res, 403, 'FORBIDDEN', 'Group not available');
    }
    if (data.target_type === 'student') {
      const target = data.target_user_id && await Student.findOne({ where: { user_id: data.target_user_id } });
      if (!target || !await teachesStudent(req.authUser, target.id)) return sendError(res, 403, 'FORBIDDEN', 'Student not available');
    }
    const attachmentPath = req.file ? `/uploads/${req.file.filename}` : null;
    let createdNotice;
    let recipientUsers = [];

    await sequelize.transaction(async (t) => {
      createdNotice = await Notice.create(
        {
          title: data.title,
          message: data.message,
          target_type: data.target_type,
          target_group_id: data.target_type === 'group' ? data.target_group_id : null,
          target_user_id: data.target_type === 'student' ? data.target_user_id : null,
          attachment_path: attachmentPath,
          created_by: req.authUser.id,
        },
        { transaction: t }
      );

      if (data.target_type === 'all') {
        recipientUsers = await User.findAll({
          where: { is_active: true },
          attributes: ['id', 'email'],
          transaction: t,
        });
      } else if (data.target_type === 'group' && data.target_group_id) {
        const enrollments = await Enrollment.findAll({
          where: { group_id: data.target_group_id, status: 'active' },
          include: [{ model: Student, as: 'student', include: [{ model: User, as: 'user', attributes: ['id', 'email'] }] }],
          transaction: t,
        });
        const teacherAssigns = await TeacherAssignment.findAll({
          where: { group_id: data.target_group_id },
          include: [{ model: User, as: 'teacher', attributes: ['id', 'email'] }],
          transaction: t,
        });
        const userMap = new Map();
        for (const e of enrollments) {
          if (e.student?.user) userMap.set(e.student.user.id, e.student.user);
        }
        for (const ta of teacherAssigns) {
          if (ta.teacher) userMap.set(ta.teacher.id, ta.teacher);
        }
        recipientUsers = Array.from(userMap.values());
      } else if (data.target_type === 'student' && data.target_user_id) {
        const u = await User.findByPk(data.target_user_id, { attributes: ['id', 'email'], transaction: t });
        if (u) recipientUsers = [u];
      }

      await NoticeRecipient.bulkCreate(recipientUsers.map((u) => ({
        notice_id: createdNotice.id,
        user_id: u.id,
        is_read: u.id === req.authUser.id,
        read_at: u.id === req.authUser.id ? new Date() : null,
      })), { transaction: t });
    });

    if (data.send_email === true || data.send_email === 'true') {
      for (const u of recipientUsers) {
        if (u.email) {
          await sendMail({
            to: u.email,
            subject: `Notice: ${createdNotice.title}`,
            text: createdNotice.message,
          });
        }
      }
    }

    return res.status(201).json({ item: createdNotice, recipientCount: recipientUsers.length, message: 'Notice published' });
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/read', requireAuth, requirePermission('notices:read'), async (req, res, next) => {
  try {
    const notice = await Notice.findByPk(req.params.id);
    if (!await canReadNotice(req.authUser, notice)) return sendError(res, 404, 'NOT_FOUND', 'Notice not found');
    const [rec, created] = await NoticeRecipient.findOrCreate({
      where: { notice_id: req.params.id, user_id: req.authUser.id },
      defaults: { notice_id: req.params.id, user_id: req.authUser.id, is_read: true, read_at: new Date() },
    });
    if (!created && !rec.is_read) {
      await rec.update({ is_read: true, read_at: new Date() });
    }
    return res.json({ message: 'Notice marked as read' });
  } catch (err) {
    return next(err);
  }
});

router.delete('/:id', requireAuth, requirePermission('notices:manage'), async (req, res, next) => {
  try {
    const deleted = await Notice.destroy({ where: { id: req.params.id } });
    if (!deleted) return sendError(res, 404, 'NOT_FOUND', 'Notice not found');
    return res.json({ message: 'Notice deleted' });
  } catch (err) {
    return next(err);
  }
});

registerEdit(router, '/:id', Notice, noticeSchema.pick({ title: true, message: true }), {
  permission: ['notices:manage', 'notices:create'],
  owns: (user, row) => user.roles.includes('admin') || row.created_by === user.id,
  async prepare(row, fields, transaction, user) {
    await NoticeRecipient.update({ is_read: false, read_at: null }, {
      where: { notice_id: row.id, user_id: { [Op.ne]: user.id } }, transaction,
    });
  },
});

module.exports = router;
