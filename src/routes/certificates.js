const { registerEdit, checkEdit } = require('../middleware/edit');
const { teachesStudent } = require('../auth/scope');
const express = require('express');
const crypto = require('crypto');
const { Op } = require('sequelize');
const { z } = require('zod');
const { CertificateTemplate, Certificate, Student, User } = require('../db/models');
const { requireAuth, requirePermission, requireFeature } = require('../middleware/auth');
const { hasPermission } = require('../auth/permissions');
const { getEffectiveConfig } = require('../config/instituteConfig');
const { createImageUpload } = require('../utils/upload');
const {
  DEFAULT_POSITIONS,
  parsePositions,
  checkCertificateEligibility,
  streamCertificatesPdf,
} = require('../utils/certificates');
const { logActivity } = require('../utils/activityLogger');
const { sendError } = require('../utils/errors');

const router = express.Router();
const imgUpload = createImageUpload(5);

function generateCertId() {
  const year = new Date().getFullYear();
  const code = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `CERT-${year}-${code}`;
}

/**
 * Public JSON verification endpoint (works for QR verification).
 */
router.get('/verify/:certId', async (req, res, next) => {
  try {
    const cert = await Certificate.findOne({ where: { cert_id: req.params.certId } });
    const cfg = await getEffectiveConfig();
    if (!cert || cert.status !== 'approved') {
      return res.json({ valid: false, status: cert ? cert.status : 'not_found' });
    }
    return res.json({
      valid: true,
      status: cert.status,
      certificate: {
        cert_id: cert.cert_id,
        student_name: cert.student_name,
        course_title: cert.course_title,
        issue_date: cert.issue_date,
        institute_name: cfg.instituteName,
      },
    });
  } catch (err) {
    return next(err);
  }
});

// All management/issuance routes respect the certificates feature flag
router.use(requireFeature('certificates'));

router.get('/templates', requireAuth, async (req, res, next) => {
  try {
    const items = await CertificateTemplate.findAll({ order: [['id', 'DESC']] });
    return res.json({ items, defaultPositions: DEFAULT_POSITIONS });
  } catch (err) {
    return next(err);
  }
});

router.post(
  '/templates',
  requireAuth,
  requirePermission('certificates:template_manage'),
  imgUpload.fields([
    { name: 'background_image', maxCount: 1 },
    { name: 'logo', maxCount: 1 },
    { name: 'signature', maxCount: 1 },
  ]),
  async (req, res, next) => {
    try {
      const name = (req.body?.name || '').trim();
      if (!name) return sendError(res, 400, 'VALIDATION_ERROR', 'Template name is required');

      let positions = DEFAULT_POSITIONS;
      if (req.body?.positions) {
        positions = typeof req.body.positions === 'string' ? JSON.parse(req.body.positions) : req.body.positions;
      }

      const bgFile = req.files?.background_image?.[0];
      const logoFile = req.files?.logo?.[0];
      const sigFile = req.files?.signature?.[0];

      const item = await CertificateTemplate.create({
        name,
        background_image_path: bgFile ? `/uploads/${bgFile.filename}` : null,
        logo_path: logoFile ? `/uploads/${logoFile.filename}` : null,
        signature_path: sigFile ? `/uploads/${sigFile.filename}` : null,
        body_text:
          req.body?.body_text !== undefined
            ? req.body.body_text
            : 'This is to certify that {{student_name}} has successfully completed {{course_title}}.',
        positions_json: JSON.stringify(positions),
        min_attendance_pct: Number(req.body?.min_attendance_pct ?? 75),
        min_marks_pct: Number(req.body?.min_marks_pct ?? 40),
      });

      return res.status(201).json({ item, message: 'Certificate template created' });
    } catch (err) {
      return next(err);
    }
  }
);

