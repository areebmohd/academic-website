const { readCsv } = require('../utils/csv');
const express = require('express');
const bcrypt = require('bcryptjs');
const { Op } = require('sequelize');
const { z } = require('zod');
const { sequelize, User, Role, UserRole, Student, Enrollment, Group } = require('../db/models');
const { requireAuth, requirePermission } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const { hasPermission } = require('../auth/permissions');
const { getEffectiveConfig } = require('../config/instituteConfig');
const { getPagination, getTeacherAssignedGroupIds } = require('../utils/pagination');
const { createImageUpload } = require('../utils/upload');
const { logActivity } = require('../utils/activityLogger');
const { sendError } = require('../utils/errors');

const router = express.Router();
const avatarUpload = createImageUpload(2);

const createUserSchema = z.object({
  name: z.string().trim().min(2).max(150),
  email: z.string().trim().email(),
  phone: z.string().trim().max(40).optional().nullable(),
  password: z.string().min(6).max(128),
  roles: z.array(z.enum(['admin', 'teacher', 'student'])).min(1),
  is_active: z.boolean().optional().default(true),
  // Student-specific fields
  roll_number: z.string().trim().max(60).optional(),
  group_id: z.coerce.number().int().positive().optional().nullable(),
  dob: z.string().trim().max(30).optional().nullable(),
  address: z.string().trim().max(500).optional().nullable(),
  guardian_name: z.string().trim().max(150).optional().nullable(),
  guardian_phone: z.string().trim().max(40).optional().nullable(),
  guardian_email: z.string().trim().email().or(z.literal('')).optional().nullable(),
});

const updateUserSchema = z.object({
  name: z.string().trim().min(2).max(150).optional(),
  email: z.string().trim().email().optional(),
  phone: z.string().trim().max(40).optional().nullable(),
  is_active: z.boolean().optional(),
  roles: z.array(z.enum(['admin', 'teacher', 'student'])).min(1).optional(),
  roll_number: z.string().trim().max(60).optional(),
  dob: z.string().trim().max(30).optional().nullable(),
  address: z.string().trim().max(500).optional().nullable(),
  guardian_name: z.string().trim().max(150).optional().nullable(),
  guardian_phone: z.string().trim().max(40).optional().nullable(),
  guardian_email: z.string().trim().email().or(z.literal('')).optional().nullable(),
});

const moveStudentSchema = z.object({
  target_group_id: z.coerce.number().int().positive(),
  academic_session: z.string().trim().min(2).max(64).optional(),
});

const csvImportSchema = z.object({
  csv: z.string().min(1),
  default_group_id: z.coerce.number().int().positive().optional().nullable(),
});

function serializeUser(u) {
  const obj = u.toJSON();
  return {
    id: obj.id,
    name: obj.name,
    email: obj.email,
    phone: obj.phone,
    avatar_path: obj.avatar_path || null,
    is_active: obj.is_active,
    deleted_at: obj.deleted_at,
    roles: (obj.roles || []).map((r) => r.name),
    studentProfile: obj.studentProfile || null,
  };
}

/**
 * GET /api/users
 * Admin list of all users (supports role filter, search, includeDeleted, pagination).
 */
