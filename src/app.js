const path = require('path');
const express = require('express');
const session = require('express-session');
const pinoHttp = require('pino-http');
const logger = require('./utils/logger');
const SequelizeStore = require('connect-session-sequelize')(session.Store);
const { sequelize } = require('./db/sequelize');
const uploads = require('./routes/uploads');
const { csrfProtect } = require('./middleware/csrf');
const { sendError } = require('./utils/errors');

const setupRoutes = require('./routes/setup');
const authRoutes = require('./routes/auth');
const settingsRoutes = require('./routes/settings');
const groupsRoutes = require('./routes/groups');
const subjectsRoutes = require('./routes/subjects');
const timetableRoutes = require('./routes/timetable');
const usersRoutes = require('./routes/users');
const profileRoutes = require('./routes/profile');
const attendanceRoutes = require('./routes/attendance');
const noticesRoutes = require('./routes/notices');
const assignmentsRoutes = require('./routes/assignments');
const quizzesRoutes = require('./routes/quizzes');
const resultsRoutes = require('./routes/results');
const feesRoutes = require('./routes/fees');
const certificatesRoutes = require('./routes/certificates');
const documentsRoutes = require('./routes/documents');
const reportsRoutes = require('./routes/reports');
const calendarRoutes = require('./routes/calendar');
const leavesRoutes = require('./routes/leaves');
const syllabusRoutes = require('./routes/syllabus');
const ptmRoutes = require('./routes/ptm');
const teacherAttendanceRoutes = require('./routes/teacherAttendance');
const salariesRoutes = require('./routes/salaries');
const { Certificate } = require('./db/models');
const { getEffectiveConfig } = require('./config/instituteConfig');

function stripDemoDetails(req, res, next) {
  if (req.app.locals.demo && req.body) {
    for (const key of ['email', 'phone', 'dob', 'address', 'guardian_name', 'guardian_phone',
      'guardian_email', 'instituteName', 'shortCode']) delete req.body[key];
  }
  next();
}