router.put(
  '/templates/:id',
  requireAuth,
  requirePermission('certificates:template_manage'),
  async (req, res, next) => {
    try {
      const item = await CertificateTemplate.findByPk(req.params.id);
      if (!item) return sendError(res, 404, 'TEMPLATE_NOT_FOUND', 'Certificate template not found');

      const updates = {};
      if (req.body?.name !== undefined) {
        const nm = String(req.body.name).trim();
        if (!nm) return sendError(res, 400, 'VALIDATION_ERROR', 'Template name cannot be empty');
        updates.name = nm;
      }
      if (req.body?.body_text !== undefined) {
        updates.body_text = String(req.body.body_text);
      }
      for (const field of ['min_attendance_pct', 'min_marks_pct']) {
        if (req.body?.[field] === undefined) continue;
        const value = Number(req.body[field]);
        if (!Number.isInteger(value) || value < 0 || value > 100) {
          return sendError(res, 400, 'VALIDATION_ERROR', 'Percentages must be whole numbers between 0 and 100');
        }
        updates[field] = value;
      }
      if (req.body?.positions !== undefined) {
        const nextPos = typeof req.body.positions === 'string' ? JSON.parse(req.body.positions) : req.body.positions;
        updates.positions_json = JSON.stringify(nextPos);
      }

      await item.update(updates);
      await logActivity({
        userId: req.authUser.id,
        action: 'update',
        entityType: 'certificate_template',
        entityId: item.id,
      });

      return res.json({ message: 'Certificate template updated', item });
    } catch (err) {
      return next(err);
    }
  }
);

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const isAdmin = hasPermission(req.authUser.roles, 'certificates:approve');
    const isTeacher = hasPermission(req.authUser.roles, 'certificates:request');
    const where = {};

    if (!isAdmin && !isTeacher) {
      const stu = await Student.findOne({ where: { user_id: req.authUser.id } });
      if (!stu) return res.json({ items: [] });
      where.student_id = stu.id;
      where.status = 'approved';
    } else if (!isAdmin && isTeacher) {
      where.requested_by = req.authUser.id;
    }

    const items = await Certificate.findAll({
      where,
      include: [
        { model: CertificateTemplate, as: 'template', attributes: ['id', 'name'] },
        { model: Student, as: 'student', include: [{ model: User, as: 'user', attributes: ['id', 'name'] }] },
      ],
      order: [['id', 'DESC']],
    });

    return res.json({ items });
  } catch (err) {
    return next(err);
  }
});

const requestCertSchema = z.object({
  template_id: z.coerce.number().int().positive(),
  student_id: z.coerce.number().int().positive().nullable().optional(),
  student_name: z.string().trim().min(1).max(150).optional(),
  course_title: z.string().trim().min(1).max(200),
  issue_date: z.string().trim().min(4).max(30),
  override_eligibility: z.boolean().optional().default(false),
});

router.post('/request', requireAuth, async (req, res, next) => {
  try {
    const canApprove = hasPermission(req.authUser.roles, 'certificates:approve');
    const canRequest = hasPermission(req.authUser.roles, 'certificates:request');
    if (!canApprove && !canRequest) {
      return sendError(res, 403, 'FORBIDDEN', 'Missing permission to request or issue certificates');
    }

    const parsed = requestCertSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid certificate request', parsed.error.flatten());
    }

    const data = parsed.data;
    const template = await CertificateTemplate.findByPk(data.template_id);
    if (!template) return sendError(res, 404, 'NOT_FOUND', 'Certificate template not found');

    let resolvedName = data.student_name || '';
    if (data.student_id) {
      if (!await teachesStudent(req.authUser, data.student_id)) return sendError(res, 403, 'FORBIDDEN', 'Student not assigned');
      const stu = await Student.findByPk(data.student_id, { include: [{ model: User, as: 'user' }] });
      if (!stu) return sendError(res, 404, 'NOT_FOUND', 'Student not found');
      resolvedName = resolvedName || stu.user?.name || '';

      const elig = await checkCertificateEligibility(stu.id, template);
      if (!elig.eligible && !(canApprove && data.override_eligibility)) {
        return sendError(res, 400, 'NOT_ELIGIBLE', 'Student does not meet certificate eligibility rules', elig);
      }
    }

    if (!resolvedName) {
      const tplPos = parsePositions(template.positions_json);
      if (tplPos.studentName?.enabled === false) {
        resolvedName = 'Recipient';
      } else {
        return sendError(res, 400, 'VALIDATION_ERROR', 'Student name is required');
      }
    }

    const item = await Certificate.create({
      cert_id: generateCertId(),
      template_id: template.id,
      student_id: data.student_id || null,
      course_title: data.course_title,
      student_name: resolvedName,
      issue_date: data.issue_date,
      status: canApprove ? 'approved' : 'requested',
      requested_by: req.authUser.id,
      approved_by: canApprove ? req.authUser.id : null,
    });

    return res.status(201).json({
      item,
      message: canApprove ? 'Certificate issued and approved' : 'Certificate request submitted for admin approval',
    });
  } catch (err) {
    return next(err);
  }
});

const bulkIssueSchema = z.object({
  template_id: z.coerce.number().int().positive(),
  course_title: z.string().trim().min(1).max(200),
  issue_date: z.string().trim().min(4).max(30),
  entries: z
    .array(
      z.object({
        student_id: z.coerce.number().int().positive().nullable().optional(),
        student_name: z.string().trim().min(1).max(150),
      })
    )
    .min(1),
});

