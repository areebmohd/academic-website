import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

const require = createRequire(import.meta.url);
const request = require('supertest');

const testDbPath = path.resolve(process.cwd(), 'db/test_phase2.sqlite');
const testConfigPath = path.resolve(process.cwd(), 'tests/test_phase2_institute.config.json');

process.env.NODE_ENV = 'test';
process.env.DB_DIALECT = 'sqlite';
process.env.DB_STORAGE = 'db/test_phase2.sqlite';
process.env.CONFIG_PATH = 'tests/test_phase2_institute.config.json';
process.env.SESSION_SECRET = 'test-secret-phase2';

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

describe('Phase 2: Groups, Subjects, Students, Teachers, CSV & Isolation', () => {
  let group1Id;
  let group2Id;
  let subjectId;
  let teacherId;
  let student1UserId;
  let student1Id;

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
        instituteName: 'Greenfield School',
        shortCode: 'GS',
        academicSession: '2026-27',
        adminName: 'Admin One',
        adminEmail: 'admin@greenfield.edu',
        adminPassword: 'Password123',
      });

    await adminAgent
      .post('/api/auth/login')
      .set('X-CSRF-Token', adminCsrf)
      .send({ identifier: 'admin@greenfield.edu', password: 'Password123' });
  });

  afterAll(async () => {
    await sequelize.close();
    for (const f of [testDbPath, testConfigPath]) {
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }
  });

  it('creates groups, subjects, assigns teacher, and creates timetable slot', async () => {
    const g1 = await adminAgent
      .post('/api/groups')
      .set('X-CSRF-Token', adminCsrf)
      .send({ name: 'Class 10', section: 'A', academic_session: '2026-27' });
    expect(g1.status).toBe(201);
    group1Id = g1.body.item.id;

    const g2 = await adminAgent
      .post('/api/groups')
      .set('X-CSRF-Token', adminCsrf)
      .send({ name: 'Class 9', section: 'B', academic_session: '2026-27' });
    expect(g2.status).toBe(201);
    group2Id = g2.body.item.id;

    const sub = await adminAgent
      .post('/api/subjects')
      .set('X-CSRF-Token', adminCsrf)
      .send({ name: 'Mathematics', code: 'MATH-10' });
    expect(sub.status).toBe(201);
    subjectId = sub.body.item.id;

    const tch = await adminAgent
      .post('/api/users')
      .set('X-CSRF-Token', adminCsrf)
      .send({
        name: 'Prof. Kabir',
        email: 'kabir@greenfield.edu',
        password: 'Password123',
        roles: ['teacher'],
      });
    expect(tch.status).toBe(201);
    teacherId = tch.body.item.id;

    const assign = await adminAgent
      .post(`/api/groups/${group1Id}/assign-teacher`)
      .set('X-CSRF-Token', adminCsrf)
      .send({ teacher_id: teacherId, subject_id: subjectId });
    expect(assign.status).toBe(201);

    const tt = await adminAgent
      .post('/api/timetable')
      .set('X-CSRF-Token', adminCsrf)
      .send({
        group_id: group1Id,
        subject_id: subjectId,
        teacher_id: teacherId,
        day_of_week: 'Monday',
        period_time: '09:00 AM - 09:50 AM',
        room: 'R-101',
      });
    expect(tt.status).toBe(201);
    const clash = await adminAgent.post('/api/timetable').set('X-CSRF-Token', adminCsrf).send({
      group_id: group1Id, subject_id: subjectId, teacher_id: teacherId, day_of_week: 'Monday',
      period_time: '09:30 AM - 10:00 AM', room: 'R-102',
    });
    expect(clash.status).toBe(409);
  });

  it('enrolls students individually and via CSV, then enforces teacher group isolation', async () => {
    const s1 = await adminAgent
      .post('/api/users')
      .set('X-CSRF-Token', adminCsrf)
      .send({
        name: 'Aarav Stu',
        email: 'aarav@greenfield.edu',
        password: 'Password123',
        roles: ['student'],
        roll_number: 'ROLL-101',
        group_id: group1Id,
      });
    expect(s1.status).toBe(201);
    student1UserId = s1.body.item.id;
    student1Id = s1.body.item.studentProfile.id;

    const csvRes = await adminAgent
      .post('/api/users/students/import-csv')
      .set('X-CSRF-Token', adminCsrf)
      .send({
        default_group_id: group2Id,
        csv: [
          'name,email,phone,roll_number,group_id,guardian_name,guardian_phone,password',
          `"Meera, Stu",meera@greenfield.edu,9000011111,ROLL-201,${group2Id},Parent M,9000022222,Password123`,
        ].join('\n'),
      });
    expect(csvRes.status).toBe(201);
    expect(csvRes.body.importedCount).toBe(1);

    // Teacher logs in: must ONLY see Group 1 and Aarav, NOT Group 2 or Meera
    const tchAgent = request.agent(app);
    const tchCsrf = await getCsrf(tchAgent);
    await tchAgent
      .post('/api/auth/login')
      .set('X-CSRF-Token', tchCsrf)
      .send({ identifier: 'kabir@greenfield.edu', password: 'Password123' });

    const teacherProfile = await tchAgent.get('/api/profile').expect(200);
    expect(teacherProfile.body.profile.teachingGroups).toMatchObject([
      { id: group1Id, section: 'A', academic_session: '2026-27', subjects: [{ name: 'Mathematics' }] },
    ]);

    const tchGroups = await tchAgent.get('/api/groups');
    expect(tchGroups.status).toBe(200);
    expect(tchGroups.body.items.map((g) => g.id)).toEqual([group1Id]);

    const tchStudents = await tchAgent.get('/api/users/students');
    expect(tchStudents.status).toBe(200);
    expect(tchStudents.body.items).toHaveLength(1);
    expect(tchStudents.body.items[0].roll_number).toBe('ROLL-101');

    const forbiddenGroup = await tchAgent.get(`/api/users/students?group_id=${group2Id}`);
    expect(forbiddenGroup.status).toBe(403);
  });

  it('prevents students from changing roll number and accessing admin routes', async () => {
    const stuAgent = request.agent(app);
    const stuCsrf = await getCsrf(stuAgent);
    await stuAgent
      .post('/api/auth/login')
      .set('X-CSRF-Token', stuCsrf)
      .send({ identifier: 'aarav@greenfield.edu', password: 'Password123' });

    const { body: { profile } } = await stuAgent.get('/api/profile').expect(200);
    expect(profile.teachingGroups).toBeUndefined();
    expect(profile.studentProfile.enrollments).toMatchObject([
      { group: { id: group1Id, section: 'A', subjects: [{ name: 'Mathematics' }] } },
    ]);

    const rollAttempt = await stuAgent
      .put('/api/profile')
      .set('X-CSRF-Token', stuCsrf)
      .send({ roll_number: 'HACK-999' });
    expect(rollAttempt.status).toBe(403);
    expect(rollAttempt.body.error.code).toBe('ROLL_NUMBER_LOCKED');

    const adminListAttempt = await stuAgent.get('/api/users');
    expect(adminListAttempt.status).toBe(403);
  });

  it('supports student promote, account disable/enable, and soft-delete/restore', async () => {
    const promo = await adminAgent
      .post(`/api/users/students/${student1Id}/promote`)
      .set('X-CSRF-Token', adminCsrf)
      .send({ target_group_id: group2Id });
    expect(promo.status).toBe(200);

    // Disable student1
    const disableRes = await adminAgent
      .put(`/api/users/${student1UserId}`)
      .set('X-CSRF-Token', adminCsrf)
      .send({ is_active: false });
    expect(disableRes.status).toBe(200);

    const stuAgent = request.agent(app);
    const stuCsrf = await getCsrf(stuAgent);
    const blockedLogin = await stuAgent
      .post('/api/auth/login')
      .set('X-CSRF-Token', stuCsrf)
      .send({ identifier: 'aarav@greenfield.edu', password: 'Password123' });
    expect(blockedLogin.status).toBe(403);
    expect(blockedLogin.body.error.code).toBe('ACCOUNT_DISABLED');

    // Soft-delete & restore teacher
    const delRes = await adminAgent
      .delete(`/api/users/${teacherId}`)
      .set('X-CSRF-Token', adminCsrf);
    expect(delRes.status).toBe(200);

    const restRes = await adminAgent
      .post(`/api/users/${teacherId}/restore`)
      .set('X-CSRF-Token', adminCsrf);
    expect(restRes.status).toBe(200);
  });
});