router.get('/', requireAuth, requirePermission('users:read'), async (req, res, next) => {
  try {
    const { page, limit, offset } = getPagination(req.query);
    const search = (req.query.search || '').trim();
    const roleFilter = (req.query.role || '').trim();
    const includeDeleted = req.query.includeDeleted === 'true';

    const where = {};
    if (search) {
      where[Op.or] = [
        { name: { [Op.like]: `%${search}%` } },
        { email: { [Op.like]: `%${search}%` } },
        { phone: { [Op.like]: `%${search}%` } },
      ];
    }

    const roleInclude = {
      model: Role,
      as: 'roles',
      through: { attributes: [] },
      ...(roleFilter ? { where: { name: roleFilter }, required: true } : {}),
    };

    const { rows, count } = await User.findAndCountAll({
      where,
      paranoid: !includeDeleted,
      include: [
        roleInclude,
        {
          model: Student,
          as: 'studentProfile',
          include: [
            {
              model: Enrollment,
              as: 'enrollments',
              where: { status: 'active' },
              required: false,
              include: [{ model: Group, as: 'group', attributes: ['id', 'name', 'section'] }],
            },
          ],
        },
      ],
      order: [['id', 'DESC']],
      limit,
      offset,
      distinct: true,
    });

    return res.json({
      items: rows.map(serializeUser),
      pagination: { page, limit, total: count },
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/users/students
 * Admin sees all students; Teacher sees ONLY students enrolled in assigned groups.
 */
router.get('/students', requireAuth, async (req, res, next) => {
  try {
    const isAdmin = hasPermission(req.authUser.roles, 'users:read');
    const isTeacher = hasPermission(req.authUser.roles, 'users:read_assigned');

    if (!isAdmin && !isTeacher) {
      return sendError(res, 403, 'FORBIDDEN', 'Missing permission to view students');
    }

    const { page, limit, offset } = getPagination(req.query);
    const search = (req.query.search || '').trim();
    const groupFilter = req.query.group_id ? Number(req.query.group_id) : null;

    const enrollmentWhere = { status: 'active' };
    let requireEnrollment = false;

    if (!isAdmin) {
      const assignedGroupIds = await getTeacherAssignedGroupIds(req.authUser.id);
      if (assignedGroupIds.length === 0) {
        return res.json({ items: [], pagination: { page, limit, total: 0 } });
      }
      if (groupFilter && !assignedGroupIds.includes(groupFilter)) {
        return sendError(res, 403, 'FORBIDDEN', 'You are not assigned to this group');
      }
      enrollmentWhere.group_id = groupFilter ? groupFilter : { [Op.in]: assignedGroupIds };
      requireEnrollment = true;
    } else if (groupFilter) {
      enrollmentWhere.group_id = groupFilter;
      requireEnrollment = true;
    }

    const studentWhere = {};
    if (search) {
      studentWhere[Op.or] = [
        { roll_number: { [Op.like]: `%${search}%` } },
        { '$user.name$': { [Op.like]: `%${search}%` } },
        { '$user.email$': { [Op.like]: `%${search}%` } },
      ];
    }

    const { rows, count } = await Student.findAndCountAll({
      where: studentWhere,
      include: [
        { model: User, as: 'user', required: true, attributes: ['id', 'name', 'email', 'phone', 'avatar_path', 'is_active'] },
        {
          model: Enrollment,
          as: 'enrollments',
          where: enrollmentWhere,
          required: requireEnrollment,
          include: [{ model: Group, as: 'group', attributes: ['id', 'name', 'section', 'academic_session'] }],
        },
      ],
      order: [['id', 'DESC']],
      limit,
      offset,
      distinct: true,
    });

    return res.json({
      items: rows,
      pagination: { page, limit, total: count },
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/users
 * Create a user with 1 or more roles (and student profile + enrollment if student).
 */
router.post('/', requireAuth, requirePermission('users:manage'), validateBody(createUserSchema), async (req, res, next) => {
  try {
    const data = req.validatedBody;
    const normalizedEmail = data.email.toLowerCase();

    const existingEmail = await User.findOne({ where: { email: normalizedEmail }, paranoid: false });
    if (existingEmail) {
      return sendError(res, 409, 'EMAIL_EXISTS', 'A user with this email already exists');
    }

    if (data.phone) {
      const existingPhone = await User.findOne({ where: { phone: data.phone }, paranoid: false });
      if (existingPhone) {
        return sendError(res, 409, 'PHONE_EXISTS', 'A user with this phone already exists');
      }
    }

    if (data.roles.includes('student') && (data.roles.includes('teacher') || data.roles.includes('admin'))) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'A student account cannot also be assigned teacher or admin roles');
    }

    const cfg = await getEffectiveConfig();
    let createdUserId;

    await sequelize.transaction(async (t) => {
      const user = await User.create(
        {
          name: data.name,
          email: normalizedEmail,
          phone: data.phone || null,
          password_hash: await bcrypt.hash(data.password, 10),
          is_active: data.is_active,
          token_version: 1,
        },
        { transaction: t }
      );
      createdUserId = user.id;

      for (const roleName of data.roles) {
        const [role] = await Role.findOrCreate({
          where: { name: roleName },
          defaults: { name: roleName },
          transaction: t,
        });
        await UserRole.create({ user_id: user.id, role_id: role.id }, { transaction: t });
      }

      if (data.roles.includes('student')) {
        const roll = data.roll_number || `STU-${Date.now().toString().slice(-6)}`;
        const student = await Student.create(
          {
            user_id: user.id,
            roll_number: roll,
            dob: data.dob || null,
            address: data.address || null,
            guardian_name: data.guardian_name || null,
            guardian_phone: data.guardian_phone || null,
            guardian_email: data.guardian_email || null,
          },
          { transaction: t }
        );

        if (data.group_id) {
          await Enrollment.create(
            {
              student_id: student.id,
              group_id: data.group_id,
              academic_session: cfg.academicSession || '2026-27',
              status: 'active',
            },
            { transaction: t }
          );
        }
      }
    });

    const fullUser = await User.findByPk(createdUserId, {
      include: [
        { model: Role, as: 'roles', through: { attributes: [] } },
        { model: Student, as: 'studentProfile' },
      ],
    });

    await logActivity({ userId: req.authUser.id, action: 'create', entityType: 'user', entityId: createdUserId, details: { roles: data.roles } });
    return res.status(201).json({ item: serializeUser(fullUser), message: 'User created' });
  } catch (err) {
    return next(err);
  }
});

/**
 * PUT /api/users/:id
 */
router.put('/:id', requireAuth, requirePermission('users:manage'), validateBody(updateUserSchema), async (req, res, next) => {
  try {
    const user = await User.findByPk(req.params.id, {
      include: [
        { model: Role, as: 'roles', through: { attributes: [] } },
        { model: Student, as: 'studentProfile' },
      ],
    });
    if (!user) return sendError(res, 404, 'NOT_FOUND', 'User not found');

    const data = req.validatedBody;
    const shortcut = req.app.locals.demo?.accounts.get(user.id);
    if (shortcut && (data.is_active === false || (data.email && data.email.toLowerCase() !== shortcut.email)
        || (data.roles && (data.roles.length !== 1 || data.roles[0] !== shortcut.role)))) {
      return sendError(res, 409, 'DEMO_ACCOUNT', 'Demo sign-in accounts must keep their email, role and active status.');
    }
    if (data.roles) {
      const currentRoles = (user.roles || []).map((r) => r.name);
      const isCurrentlyStudent = currentRoles.includes('student') || Boolean(user.studentProfile);
      const wantsStudent = data.roles.includes('student');
      const wantsStaff = data.roles.includes('teacher') || data.roles.includes('admin');
      if (isCurrentlyStudent && (wantsStaff || !wantsStudent)) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'Student accounts cannot be changed to Teacher or Admin');
      }
      if (!isCurrentlyStudent && wantsStudent) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'Teacher or Admin accounts cannot be changed to Student');
      }
    }
    await sequelize.transaction(async (t) => {
      await user.update(
        {
          name: data.name ?? user.name,
          email: data.email ? data.email.toLowerCase() : user.email,
          phone: data.phone !== undefined ? data.phone : user.phone,
          is_active: data.is_active !== undefined ? data.is_active : user.is_active,
        },
        { transaction: t }
      );

      if (data.roles) {
        await UserRole.destroy({ where: { user_id: user.id }, transaction: t });
        for (const roleName of data.roles) {
          const [role] = await Role.findOrCreate({
            where: { name: roleName },
            defaults: { name: roleName },
            transaction: t,
          });
          await UserRole.create({ user_id: user.id, role_id: role.id }, { transaction: t });
        }
      }

      if (user.studentProfile) {
        await user.studentProfile.update(
          {
            roll_number: data.roll_number ?? user.studentProfile.roll_number,
            dob: data.dob !== undefined ? data.dob : user.studentProfile.dob,
            address: data.address !== undefined ? data.address : user.studentProfile.address,
            guardian_name: data.guardian_name !== undefined ? data.guardian_name : user.studentProfile.guardian_name,
            guardian_phone: data.guardian_phone !== undefined ? data.guardian_phone : user.studentProfile.guardian_phone,
            guardian_email: data.guardian_email !== undefined ? data.guardian_email : user.studentProfile.guardian_email,
          },
          { transaction: t }
        );
      }
    });

    const updated = await User.findByPk(user.id, {
      include: [
        { model: Role, as: 'roles', through: { attributes: [] } },
        { model: Student, as: 'studentProfile' },
      ],
    });
    return res.json({ item: serializeUser(updated), message: 'User updated' });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/users/:id/avatar (Admin edits any user's profile image)
 */
router.post('/:id/avatar', requireAuth, requirePermission('users:manage'), avatarUpload.single('avatar'), async (req, res, next) => {
  try {
    if (!req.file) return sendError(res, 400, 'VALIDATION_ERROR', 'Image file is required');
    const user = await User.findByPk(req.params.id);
    if (!user) return sendError(res, 404, 'NOT_FOUND', 'User not found');

    const avatar_path = `/uploads/${req.file.filename}`;
    await user.update({ avatar_path });
    await logActivity({
      userId: req.authUser.id,
      action: 'update',
      entityType: 'user',
      entityId: user.id,
      details: { name: user.name, avatar_path },
    });
    return res.json({ avatar_path, message: 'User profile photo updated' });
  } catch (err) {
    return next(err);
  }
});

/**
 * DELETE /api/users/:id (Soft delete)
 */
router.delete('/:id', requireAuth, requirePermission('users:manage'), async (req, res, next) => {
  try {
    if (Number(req.params.id) === req.authUser.id) {
      return sendError(res, 400, 'SELF_DELETE', 'You cannot delete your own active account');
    }
    const user = await User.findByPk(req.params.id);
    if (!user) return sendError(res, 404, 'NOT_FOUND', 'User not found');

    if (req.app.locals.demo?.accounts.has(user.id)) {
      return sendError(res, 409, 'DEMO_ACCOUNT', 'Demo sign-in accounts cannot be deleted.');
    }
    await user.destroy();
    await logActivity({ userId: req.authUser.id, action: 'delete', entityType: 'user', entityId: user.id });
    return res.json({ message: 'User soft-deleted (recoverable)' });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/users/:id/restore
 */
router.post('/:id/restore', requireAuth, requirePermission('users:manage'), async (req, res, next) => {
  try {
    const user = await User.findByPk(req.params.id, { paranoid: false });
    if (!user) return sendError(res, 404, 'NOT_FOUND', 'User not found');

    await user.restore();
    await logActivity({ userId: req.authUser.id, action: 'restore', entityType: 'user', entityId: user.id });
    return res.json({ message: 'User restored successfully' });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/users/students/import-csv
 * Bulk CSV import: name,email,phone,roll_number,group_id,guardian_name,guardian_phone,password
 */
router.post('/students/import-csv', requireAuth, requirePermission('users:manage'), validateBody(csvImportSchema), async (req, res, next) => {
  try {
    const rows = readCsv(req.validatedBody.csv, ['name', 'email', 'roll_number', 'password']);
    if (rows.some((row) => row.password.length < 6 || !row.name || !row.roll_number || !row.email)) {
      return sendError(res, 400, 'INVALID_CSV', 'Every student needs a name, roll number, email and a password of at least six characters');
    }
    const cfg = await getEffectiveConfig();
    const defaultGroupId = req.validatedBody.default_group_id || null;
    let importedCount = 0;

    await sequelize.transaction(async (t) => {
      const [studentRole] = await Role.findOrCreate({
        where: { name: 'student' },
        defaults: { name: 'student' },
        transaction: t,
      });

      for (const row of rows) {

        const user = await User.create(
          {
            name: row.name,
            email: row.email.toLowerCase(),
            phone: row.phone || null,
            password_hash: await bcrypt.hash(row.password, 10),
            is_active: true,
            token_version: 1,
          },
          { transaction: t }
        );

        await UserRole.create({ user_id: user.id, role_id: studentRole.id }, { transaction: t });

        const student = await Student.create(
          {
            user_id: user.id,
            roll_number: row.roll_number,
            guardian_name: row.guardian_name || null,
            guardian_phone: row.guardian_phone || null,
          },
          { transaction: t }
        );

        const groupId = row.group_id ? Number(row.group_id) : defaultGroupId;
        if (groupId) {
          await Enrollment.create(
            {
              student_id: student.id,
              group_id: groupId,
              academic_session: cfg.academicSession || '2026-27',
              status: 'active',
            },
            { transaction: t }
          );
        }

        importedCount += 1;
      }
    });

    return res.status(201).json({ importedCount, message: `Imported ${importedCount} students` });
  } catch (err) {
    return next(err);
  }
});

async function moveStudent(studentId, targetGroupId, nextStatusOld, academicSession) {
  const student = await Student.findByPk(studentId);
  if (!student) return { error: [404, 'NOT_FOUND', 'Student not found'] };

  const targetGroup = await Group.findByPk(targetGroupId);
  if (!targetGroup) return { error: [404, 'NOT_FOUND', 'Target group not found'] };

  await sequelize.transaction(async (t) => {
    await Enrollment.update(
      { status: nextStatusOld },
      { where: { student_id: student.id, status: 'active' }, transaction: t }
    );

    await Enrollment.create(
      {
        student_id: student.id,
        group_id: targetGroup.id,
        academic_session: academicSession || targetGroup.academic_session,
        status: 'active',
      },
      { transaction: t }
    );
  });

  return { ok: true };
}

const bulkPromoteSchema = z.object({
  source_group_id: z.coerce.number().int().positive(),
  target_group_id: z.coerce.number().int().positive(),
  student_ids: z.array(z.coerce.number().int().positive()).optional(),
  academic_session: z.string().trim().max(30).optional(),
  archive_source: z.boolean().optional().default(false),
});

router.post('/students/bulk-promote', requireAuth, requirePermission('users:manage'), validateBody(bulkPromoteSchema), async (req, res, next) => {
  try {
    const { source_group_id, target_group_id, student_ids, academic_session, archive_source } = req.validatedBody;
    if (source_group_id === target_group_id) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Source and target groups must be different');
    }

    const [sourceGroup, targetGroup] = await Promise.all([
      Group.findByPk(source_group_id),
      Group.findByPk(target_group_id),
    ]);
    if (!sourceGroup || !targetGroup) {
      return sendError(res, 404, 'NOT_FOUND', 'Source or target group not found');
    }

    const enrWhere = { group_id: source_group_id, status: 'active' };
    if (Array.isArray(student_ids) && student_ids.length > 0) {
      enrWhere.student_id = { [Op.in]: student_ids };
    }

    const activeEnrollments = await Enrollment.findAll({ where: enrWhere });
    if (activeEnrollments.length === 0) {
      return sendError(res, 400, 'NO_STUDENTS', 'No active students found to promote in the selected group');
    }

    const stuIds = [...new Set(activeEnrollments.map((e) => e.student_id))];
    const nextSession = academic_session || targetGroup.academic_session;

    await sequelize.transaction(async (t) => {
      await Enrollment.update(
        { status: 'promoted' },
        { where: { group_id: source_group_id, status: 'active', student_id: { [Op.in]: stuIds } }, transaction: t }
      );

      await Enrollment.bulkCreate(
        stuIds.map((sid) => ({
          student_id: sid,
          group_id: targetGroup.id,
          academic_session: nextSession,
          status: 'active',
        })),
        { transaction: t }
      );

      if (archive_source) {
        await sourceGroup.update({ is_archived: true }, { transaction: t });
      }
    });

    await logActivity({
      userId: req.authUser.id,
      action: 'BULK_PROMOTE',
      entityType: 'Group',
      entityId: targetGroup.id,
      details: {
        source_group_id,
        target_group_id,
        promoted_count: stuIds.length,
        archive_source,
      },
    });

    return res.json({
      promoted_count: stuIds.length,
      source_group_id,
      target_group_id,
      message: `${stuIds.length} student(s) promoted successfully`,
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/students/:studentId/promote', requireAuth, requirePermission('users:manage'), validateBody(moveStudentSchema), async (req, res, next) => {
  try {
    const result = await moveStudent(
      req.params.studentId,
      req.validatedBody.target_group_id,
      'promoted',
      req.validatedBody.academic_session
    );
    if (result.error) return sendError(res, ...result.error);
    return res.json({ message: 'Student promoted successfully' });
  } catch (err) {
    return next(err);
  }
});

router.post('/students/:studentId/transfer', requireAuth, requirePermission('users:manage'), validateBody(moveStudentSchema), async (req, res, next) => {
  try {
    const result = await moveStudent(
      req.params.studentId,
      req.validatedBody.target_group_id,
      'transferred',
      req.validatedBody.academic_session
    );
    if (result.error) return sendError(res, ...result.error);
    return res.json({ message: 'Student transferred successfully' });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
