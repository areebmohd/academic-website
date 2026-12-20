import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

const require = createRequire(import.meta.url);
const request = require('supertest');

const testDbPath = path.resolve(process.cwd(), 'db/test_phase7.sqlite');
const testConfigPath = path.resolve(process.cwd(), 'tests/test_phase7_institute.config.json');

process.env.NODE_ENV = 'test';
process.env.DB_DIALECT = 'sqlite';
process.env.DB_STORAGE = 'db/test_phase7.sqlite';
process.env.CONFIG_PATH = 'tests/test_phase7_institute.config.json';
process.env.SESSION_SECRET = 'test-secret-phase7';

for (const f of [testDbPath, testConfigPath]) {
  if (fs.existsSync(f)) fs.unlinkSync(f);
}

const { sequelize } = require('../src/db/models');
const { runMigrations } = require('../src/db/migrate');
const { createApp } = require('../src/app');

let app;
let adminAgent;
let adminCsrf;

async function getCsrf(agent) {
  const res = await agent.get('/api/auth/csrf');
  return res.body.csrfToken;
}

describe('Phase 7: Reports, Exports, Activity Logs & Backup', () => {
  let groupId;

  beforeAll(async () => {
    await runMigrations(sequelize);
    app = createApp();

    adminAgent = request.agent(app);
    adminCsrf = await getCsrf(adminAgent);

    await adminAgent.post('/api/setup/complete').set('X-CSRF-Token', adminCsrf).send({
      instituteType: 'school',
      instituteName: 'Summit School',
      shortCode: 'SS',
      academicSession: '2026-27',
      adminName: 'Admin',
      adminEmail: 'admin@summit.edu',
      adminPassword: 'Password123',
    });

    await adminAgent.post('/api/auth/login').set('X-CSRF-Token', adminCsrf).send({
      identifier: 'admin@summit.edu',
      password: 'Password123',
    });

    const g = await adminAgent.post('/api/groups').set('X-CSRF-Token', adminCsrf).send({ name: 'Class 12', section: 'A' });
    groupId = g.body.item.id;

    await adminAgent.post('/api/users').set('X-CSRF-Token', adminCsrf).send({
      name: 'Neha Student',
      email: 'neha@summit.edu',
      password: 'Password123',
      roles: ['student'],
      roll_number: 'S-1201',
      group_id: groupId,
    });
  });

  afterAll(async () => {
    await sequelize.close();
    for (const f of [testDbPath, testConfigPath]) {
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }
  });

  it('returns dashboard metrics, group report, CSV/PDF exports, activity logs, and backup', async () => {
    const dash = await adminAgent.get('/api/reports/dashboard');
    expect(dash.status).toBe(200);
    expect(dash.body.scope).toBe('admin');
    expect(dash.body.metrics.totalStudents).toBe(1);

    const grpRep = await adminAgent.get(`/api/reports/group/${groupId}`);
    expect(grpRep.status).toBe(200);
    expect(grpRep.body.studentCount).toBe(1);

    const csvRes = await adminAgent.get('/api/reports/export/csv?type=students');
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.text).toContain('Neha Student');

    const pdfRes = await adminAgent.get('/api/reports/export/pdf');
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');

    const logs = await adminAgent.get('/api/reports/activity-logs');
    expect(logs.status).toBe(200);
    expect(logs.body.items.length).toBeGreaterThanOrEqual(1);

    const backup = await adminAgent.get('/api/reports/backup');
    expect(backup.status).toBe(200);
    const dump = JSON.parse(backup.text);
    for (const key of ['academicEvents', 'leaveRequests', 'teacherAttendance', 'teacherSalaries', 'ptmSlots', 'syllabusTopics']) {
      expect(Array.isArray(dump[key])).toBe(true);
    }
    expect(dump.users.length).toBe(2);
    expect(dump.users[0].password_hash).toBeUndefined();
  });
});
