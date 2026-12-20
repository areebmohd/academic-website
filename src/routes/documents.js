const { registerEdit } = require('../middleware/edit');
const { teaches } = require('../auth/scope');
const { z } = require('zod');
const express = require('express');
const { Op } = require('sequelize');
const { StudyDocument, Group, Subject, User, Student, Enrollment } = require('../db/models');
const { requireAuth, requirePermission, requireFeature } = require('../middleware/auth');
const { hasPermission } = require('../auth/permissions');
const { createDocUpload } = require('../utils/upload');
const { getTeacherAssignedGroupIds } = require('../utils/pagination');
const { sendError } = require('../utils/errors');

const router = express.Router();
router.use(requireFeature('documents'));

const upload = createDocUpload(10);

router.get('/', requireAuth, requirePermission('documents:read'), async (req, res, next) => {
  try {
    const isAdmin = hasPermission(req.authUser.roles, 'users:manage');
    const isTeacher = hasPermission(req.authUser.roles, 'documents:manage');
    const where = {};

    if (!isAdmin) {
      let allowedGroupIds = [];
      if (isTeacher) {
        allowedGroupIds = await getTeacherAssignedGroupIds(req.authUser.id);
      } else {
        const stu = await Student.findOne({ where: { user_id: req.authUser.id } });
        if (stu) {
          const enrs = await Enrollment.findAll({ where: { student_id: stu.id, status: 'active' } });
          allowedGroupIds = enrs.map((e) => e.group_id);
        }
      }
      where[Op.or] = [
        { group_id: null },
        ...(allowedGroupIds.length > 0 ? [{ group_id: { [Op.in]: allowedGroupIds } }] : []),
      ];
    }

    const items = await StudyDocument.findAll({
      where,
      include: [
        { model: Group, as: 'group', attributes: ['id', 'name', 'section'] },
        { model: Subject, as: 'subject', attributes: ['id', 'name'] },
        { model: User, as: 'uploader', attributes: ['id', 'name'] },
      ],
      order: [['id', 'DESC']],
    });

    return res.json({ items });
  } catch (err) {
    return next(err);
  }
});

router.post('/', requireAuth, requirePermission('documents:manage'), upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) return sendError(res, 400, 'FILE_REQUIRED', 'Document file is required');
    const title = (req.body?.title || req.file.originalname || 'Document').trim();
    const docType = ['notes', 'syllabus', 'question_paper', 'reference', 'pyq', 'other'].includes(req.body?.doc_type)
      ? req.body.doc_type
      : 'notes';

    if (req.body.group_id && !await teaches(req.authUser, Number(req.body.group_id))) {
      return sendError(res, 403, 'FORBIDDEN', 'Not assigned to this group');
    }
    const item = await StudyDocument.create({
      group_id: req.body?.group_id ? Number(req.body.group_id) : null,
      subject_id: req.body?.subject_id ? Number(req.body.subject_id) : null,
      doc_type: docType,
      title,
      file_path: `/uploads/${req.file.filename}`,
      uploaded_by: req.authUser.id,
    });

    return res.status(201).json({ item, message: 'Document uploaded' });
  } catch (err) {
    return next(err);
  }
});

router.delete('/:id', requireAuth, requirePermission('documents:manage'), async (req, res, next) => {
  try {
    const where = { id: req.params.id };
    if (!req.authUser.roles.includes('admin')) where.uploaded_by = req.authUser.id;
    const deleted = await StudyDocument.destroy({ where });
    if (!deleted) return sendError(res, 404, 'NOT_FOUND', 'Document not found');
    return res.json({ message: 'Document deleted' });
  } catch (err) {
    return next(err);
  }
});

registerEdit(router, '/:id', StudyDocument, z.object({
  title: z.string().trim().min(1).max(150),
  doc_type: z.enum(['notes', 'syllabus', 'question_paper', 'reference', 'pyq', 'other']),
}), {
  permission: 'documents:manage',
  owns: async (user, row) => user.roles.includes('admin') || (row.uploaded_by === user.id
    && (!row.group_id || await teaches(user, row.group_id))),
});

module.exports = router;
