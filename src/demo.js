const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const express = require('express');

async function start() {
  const roles = ['admin', 'teacher', 'student'];
  const passwords = roles.map(role => process.env['DEMO_' + role.toUpperCase() + '_PASSWORD']);
  if (passwords.some(p => !p || p.length < 16 || Buffer.byteLength(p) > 72)
      || new Set(passwords).size !== roles.length) {
    throw new Error('Configure three distinct demo passwords of 16 to 72 bytes');
  }
  // Always create an isolated snapshot before importing the database or upload modules.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'academic-demo-'));
  Object.assign(process.env, {
    NODE_ENV: 'production', COOKIE_SECURE: 'true', DB_DIALECT: 'sqlite',
    DB_STORAGE: path.join(dir, 'portal.sqlite'), CONFIG_PATH: path.join(dir, 'config.json'),
    UPLOAD_DIR: path.join(dir, 'uploads'), SMTP_HOST: '', LOG_LEVEL: 'warn',
  });
  if (process.env.RENDER_EXTERNAL_URL && !process.env.BASE_URL) {
    process.env.BASE_URL = process.env.RENDER_EXTERNAL_URL;
  }
  const { seedPreset } = require('./db/seed');
  const { createApp } = require('./app');
  await seedPreset('tuition', passwords);
  const app = express();
  app.get('/healthz', (_, res) => {
    res.set('Access-Control-Allow-Origin', '*').set('Cache-Control', 'no-store').json({ ready: true });
  });
  app.use((req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    res.set('X-Robots-Tag', 'noindex, nofollow');
    next();
  });
  app.all(['/setup.html', '/api/auth/forgot-password', '/api/auth/reset-password',
    '/api/auth/change-password', '/api/auth/logout-all', '/api/users/students/import-csv'], (_, res) =>
    res.status(403).json({ message: 'Unavailable in this public demo.' }));
  const { User, Integration } = require('./db/models');
  const portal = createApp();
  // Public sessions may only use one of these seeded identities.
  const accounts = new Map();
  for (const role of roles) {
    const email = role + '@tuition.edu';
    const user = await User.findOne({ where: { email }, rejectOnEmpty: true });
    accounts.set(user.id, { role, email });
  }
  portal.locals.demo = {
    accounts,
    payment: (await Integration.findByPk(1)).options,
    roleIds: new Map([...accounts].map(([id, account]) => [account.role, id])),
  };
  app.use(portal);
  app.listen(Number(process.env.PORT || 3000), '0.0.0.0', () => console.log('Demo ready'));
}

start().catch(err => {
  console.error(err.message);
  process.exit(1);
});
