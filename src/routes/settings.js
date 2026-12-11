const express = require('express');
const { z } = require('zod');
const { Setting } = require('../db/models');
const { requireAuth, requirePermission } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const {
  getEffectiveConfig,
  saveConfigFile,
  formatSettingsRow,
  normalizeModules,
} = require('../config/instituteConfig');
const { getPreset } = require('../config/presets');
const { logActivity } = require('../utils/activityLogger');
const { createImageUpload } = require('../utils/upload');
const { sendError } = require('../utils/errors');

const router = express.Router();
const logoUpload = createImageUpload(2);

const updateSettingsSchema = z.object({
  instituteName: z.string().trim().min(2).max(200).optional(),
  shortCode: z.string().trim().min(1).max(8).optional(),
  address: z.string().trim().max(500).optional(),
  phone: z.string().trim().max(50).optional(),
  email: z.string().trim().email().or(z.literal('')).optional(),
  grading: z.enum(['percentage', 'letter', 'cgpa']).optional(),
  academicSession: z.string().trim().min(2).max(64).optional(),
  lowAttendanceThreshold: z.coerce.number().int().min(1).max(100).optional(),
  parentContact: z.boolean().optional(),
  labels: z.record(z.string()).optional(),
  modules: z.record(z.boolean()).optional(),
  workingDays: z.array(z.string()).optional(),
  holidays: z.array(z.string()).optional(),
});

router.get('/', async (req, res, next) => {
  try {
    const config = await getEffectiveConfig();
    return res.json({ config });
  } catch (err) {
    return next(err);
  }
});

router.put(
  '/',
  requireAuth,
  requirePermission('settings:write'),
  validateBody(updateSettingsSchema),
  async (req, res, next) => {
    try {
      const row = await Setting.findOne({ order: [['id', 'ASC']] });
      if (!row) {
        return sendError(res, 404, 'SETTINGS_NOT_FOUND', 'Institute settings not initialized');
      }

      const current = formatSettingsRow(row);
      const body = req.validatedBody;
      const preset = getPreset(current.instituteType);

      const nextLabels = body.labels ? { ...current.labels, ...body.labels } : current.labels;
      const nextModules = body.modules
        ? normalizeModules({ ...current.modules, ...body.modules }, preset.modules)
        : current.modules;

      await row.update({
        institute_name: body.instituteName ?? current.instituteName,
        short_code: (body.shortCode ?? current.shortCode).toUpperCase(),
        address: body.address ?? current.address,
        phone: body.phone ?? current.phone,
        email: body.email ?? current.email,
        grading_type: body.grading ?? current.grading,
        academic_session: body.academicSession ?? current.academicSession,
        low_attendance_threshold: body.lowAttendanceThreshold ?? current.lowAttendanceThreshold,
        parent_contact: body.parentContact ?? current.parentContact,
        labels_json: JSON.stringify(nextLabels),
        modules_json: JSON.stringify(nextModules),
        working_days_json: JSON.stringify(body.workingDays ?? current.workingDays),
        holidays_json: JSON.stringify(body.holidays ?? current.holidays),
      });

      const updatedConfig = formatSettingsRow(row);
      saveConfigFile(updatedConfig);
      await logActivity({ userId: req.authUser.id, action: 'update', entityType: 'settings', entityId: row.id });

      return res.json({
        message: 'Institute settings updated',
        config: updatedConfig,
      });
    } catch (err) {
      return next(err);
    }
  }
);

router.post(
  '/logo',
  requireAuth,
  requirePermission('settings:write'),
  logoUpload.single('logo'),
  async (req, res, next) => {
    try {
      if (!req.file) {
        return sendError(res, 400, 'LOGO_REQUIRED', 'Please choose a PNG, JPG, or WebP logo image');
      }
      const row = await Setting.findOne({ order: [['id', 'ASC']] });
      if (!row) {
        return sendError(res, 404, 'SETTINGS_NOT_FOUND', 'Institute settings not initialized');
      }
      const logoPath = `/uploads/${req.file.filename}`;
      await row.update({ logo_path: logoPath });
      const updatedConfig = formatSettingsRow(row);
      saveConfigFile(updatedConfig);
      await logActivity({ userId: req.authUser.id, action: 'update', entityType: 'settings_logo', entityId: row.id });
      return res.json({
        message: 'Institute logo updated',
        logo_path: logoPath,
        config: updatedConfig,
      });
    } catch (err) {
      return next(err);
    }
  }
);

module.exports = router;
