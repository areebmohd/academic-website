import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

const require = createRequire(import.meta.url);
const request = require('supertest');

const testDbPath = path.resolve(process.cwd(), 'db/test_phase3.sqlite');
const testConfigPath = path.resolve(process.cwd(), 'tests/test_phase3_institute.config.json');

process.env.NODE_ENV = 'test';
process.env.DB_DIALECT = 'sqlite';
process.env.DB_STORAGE = 'db/test_phase3.sqlite';
process.env.CONFIG_PATH = 'tests/test_phase3_institute.config.json';
process.env.SESSION_SECRET = 'test-secret-phase3';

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

describe('Phase 3: Attendance & Notices Modules', () => {
  let group1Id;
  let group2Id;
  let subjectId;
  let teacherId;
  let student1Id;
  let student2Id;

  beforeAll(async () => {
    await runMigrations(sequelize);
    app = createApp();

    adminAgent = request.agent(app);
    adminCsrf = await getCsrf(adminAgent);

    await adminAgent
      .post('/api/setup/complete')
      .set('X-CSRF-Token', adminCsrf)
      .send({
        instituteType: 'school',
        instituteName: 'Horizon School',
        shortCode: 'HS',
        academicSession: '2026-27',
        lowAttendanceThreshold: 75,
        adminName: 'Admin',
        adminEmail: 'admin@horizon.edu',
        adminPassword: 'Password123',
      });

    await adminAgent
      .post('/api/auth/login')
      .set('X-CSRF-Token', adminCsrf)
      .send({ identifier: 'admin@horizon.edu', password: 'Password123' });

    const g1 = await adminAgent.post('/api/groups').set('X-CSRF-Token', adminCsrf).send({ name: 'Class 8', section: 'A' });
    group1Id = g1.body.item.id;
    const g2 = await adminAgent.post('/api/groups').set('X-CSRF-Token', adminCsrf).send({ name: 'Class 8', section: 'B' });
    group2Id = g2.body.item.id;

    const sub = await adminAgent.post('/api/subjects').set('X-CSRF-Token', adminCsrf).send({ name: 'Science' });
    subjectId = sub.body.item.id;

    const tch = await adminAgent.post('/api/users').set('X-CSRF-Token', adminCsrf).send({
      name: 'Teacher A',
      email: 'tch@horizon.edu',
      password: 'Password123',
      roles: ['teacher'],
    });
    teacherId = tch.body.item.id;

    await adminAgent
      .post(`/api/groups/${group1Id}/assign-teacher`)
      .set('X-CSRF-Token', adminCsrf)
      .send({ teacher_id: teacherId, subject_id: subjectId });

    const s1 = await adminAgent.post('/api/users').set('X-CSRF-Token', adminCsrf).send({
      name: 'Student One',
      email: 's1@horizon.edu',
      password: 'Password123',
      roles: ['student'],
      roll_number: 'R-01',
      group_id: group1Id,
    });
    student1Id = s1.body.item.studentProfile.id;

    const s2 = await adminAgent.post('/api/users').set('X-CSRF-Token', adminCsrf).send({
      name: 'Student Two',
      email: 's2@horizon.edu',
      password: 'Password123',
      roles: ['student'],
      roll_number: 'R-02',
      group_id: group2Id,
    });
    student2Id = s2.body.item.studentProfile.id;
  });

  afterAll(async () => {
    await sequelize.close();
    for (const f of [testDbPath, testConfigPath]) {
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }
  });

  it('marks bulk attendance (present/absent/late), enforces teacher scoping, and computes low attendance', async () => {
    const tchAgent = request.agent(app);
    const tchCsrf = await getCsrf(tchAgent);
    await tchAgent.post('/api/auth/login').set('X-CSRF-Token', tchCsrf).send({
      identifier: 'tch@horizon.edu',
      password: 'Password123',
    });

    // Teacher cannot mark Group 2 (unassigned)
    const blockedMark = await tchAgent.post('/api/attendance/bulk').set('X-CSRF-Token', tchCsrf).send({
      group_id: group2Id,
      date: '2026-12-01',
      entries: [{ student_id: student2Id, status: 'present' }],
    });
    expect(blockedMark.status).toBe(403);
    const wrongRoster = await tchAgent.post('/api/attendance/bulk').set('X-CSRF-Token', tchCsrf).send({
      group_id: group1Id, date: '2026-12-01', entries: [{ student_id: student2Id, status: 'present' }],
    });
    expect(wrongRoster.status).toBe(403);

    // Mark 2 days for Student 1 in Group 1: 1 present, 1 absent -> 50% (< 75% threshold)
    const m1 = await tchAgent.post('/api/attendance/bulk').set('X-CSRF-Token', tchCsrf).send({
      group_id: group1Id,
      subject_id: subjectId,
      date: '2026-12-01',
      entries: [{ student_id: student1Id, status: 'present' }],
    });
    expect(m1.status).toBe(201);

    const m2 = await tchAgent.post('/api/attendance/bulk').set('X-CSRF-Token', tchCsrf).send({
      group_id: group1Id,
      subject_id: subjectId,
      date: '2026-12-02',
      entries: [{ student_id: student1Id, status: 'absent' }],
    });
    expect(m2.status).toBe(201);

    const rep = await tchAgent.get('/api/attendance/report');
    expect(rep.status).toBe(200);
    expect(rep.body.items).toHaveLength(1);
    expect(rep.body.items[0].percentage).toBe(50);
    expect(rep.body.items[0].lowAttendance).toBe(true);

    // Student 1 sees only own attendance
    const stuAgent = request.agent(app);
    const stuCsrf = await getCsrf(stuAgent);
    await stuAgent.post('/api/auth/login').set('X-CSRF-Token', stuCsrf).send({
      identifier: 's1@horizon.edu',
      password: 'Password123',
    });
    const stuAtt = await stuAgent.get('/api/attendance');
    expect(stuAtt.status).toBe(200);
    expect(stuAtt.body.items).toHaveLength(2);
    expect(stuAtt.body.items.every((r) => r.student_id === student1Id)).toBe(true);
  });

  it('publishes targeted notices and tracks read/unread state', async () => {
    const n1 = await adminAgent.post('/api/notices').set('X-CSRF-Token', adminCsrf).send({
      title: 'Group 1 Notice',
      message: 'Bring lab manual tomorrow',
      target_type: 'group',
      target_group_id: group1Id,
    });
    expect(n1.status).toBe(201);

    const stu1Agent = request.agent(app);
    const stu1Csrf = await getCsrf(stu1Agent);
    await stu1Agent.post('/api/auth/login').set('X-CSRF-Token', stu1Csrf).send({
      identifier: 's1@horizon.edu',
      password: 'Password123',
    });

    const beforeRead = await stu1Agent.get('/api/notices');
    expect(beforeRead.status).toBe(200);
    expect(beforeRead.body.unreadCount).toBe(1);
    expect(beforeRead.body.items[0].is_read).toBe(false);

    const markRead = await stu1Agent
      .post(`/api/notices/${n1.body.item.id}/read`)
      .set('X-CSRF-Token', stu1Csrf);
    expect(markRead.status).toBe(200);

    const afterRead = await stu1Agent.get('/api/notices');
    expect(afterRead.body.unreadCount).toBe(0);

    // Student 2 (Group 2) must NOT see Group 1 notice
    const stu2Agent = request.agent(app);
    const stu2Csrf = await getCsrf(stu2Agent);
    await stu2Agent.post('/api/auth/login').set('X-CSRF-Token', stu2Csrf).send({
      identifier: 's2@horizon.edu',
      password: 'Password123',
    });
    const stu2Notices = await stu2Agent.get('/api/notices');
    expect(stu2Notices.body.items).toHaveLength(0);
  });

  it('returns 404 when attendance or notices module is disabled', async () => {
    await adminAgent.put('/api/settings').set('X-CSRF-Token', adminCsrf).send({
      modules: { attendance: false, notices: false },
    });

    const attRes = await adminAgent.get('/api/attendance');
    expect(attRes.status).toBe(404);
    expect(attRes.body.error.code).toBe('MODULE_DISABLED');

    const notRes = await adminAgent.get('/api/notices');
    expect(notRes.status).toBe(404);
    expect(notRes.body.error.code).toBe('MODULE_DISABLED');
  });
});
