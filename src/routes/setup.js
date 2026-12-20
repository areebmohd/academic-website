const express = require('express');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const { sequelize, Setting, User, Role, UserRole } = require('../db/models');
const { INSTITUTE_PRESETS, getPreset } = require('../config/presets');
const { getEffectiveConfig, saveConfigFile, formatSettingsRow, normalizeModules } = require('../config/instituteConfig');
const { createImageUpload } = require('../utils/upload');
const { sendError } = require('../utils/errors');

const router = express.Router();
const upload = createImageUpload(2);

async function isSetupLocked() {
  const adminCount = await User.count({
    include: [{ model: Role, as: 'roles', where: { name: 'admin' }, required: true }],
  });
  if (adminCount > 0) return true;

  const setting = await Setting.findOne({ order: [['id', 'ASC']] });
  return Boolean(setting && setting.is_setup_complete);
}

const setupSchema = z.object({
  instituteType: z.enum(['school', 'tuition', 'college']),
  instituteName: z.string().trim().min(2).max(200),
  shortCode: z.string().trim().min(1).max(8).optional(),
  address: z.string().trim().max(500).optional().default(''),
  phone: z.string().trim().max(50).optional().default(''),
  email: z.string().trim().email().or(z.literal('')).optional().default(''),
  grading: z.enum(['percentage', 'letter', 'cgpa']).optional(),
  academicSession: z.string().trim().min(2).max(64).default('2026-27'),
  lowAttendanceThreshold: z.coerce.number().int().min(1).max(100).default(75),
  labels: z.record(z.string()).optional(),
  modules: z.record(z.boolean()).optional(),
  workingDays: z.array(z.string()).optional(),
  holidays: z.array(z.string()).optional(),
  adminName: z.string().trim().min(2).max(150),
  adminEmail: z.string().trim().email(),
  adminPhone: z.string().trim().max(40).optional().default(''),
  adminPassword: z.string().min(6).max(128),
});

function parseMaybeJson(val) {
  if (typeof val !== 'string') return val;
  try {
    return JSON.parse(val);
  } catch {
    return val;
  }
}

router.get('/status', async (req, res, next) => {
  try {
    const locked = await isSetupLocked();
    const config = await getEffectiveConfig();
    const hasDemoUsers =
      (await User.count({
        where: { email: ['admin@school.edu', 'admin@tuition.edu', 'admin@college.edu'] },
      })) > 0;
    return res.json({
      isSetupComplete: locked,
      hasDemoUsers,
      presets: INSTITUTE_PRESETS,
      config,
    });
  } catch (err) {
    return next(err);
  }
});

router.post(
  '/complete',
  async (req, res, next) => {
    if (await isSetupLocked()) return sendError(res, 403, 'SETUP_LOCKED', 'Setup already completed');
    next();
  },
  upload.fields([{ name: 'logo', maxCount: 1 }, { name: 'signature', maxCount: 1 }]),
  async (req, res, next) => {
    try {
      if (await isSetupLocked()) {
        return sendError(res, 403, 'SETUP_LOCKED', 'First-run setup has already been completed and is locked');
      }

      const raw = {
        ...req.body,
        labels: parseMaybeJson(req.body?.labels),
        modules: parseMaybeJson(req.body?.modules),
        workingDays: parseMaybeJson(req.body?.workingDays),
        holidays: parseMaybeJson(req.body?.holidays),
      };

      const parsed = setupSchema.safeParse(raw);
      if (!parsed.success) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid setup configuration', parsed.error.flatten());
      }

      const data = parsed.data;
      const preset = getPreset(data.instituteType);
      const labels = { ...preset.labels, ...(data.labels || {}) };
      const modules = normalizeModules(data.modules, preset.modules);
      const workingDays = data.workingDays && data.workingDays.length > 0 ? data.workingDays : preset.workingDays;
      const holidays = data.holidays || [];
      const shortCode = (data.shortCode || data.instituteName.slice(0, 2)).toUpperCase();

      const logoFile = req.files?.logo?.[0];
      const sigFile = req.files?.signature?.[0];
      const logoPath = logoFile ? `/uploads/${logoFile.filename}` : null;
      const signaturePath = sigFile ? `/uploads/${sigFile.filename}` : null;

      let createdSetting;
      let createdAdmin;

      await sequelize.transaction({ type: 'IMMEDIATE' }, async (t) => {
        if (sequelize.getDialect() === 'postgres') {
          await sequelize.query('LOCK TABLE settings IN EXCLUSIVE MODE', { transaction: t });
        }
        for (const roleName of ['admin', 'teacher', 'student']) {
          await Role.findOrCreate({ where: { name: roleName }, defaults: { name: roleName }, transaction: t });
        }

        const existingSetting = await Setting.findOne({ order: [['id', 'ASC']], transaction: t });
        if (existingSetting?.is_setup_complete) throw Object.assign(new Error('Setup already completed'), { status: 403, code: 'SETUP_LOCKED' });
        const settingPayload = {
          institute_type: data.instituteType,
          institute_name: data.instituteName,
          short_code: shortCode,
          logo_path: logoPath,
          signature_path: signaturePath,
          address: data.address,
          phone: data.phone,
          email: data.email,
          labels_json: JSON.stringify(labels),
          grading_type: data.grading || preset.grading,
          academic_session: data.academicSession,
          working_days_json: JSON.stringify(workingDays),
          holidays_json: JSON.stringify(holidays),
          modules_json: JSON.stringify(modules),
          parent_contact: preset.parentContact,
          low_attendance_threshold: data.lowAttendanceThreshold,
          is_setup_complete: true,
        };

        createdSetting = existingSetting
          ? await existingSetting.update(settingPayload, { transaction: t })
          : await Setting.create(settingPayload, { transaction: t });

        const passwordHash = await bcrypt.hash(data.adminPassword, 10);
        createdAdmin = await User.create(
          {
            name: data.adminName,
            email: data.adminEmail.toLowerCase(),
            phone: data.adminPhone || null,
            password_hash: passwordHash,
            is_active: true,
            token_version: 1,
          },
          { transaction: t }
        );

        const adminRole = await Role.findOne({ where: { name: 'admin' }, transaction: t });
        await UserRole.create({ user_id: createdAdmin.id, role_id: adminRole.id }, { transaction: t });
      });

      const formattedConfig = formatSettingsRow(createdSetting);
      saveConfigFile(formattedConfig);

      return res.status(201).json({
        message: 'Institute setup completed successfully',
        config: formattedConfig,
        admin: {
          id: createdAdmin.id,
          name: createdAdmin.name,
          email: createdAdmin.email,
          roles: ['admin'],
        },
      });
    } catch (err) {
      return next(err);
    }
  }
);

module.exports = router;