router.post('/bulk-issue', requireAuth, requirePermission('certificates:approve'), async (req, res, next) => {
  try {
    const parsed = bulkIssueSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid bulk certificate payload', parsed.error.flatten());
    }

    const { template_id, course_title, issue_date, entries } = parsed.data;
    const template = await CertificateTemplate.findByPk(template_id);
    if (!template) return sendError(res, 404, 'NOT_FOUND', 'Template not found');

    const rows = [];
    for (const entry of entries) {
      if (entry.student_id) {
        const student = await Student.findByPk(entry.student_id, { include: [{ model: User, as: 'user' }] });
        if (!student?.user) return sendError(res, 400, 'INVALID_STUDENT', 'Unknown student');
        const eligibility = await checkCertificateEligibility(student.id, template);
        if (!eligibility.eligible) return sendError(res, 400, 'NOT_ELIGIBLE', 'Student does not meet eligibility rules');
        entry.student_name = student.user.name;
      }
      rows.push({
        cert_id: generateCertId(),
        template_id: template.id,
        student_id: entry.student_id || null,
        course_title,
        student_name: entry.student_name,
        issue_date,
        status: 'approved',
        requested_by: req.authUser.id,
        approved_by: req.authUser.id,
      });
    }
    const created = await Certificate.bulkCreate(rows, { validate: true });

    return res.status(201).json({ items: created, issuedCount: created.length, message: `Issued ${created.length} certificates` });
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/approve', requireAuth, requirePermission('certificates:approve'), async (req, res, next) => {
  try {
    const cert = await Certificate.findByPk(req.params.id);
    if (!cert) return sendError(res, 404, 'NOT_FOUND', 'Certificate not found');
    await cert.update({ status: 'approved', approved_by: req.authUser.id });
    await logActivity({ userId: req.authUser.id, action: 'approve', entityType: 'certificate', entityId: cert.id, details: { cert_id: cert.cert_id } });
    return res.json({ item: cert, message: 'Certificate approved' });
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/reissue', requireAuth, requirePermission('certificates:issue'), async (req, res, next) => {
  try {
    const cert = await Certificate.findByPk(req.params.id);
    if (!cert) return sendError(res, 404, 'NOT_FOUND', 'Certificate not found');
    await cert.update({ reissue_count: cert.reissue_count + 1 });
    await logActivity({ userId: req.authUser.id, action: 'reissue', entityType: 'certificate', entityId: cert.id, details: { cert_id: cert.cert_id, reissue_count: cert.reissue_count } });
    return res.json({ item: cert, message: `Certificate re-issued (count: ${cert.reissue_count})` });
  } catch (err) {
    return next(err);
  }
});

router.get('/:id/pdf', requireAuth, async (req, res, next) => {
  try {
    const cert = await Certificate.findByPk(req.params.id, {
      include: [
        { model: CertificateTemplate, as: 'template' },
        { model: Student, as: 'student' },
      ],
    });
    if (!cert || cert.status !== 'approved') {
      return sendError(res, 404, 'NOT_FOUND', 'Approved certificate not found');
    }

    const canAccess = hasPermission(req.authUser.roles, 'certificates:approve')
      || (hasPermission(req.authUser.roles, 'certificates:request') && cert.requested_by === req.authUser.id)
      || cert.student?.user_id === req.authUser.id;
    if (!canAccess) {
      return sendError(res, 403, 'FORBIDDEN', 'You can only download your own certificate');
    }

    const config = await getEffectiveConfig();
    const baseUrl = process.env.BASE_URL || `${req.protocol}://${req.get('host')}`;
    return streamCertificatesPdf(res, {
      config,
      template: cert.template,
      certs: [cert],
      baseUrl,
      filename: `${cert.cert_id}.pdf`,
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/bulk-pdf', requireAuth, requirePermission('certificates:issue'), async (req, res, next) => {
  try {
    const certIds = Array.isArray(req.body?.cert_ids) ? req.body.cert_ids : [];
    if (certIds.length === 0) return sendError(res, 400, 'VALIDATION_ERROR', 'Provide cert_ids array');

    const certs = await Certificate.findAll({
      where: { id: { [Op.in]: certIds }, status: 'approved' },
      include: [{ model: CertificateTemplate, as: 'template' }],
      order: [['id', 'ASC']],
    });

    if (certs.length === 0) return sendError(res, 404, 'NOT_FOUND', 'No approved certificates found');
    const config = await getEffectiveConfig();
    const baseUrl = process.env.BASE_URL || `${req.protocol}://${req.get('host')}`;
    return streamCertificatesPdf(res, {
      config,
      template: certs[0].template,
      certs,
      baseUrl,
      filename: `certificates-batch-${Date.now()}.pdf`,
    });
  } catch (err) {
    return next(err);
  }
});

registerEdit(router, '/:id', Certificate, requestCertSchema.pick({ course_title: true, issue_date: true })
  .extend({ issue_date: z.iso.date() }), {
  permission: ['certificates:approve', 'certificates:request'],
  owns: (user, row) => user.roles.includes('admin') || row.requested_by === user.id,
  prepare(row) { checkEdit(row.status === 'requested', 'Issued certificates are locked'); },
});

module.exports = router;
