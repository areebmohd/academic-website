const { registerEdit } = require('../middleware/edit');
const express = require('express');
const { z } = require('zod');
const { User, Student, Enrollment, Group, Subject, TeacherAssignment, UserDocument } = require('../db/models');
const { requireAuth } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const { hasPermission } = require('../auth/permissions');
const { createImageUpload, createDocUpload } = require('../utils/upload');
const { sendError } = require('../utils/errors');

const router = express.Router();
const photoUpload = createImageUpload(2);
const docUpload = createDocUpload(5);

const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(150).optional(),
  phone: z.string().trim().max(40).optional().nullable(),
  dob: z.string().trim().max(30).optional().nullable(),
  address: z.string().trim().max(500).optional().nullable(),
  guardian_name: z.string().trim().max(150).optional().nullable(),
  guardian_phone: z.string().trim().max(40).optional().nullable(),
  guardian_email: z.string().trim().email().or(z.literal('')).optional().nullable(),
  roll_number: z.string().optional(),
});

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const groupFields = ['id', 'name', 'section', 'academic_session'];
    const user = await User.findByPk(req.authUser.id, {
      attributes: ['id', 'name', 'email', 'phone', 'avatar_path', 'is_active'],
      include: [
        {
          model: Student,
          as: 'studentProfile',
          include: [
            {
              model: Enrollment,
              as: 'enrollments',
              where: { status: 'active' },
              required: false,
              separate: true,
              include: [{
                model: Group, as: 'group', attributes: groupFields,
                where: { is_archived: false },
                include: [{ model: Subject, as: 'subjects', attributes: ['id', 'name'], through: { attributes: [] } }],
              }],
            },
          ],
        },
        { model: UserDocument, as: 'documents', order: [['id', 'DESC']] },
      ],
    });

    const profile = user.toJSON();
    if (req.authUser.roles.includes('teacher')) {
      const groups = await Group.findAll({
        attributes: groupFields,
        where: { is_archived: false },
        include: [{
          model: TeacherAssignment, as: 'teacherAssignments', attributes: ['id'],
          where: { teacher_id: req.authUser.id },
          include: [{ model: Subject, as: 'subject', attributes: ['id', 'name'] }],
        }],
        order: [['name', 'ASC'], ['section', 'ASC']],
      });
      profile.teachingGroups = groups.map(({ id, name, section, academic_session, teacherAssignments }) => ({
        id, name, section, academic_session,
        subjects: teacherAssignments.map(a => a.subject).filter(Boolean),
      }));
    }
    return res.json({ profile });
  } catch (err) {
    return next(err);
  }
});

router.post('/avatar', requireAuth, photoUpload.single('avatar'), async (req, res, next) => {
  try {
    if (!req.file) return sendError(res, 400, 'VALIDATION_ERROR', 'Image file is required');
    const avatar_path = `/uploads/${req.file.filename}`;
    await User.update({ avatar_path }, { where: { id: req.authUser.id } });
    return res.json({ avatar_path, message: 'Profile photo updated' });
  } catch (err) {
    return next(err);
  }
});

router.put('/', requireAuth, validateBody(updateProfileSchema), async (req, res, next) => {
  try {
    const data = req.validatedBody;
    const isAdmin = hasPermission(req.authUser.roles, 'users:manage');

    if (data.roll_number !== undefined && !isAdmin) {
      return sendError(res, 403, 'ROLL_NUMBER_LOCKED', 'Only administrators can change roll numbers');
    }

    const user = await User.findByPk(req.authUser.id, {
      include: [{ model: Student, as: 'studentProfile' }],
    });

    await user.update({
      name: data.name ?? user.name,
      phone: data.phone !== undefined ? data.phone : user.phone,
    });

    if (user.studentProfile) {
      await user.studentProfile.update({
        dob: data.dob !== undefined ? data.dob : user.studentProfile.dob,
        address: data.address !== undefined ? data.address : user.studentProfile.address,
        guardian_name: data.guardian_name !== undefined ? data.guardian_name : user.studentProfile.guardian_name,
        guardian_phone: data.guardian_phone !== undefined ? data.guardian_phone : user.studentProfile.guardian_phone,
        guardian_email: data.guardian_email !== undefined ? data.guardian_email : user.studentProfile.guardian_email,
        ...(isAdmin && data.roll_number ? { roll_number: data.roll_number } : {}),
      });
    }

    return res.json({ message: 'Profile updated' });
  } catch (err) {
    return next(err);
  }
});

router.post('/photo', requireAuth, photoUpload.single('photo'), async (req, res, next) => {
  try {
    if (!req.file) return sendError(res, 400, 'FILE_REQUIRED', 'Photo file is required');
    const photoPath = `/uploads/${req.file.filename}`;

    const student = await Student.findOne({ where: { user_id: req.authUser.id } });
    if (student) {
      await student.update({ photo_path: photoPath });
    }

    return res.json({ photo_path: photoPath, message: 'Profile photo updated' });
  } catch (err) {
    return next(err);
  }
});

router.post('/documents', requireAuth, docUpload.single('document'), async (req, res, next) => {
  try {
    if (!req.file) return sendError(res, 400, 'FILE_REQUIRED', 'Document file is required');
    const docType = ['id_proof', 'marksheet', 'receipt', 'other'].includes(req.body?.doc_type)
      ? req.body.doc_type
      : 'other';
    const title = (req.body?.title || req.file.originalname || 'Document').trim();

    const doc = await UserDocument.create({
      user_id: req.authUser.id,
      doc_type: docType,
      title,
      file_path: `/uploads/${req.file.filename}`,
      mime_type: req.file.mimetype,
    });

    return res.status(201).json({ item: doc, message: 'Document uploaded' });
  } catch (err) {
    return next(err);
  }
});

router.delete('/documents/:id', requireAuth, async (req, res, next) => {
  try {
    const deleted = await UserDocument.destroy({
      where: { id: req.params.id, user_id: req.authUser.id },
    });
    if (!deleted) return sendError(res, 404, 'NOT_FOUND', 'Document not found');
    return res.json({ message: 'Document deleted' });
  } catch (err) {
    return next(err);
  }
});

registerEdit(router, '/documents/:id', UserDocument, z.object({
  title: z.string().trim().min(1).max(150),
  doc_type: z.enum(['id_proof', 'marksheet', 'receipt', 'other']),
}), { owns: (user, row) => row.user_id === user.id });

module.exports = router;
