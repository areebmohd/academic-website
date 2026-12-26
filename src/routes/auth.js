const express = require('express');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const { Op } = require('sequelize');
const { z } = require('zod');
const { sequelize, User, Role, PasswordReset } = require('../db/models');
const { requireAuth } = require('../middleware/auth');
const { ensureCsrfToken } = require('../middleware/csrf');
const { validateBody } = require('../middleware/validate');
const { getPermissionsForRoles } = require('../auth/permissions');
const { getEffectiveConfig } = require('../config/instituteConfig');
const { sendMail } = require('../utils/mailer');
const { sendError } = require('../utils/errors');

const router = express.Router();

const isTest = process.env.NODE_ENV === 'test';

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isTest ? 1000 : 25,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => sendError(res, 429, 'RATE_LIMITED', 'Too many attempts, please try again later'),
});

const loginSchema = z.object({
  identifier: z.string().trim().min(1).optional(),
  email: z.string().trim().min(1).optional(),
  password: z.string().min(1),
}).refine((d) => Boolean(d.identifier || d.email), {
  message: 'Email or phone is required',
});

const changePasswordSchema = z.object({
  current_password: z.string().min(1),
  new_password: z.string().min(6).max(128),
});

const forgotSchema = z.object({
  email: z.string().trim().email(),
});

const resetSchema = z.object({
  email: z.string().trim().email(),
  otp: z.string().trim().length(6),
  new_password: z.string().min(6).max(128),
});

router.get('/csrf', (req, res) => {
  const csrfToken = ensureCsrfToken(req);
  return res.json({ csrfToken });
});

const roleSchema = z.object({ role: z.enum(['admin', 'teacher', 'student']) }).strict();
router.post('/login', authLimiter, (req, res, next) =>
  validateBody(req.app.locals.demo ? roleSchema : loginSchema)(req, res, next), async (req, res, next) => {
  try {
    const demo = req.app.locals.demo;
    const rawId = (req.validatedBody.identifier || req.validatedBody.email || '').trim();
    const { password } = req.validatedBody;
    const normalizedEmail = rawId.toLowerCase();

    const user = await User.findOne({
      where: demo ? { id: demo.roleIds.get(req.validatedBody.role) } : {
        [Op.or]: [{ email: normalizedEmail }, { phone: rawId }],
      },
      include: [{ model: Role, as: 'roles', through: { attributes: [] } }],
    });

    if (!user || (!demo && !await bcrypt.compare(password, user.password_hash))) {
      return sendError(res, 401, 'INVALID_CREDENTIALS', 'Invalid email/phone or password');
    }

    if (!user.is_active) {
      return sendError(res, 403, 'ACCOUNT_DISABLED', 'Your account has been disabled by the administrator');
    }

    const roleNames = (user.roles || []).map((r) => r.name);
    const csrfToken = req.session.csrfToken;
    await new Promise((resolve, reject) => req.session.regenerate((err) => err ? reject(err) : resolve()));
    req.session.csrfToken = csrfToken;
    req.session.user = {
      id: user.id,
      tokenVersion: user.token_version,
    };

    return res.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        roles: roleNames,
        permissions: getPermissionsForRoles(roleNames),
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/logout', (req, res) => {
  req.session.destroy((err) => {
    if (err) return sendError(res, 500, 'LOGOUT_FAILED', 'Failed to log out');
    res.clearCookie('connect.sid');
    return res.json({ message: 'Logged out successfully' });
  });
});

router.post('/logout-all', requireAuth, async (req, res, next) => {
  try {
    await User.increment('token_version', { by: 1, where: { id: req.authUser.id } });
    req.session.destroy(() => {
      res.clearCookie('connect.sid');
      return res.json({ message: 'Logged out from all active sessions' });
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/change-password', requireAuth, validateBody(changePasswordSchema), async (req, res, next) => {
  try {
    const { current_password, new_password } = req.validatedBody;
    const user = await User.findByPk(req.authUser.id);
    if (!user || !await bcrypt.compare(current_password, user.password_hash)) {
      return sendError(res, 401, 'INVALID_PASSWORD', 'Current password is incorrect');
    }

    const nextHash = await bcrypt.hash(new_password, 10);
    const nextVersion = user.token_version + 1;
    await user.update({ password_hash: nextHash, token_version: nextVersion });
    req.session.user.tokenVersion = nextVersion;

    return res.json({ message: 'Password updated successfully' });
  } catch (err) {
    return next(err);
  }
});

router.post('/forgot-password', authLimiter, validateBody(forgotSchema), async (req, res, next) => {
  try {
    const email = req.validatedBody.email.toLowerCase();
    const user = await User.findOne({ where: { email, is_active: true } });

    let devOtp = null;
    if (user) {
      const otp = String(require('node:crypto').randomInt(100000, 1000000));
      const otpHash = await bcrypt.hash(otp, 8);
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

      await PasswordReset.create({
        user_id: user.id,
        otp_hash: otpHash,
        expires_at: expiresAt,
      });

      await sendMail({
        to: user.email,
        subject: 'Password Reset OTP',
        text: `Your password reset OTP is ${otp}. It expires in 15 minutes.`,
      });

      if (process.env.NODE_ENV !== 'production' && !process.env.SMTP_HOST) {
        devOtp = otp;
      }
    }

    return res.json({
      message: 'If an account matches that email, an OTP has been sent.',
      ...(devOtp ? { devOtp } : {}),
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/reset-password', authLimiter, validateBody(resetSchema), async (req, res, next) => {
  try {
    const { email, otp, new_password } = req.validatedBody;
    const user = await User.findOne({ where: { email: email.toLowerCase(), is_active: true } });
    if (!user) {
      return sendError(res, 400, 'INVALID_OTP', 'Invalid or expired OTP');
    }

    const latestReset = await PasswordReset.findOne({
      where: {
        user_id: user.id,
        used_at: null,
        expires_at: { [Op.gt]: new Date() },
      },
      order: [['id', 'DESC']],
    });

    if (!latestReset || !await bcrypt.compare(otp, latestReset.otp_hash)) {
      return sendError(res, 400, 'INVALID_OTP', 'Invalid or expired OTP');
    }

    const password_hash = await bcrypt.hash(new_password, 10);
    await sequelize.transaction(async (transaction) => {
      const [used] = await PasswordReset.update({ used_at: new Date() }, {
        where: { user_id: user.id, used_at: null, id: { [Op.lte]: latestReset.id } }, transaction,
      });
      if (!used) throw Object.assign(new Error('Invalid or expired OTP'), { status: 400, code: 'INVALID_OTP' });
      await user.update({ password_hash, token_version: user.token_version + 1 }, { transaction });
    });

    return res.json({ message: 'Password has been reset successfully' });
  } catch (err) {
    return next(err);
  }
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const config = await getEffectiveConfig();
    return res.json({
      user: req.authUser,
      config,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
