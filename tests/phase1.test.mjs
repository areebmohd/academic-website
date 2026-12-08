import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

const require = createRequire(import.meta.url);
const request = require('supertest');
const express = require('express');

const testDbPath = path.resolve(process.cwd(), 'db/test_phase1.sqlite');
const testConfigPath = path.resolve(process.cwd(), 'tests/test_institute.config.json');

process.env.NODE_ENV = 'test';
process.env.DB_DIALECT = 'sqlite';
process.env.DB_STORAGE = 'db/test_phase1.sqlite';
process.env.CONFIG_PATH = 'tests/test_institute.config.json';
process.env.SESSION_SECRET = 'test-secret-key';

for (const f of [testDbPath, testConfigPath]) {
  if (fs.existsSync(f)) fs.unlinkSync(f);
}

const { sequelize } = require('../src/db/models');
const { runMigrations } = require('../src/db/migrate');
const { createApp } = require('../src/app');
const { getPreset } = require('../src/config/presets');
const { hasPermission, getPermissionsForRoles } = require('../src/auth/permissions');
const { requireFeature } = require('../src/middleware/auth');

let app;

async function getCsrf(agent) {
  const res = await agent.get('/api/auth/csrf');
  return res.body.csrfToken;
}

describe('Phase 1: Config, Setup Wizard, Auth & Central RBAC', () => {
  beforeAll(async () => {
    await runMigrations(sequelize);
    app = createApp();
  });

  afterAll(async () => {
    await sequelize.close();
    for (const f of [testDbPath, testConfigPath]) {
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }
  });

  it('loads distinct presets for school, tuition, and college', () => {
    const school = getPreset('school');
    const tuition = getPreset('tuition');
    const college = getPreset('college');

    expect(school.labels.group).toBe('Class');
    expect(tuition.labels.group).toBe('Batch');
    expect(college.labels.group).toBe('Semester');
    expect(college.grading).toBe('cgpa');
    expect(school.modules.certificates).toBe(false);
    expect(college.modules.certificates).toBe(true);
  });

  it('enforces central RBAC permission map and multi-role union', () => {
    expect(hasPermission(['admin'], 'settings:write')).toBe(true);
    expect(hasPermission(['teacher'], 'attendance:mark')).toBe(true);
    expect(hasPermission(['teacher'], 'settings:write')).toBe(false);
    expect(hasPermission(['student'], 'attendance:read_own')).toBe(true);
    expect(hasPermission(['student'], 'attendance:mark')).toBe(false);

    const multiPerms = getPermissionsForRoles(['teacher', 'admin']);
    expect(multiPerms).toContain('attendance:mark');
    expect(multiPerms).toContain('settings:write');
  });

  it('blocks mutating requests without CSRF token', async () => {
    const res = await request(app)
      .post('/api/setup/complete')
      .send({ instituteType: 'school' });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('CSRF_INVALID');
  });

  it('completes first-run setup wizard once and locks afterwards', async () => {
    const agent = request.agent(app);

    const beforeStatus = await agent.get('/api/setup/status');
    expect(beforeStatus.status).toBe(200);
    expect(beforeStatus.body.isSetupComplete).toBe(false);

    const csrf = await getCsrf(agent);
    const setupRes = await agent
      .post('/api/setup/complete')
      .set('X-CSRF-Token', csrf)
      .send({
        instituteType: 'tuition',
        instituteName: 'Apex Coaching Center',
        shortCode: 'ACC',
        academicSession: '2026-27',
        adminName: 'Riya Sen',
        adminEmail: 'riya@apex.edu',
        adminPhone: '9811122233',
        adminPassword: 'Password123',
      });

    expect(setupRes.status).toBe(201);
    expect(setupRes.body.config.instituteName).toBe('Apex Coaching Center');
    expect(setupRes.body.config.labels.group).toBe('Batch');
    expect(fs.existsSync(testConfigPath)).toBe(true);

    const afterStatus = await agent.get('/api/setup/status');
    expect(afterStatus.body.isSetupComplete).toBe(true);

    const lockedRes = await agent
      .post('/api/setup/complete')
      .set('X-CSRF-Token', csrf)
      .send({
        instituteType: 'school',
        instituteName: 'Hack School',
        adminName: 'Hacker',
        adminEmail: 'hack@test.com',
        adminPassword: 'Password123',
      });

    expect(lockedRes.status).toBe(403);
    expect(lockedRes.body.error.code).toBe('SETUP_LOCKED');
  });

  it('supports login with email or phone, change password, OTP reset, and logout-all', async () => {
    const agent1 = request.agent(app);
    const agent2 = request.agent(app);

    const csrf1 = await getCsrf(agent1);
    const csrf2 = await getCsrf(agent2);

    const phoneLogin = await agent1
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrf1)
      .send({ identifier: '9811122233', password: 'Password123' });
    expect(phoneLogin.status).toBe(200);
    expect(phoneLogin.body.user.roles).toContain('admin');

    const emailLogin = await agent2
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrf2)
      .send({ identifier: 'riya@apex.edu', password: 'Password123' });
    expect(emailLogin.status).toBe(200);

    const logoutAll = await agent1
      .post('/api/auth/logout-all')
      .set('X-CSRF-Token', csrf1);
    expect(logoutAll.status).toBe(200);

    const agent2Me = await agent2.get('/api/auth/me');
    expect(agent2Me.status).toBe(401);
    expect(agent2Me.body.error.code).toBe('SESSION_REVOKED');

    // Session was destroyed on revocation, so refresh CSRF token
    const csrf2Fresh = await getCsrf(agent2);
    const forgotRes = await agent2
      .post('/api/auth/forgot-password')
      .set('X-CSRF-Token', csrf2Fresh)
      .send({ email: 'riya@apex.edu' });
    expect(forgotRes.status).toBe(200);
    expect(forgotRes.body.devOtp).toHaveLength(6);

    const resetRes = await agent2
      .post('/api/auth/reset-password')
      .set('X-CSRF-Token', csrf2Fresh)
      .send({
        email: 'riya@apex.edu',
        otp: forgotRes.body.devOtp,
        new_password: 'NewPassword999',
      });
    expect(resetRes.status).toBe(200);

    const newLogin = await agent2
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrf2Fresh)
      .send({ identifier: 'riya@apex.edu', password: 'NewPassword999' });
    expect(newLogin.status).toBe(200);
  });

  it('toggles feature flags via settings and blocks disabled module routes with 404', async () => {
    const flagApp = express();
    flagApp.get('/ping', requireFeature('certificates'), (req, res) => res.json({ ok: true }));

    const agent = request.agent(app);
    const csrf = await getCsrf(agent);

    await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrf)
      .send({ identifier: 'riya@apex.edu', password: 'NewPassword999' });

    const enabledRes = await request(flagApp).get('/ping');
    expect(enabledRes.status).toBe(200);

    const upd = await agent
      .put('/api/settings')
      .set('X-CSRF-Token', csrf)
      .send({ modules: { certificates: false } });
    expect(upd.status).toBe(200);
    expect(upd.body.config.modules.certificates).toBe(false);

    const disabledRes = await request(flagApp).get('/ping');
    expect(disabledRes.status).toBe(404);
    expect(disabledRes.body.error.code).toBe('MODULE_DISABLED');
  });
});