function createApp() {
  const app = express();
  const production = process.env.NODE_ENV === 'production';
  if (production && (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32 || process.env.SESSION_SECRET.startsWith('change-this'))) {
    throw new Error('Set a unique SESSION_SECRET of at least 32 characters');
  }

  if (process.env.TRUST_PROXY === 'true') {
    app.set('trust proxy', 1);
  }

  if (process.env.NODE_ENV !== 'test') {
    app.use(pinoHttp({ logger }));
  }

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));

  app.use(
    session({
      secret: process.env.SESSION_SECRET || 'dev-change-this-secret-in-production',
      store: production ? new SequelizeStore({ db: sequelize, tableName: 'sessions' }) : undefined,
      resave: false,
      saveUninitialized: false,
      cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production' && process.env.COOKIE_SECURE !== 'false',
        maxAge: 1000 * 60 * 60 * 8,
      },
    })
  );

  app.use('/uploads', uploads);
  app.use(express.static(path.resolve(__dirname, '../public')));

  // CSRF protection on all mutating /api routes
  app.use('/api', csrfProtect);
  app.use('/api', (req, res, next) => {
    if (!app.locals.demo || ['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    if (req.is('multipart/form-data') || req.body?.proof || req.body?.invite || /(?:https?:|www\.|data:|javascript:|upi:|chat\.whatsapp\.com)/i.test(JSON.stringify(req.body))) {
      return res.status(403).json({ message: 'External links and uploads are disabled in this demo.' });
    }
    next();
  });
  // The public demo is shared. Keep sample contact details fixed even for direct API calls.
  app.put(['/api/profile', '/api/users/:id', '/api/settings'], stripDemoDetails);
  app.post('/api/users', stripDemoDetails, (req, res, next) => {
    if (app.locals.demo && req.body) {
      const { randomUUID } = require('node:crypto');
      req.body.email = 'sample-' + randomUUID() + '@example.invalid';
      req.body.password = randomUUID();
    }
    next();
  });

  app.use('/api/setup', setupRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/settings', settingsRoutes);
  app.use('/api/groups', groupsRoutes);
  app.use('/api/subjects', subjectsRoutes);
  app.use('/api/timetable', timetableRoutes);
  app.use('/api/users', usersRoutes);
  app.use('/api/profile', profileRoutes);
  app.use('/api/attendance', attendanceRoutes);
  app.use('/api/notices', noticesRoutes);
  app.use('/api/assignments', assignmentsRoutes);
  app.use('/api/quizzes', quizzesRoutes);
  app.use('/api/results', resultsRoutes);
  app.use('/api/manual', require('./routes/manual'));
  app.use('/api/fees', feesRoutes);
  app.use('/api/certificates', certificatesRoutes);
  app.use('/api/documents', documentsRoutes);
  app.use('/api/reports', reportsRoutes);
  app.use('/api/calendar', calendarRoutes);
  app.use('/api/leaves', leavesRoutes);
  app.use('/api/syllabus', syllabusRoutes);
  app.use('/api/ptm', ptmRoutes);
  app.use('/api/teacher-attendance', teacherAttendanceRoutes);
  app.use('/api/salaries', salariesRoutes);

  // Public QR verification page (/verify/:certId) — no private data exposed
  app.get('/verify/:certId', async (req, res) => {
    try {
      const cert = await Certificate.findOne({ where: { cert_id: req.params.certId } });
      const cfg = await getEffectiveConfig();
      const valid = Boolean(cert && cert.status === 'approved');
      const esc = (v) => String(v || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

      return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Certificate Verification — ${esc(cfg.instituteName)}</title>
  <link rel="stylesheet" href="/css/style.css" />
</head>
<body class="auth-panel" style="min-height:100vh;">
  <div class="auth-card" style="max-width:520px;text-align:center;">
    <h2 style="margin-bottom:8px;">${esc(cfg.instituteName)}</h2>
    <p style="color:var(--muted);margin-bottom:20px;">Official Certificate Verification</p>
    ${
      valid
        ? `<span class="badge badge-success" style="font-size:14px;padding:8px 16px;margin-bottom:18px;">VALID CERTIFICATE</span>
           <div class="profile-grid" style="text-align:left;margin-top:16px;">
             <div class="profile-field"><span>Certificate ID</span><strong>${esc(cert.cert_id)}</strong></div>
             <div class="profile-field"><span>Recipient Name</span><strong>${esc(cert.student_name)}</strong></div>
             <div class="profile-field"><span>Course / Title</span><strong>${esc(cert.course_title)}</strong></div>
             <div class="profile-field"><span>Issue Date</span><strong>${esc(cert.issue_date)}</strong></div>
           </div>`
        : `<span class="badge badge-danger" style="font-size:14px;padding:8px 16px;">INVALID OR REVOKED CERTIFICATE</span>
           <p style="margin-top:14px;color:var(--muted);">No valid approved certificate found for ID: ${esc(req.params.certId)}</p>`
    }
  </div>
</body>
</html>`);
    } catch {
      return res.status(500).send('Verification error');
    }
  });

  // Unknown API routes return consistent JSON 404
  app.use('/api', (req, res) => {
    return sendError(res, 404, 'NOT_FOUND', `Route not found: ${req.method} ${req.originalUrl}`);
  });

  // Global error handler
  app.use((err, req, res, next) => {
    logger.error({ err }, 'Unhandled request error');
    if (res.headersSent) return next(err);
    if (err.name === 'MulterError' || err.code === 'UPLOAD_ERROR') {
      return sendError(res, 400, 'UPLOAD_ERROR', err.message);
    }
    if (err.name === 'SequelizeUniqueConstraintError') return sendError(res, 409, 'CONFLICT', 'This record already exists');
    const status = err.status || 500;
    if (status >= 500) return sendError(res, 500, 'INTERNAL_ERROR', 'Could not complete the request');
    const code = err.code || 'INTERNAL_ERROR';
    return sendError(res, status, code, err.message || 'Internal server error', err.details || null);
  });

  return app;
}

module.exports = { createApp };
