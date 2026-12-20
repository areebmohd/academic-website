import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

const require = createRequire(import.meta.url);
const request = require('supertest');

const testDbPath = path.resolve(process.cwd(), 'db/test_phase8.sqlite');
const testConfigPath = path.resolve(process.cwd(), 'tests/test_phase8_institute.config.json');

process.env.NODE_ENV = 'test';
process.env.DB_DIALECT = 'sqlite';
process.env.DB_STORAGE = 'db/test_phase8.sqlite';
process.env.CONFIG_PATH = 'tests/test_phase8_institute.config.json';
process.env.SESSION_SECRET = 'test-secret-phase8';

for (const f of [testDbPath, testConfigPath]) {
  if (fs.existsSync(f)) fs.unlinkSync(f);
}

const { sequelize, Attendance, Enrollment, Group } = require('../src/db/models');
const { runMigrations } = require('../src/db/migrate');
const { createApp } = require('../src/app');

async function getCsrf(agent) {
  const res = await agent.get('/api/auth/csrf');
  return res.body.csrfToken;
}

describe('Phase 8: Leave Requests, Syllabus, PTM Slots & Bulk Promotion', () => {
  let app;
  let adminAgent;
  let adminCsrf;
  let teacherAgent;
  let teacherCsrf;
  let s1Agent;
  let s1Csrf;
  let s2Agent;
  let s2Csrf;

  let group9Id;
  let group10Id;
  let subjectId;
  let teacherId;
  let s1Id;
  let s2Id;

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
        instituteName: 'Horizon Academy',
        shortCode: 'HA',
        academicSession: '2026-27',
        lowAttendanceThreshold: 75,
        adminName: 'Admin',
        adminEmail: 'admin@ha.edu',
        adminPassword: 'Password123',
      });

    await adminAgent
      .post('/api/auth/login')
      .set('X-CSRF-Token', adminCsrf)
      .send({ identifier: 'admin@ha.edu', password: 'Password123' });

    await adminAgent
      .put('/api/settings')
      .set('X-CSRF-Token', adminCsrf)
      .send({ holidays: ['2026-12-10'] });

    group9Id = (
      await adminAgent.post('/api/groups').set('X-CSRF-Token', adminCsrf).send({ name: 'Class 9', section: 'A' })
    ).body.item.id;

    group10Id = (
      await adminAgent.post('/api/groups').set('X-CSRF-Token', adminCsrf).send({ name: 'Class 10', section: 'A' })
    ).body.item.id;

    subjectId = (
      await adminAgent.post('/api/subjects').set('X-CSRF-Token', adminCsrf).send({ name: 'Mathematics' })
    ).body.item.id;

    teacherId = (
      await adminAgent
        .post('/api/users')
        .set('X-CSRF-Token', adminCsrf)
        .send({ name: 'Teacher One', email: 't1@ha.edu', password: 'Password123', roles: ['teacher'] })
    ).body.item.id;

    await adminAgent
      .post(`/api/groups/${group9Id}/assign-teacher`)
      .set('X-CSRF-Token', adminCsrf)
      .send({ teacher_id: teacherId, subject_id: subjectId });

    s1Id = (
      await adminAgent
        .post('/api/users')
        .set('X-CSRF-Token', adminCsrf)
        .send({
          name: 'Student One',
          email: 's1@ha.edu',
          password: 'Password123',
          roles: ['student'],
          roll_number: 'HA-01',
          group_id: group9Id,
        })
    ).body.item.studentProfile.id;

    s2Id = (
      await adminAgent
        .post('/api/users')
        .set('X-CSRF-Token', adminCsrf)
        .send({
          name: 'Student Two',
          email: 's2@ha.edu',
          password: 'Password123',
          roles: ['student'],
          roll_number: 'HA-02',
          group_id: group10Id,
        })
    ).body.item.studentProfile.id;

    teacherAgent = request.agent(app);
    teacherCsrf = await getCsrf(teacherAgent);
    await teacherAgent
      .post('/api/auth/login')
      .set('X-CSRF-Token', teacherCsrf)
      .send({ identifier: 't1@ha.edu', password: 'Password123' });

    s1Agent = request.agent(app);
    s1Csrf = await getCsrf(s1Agent);
    await s1Agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', s1Csrf)
      .send({ identifier: 's1@ha.edu', password: 'Password123' });

    s2Agent = request.agent(app);
    s2Csrf = await getCsrf(s2Agent);
    await s2Agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', s2Csrf)
      .send({ identifier: 's2@ha.edu', password: 'Password123' });
  }, 30000);

  afterAll(async () => {
    await sequelize.close();
    for (const f of [testDbPath, testConfigPath]) {
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }
  });

  it('handles student leave request, teacher approval, holiday-aware attendance sync, and calendar visibility', async () => {
    const applyRes = await s1Agent
      .post('/api/leaves')
      .set('X-CSRF-Token', s1Csrf)
      .send({ from_date: '2026-12-09', to_date: '2026-12-11', reason: 'Medical checkup' });
    expect(applyRes.status).toBe(201);
    const leaveId = applyRes.body.item.id;

    const studentReview = await s1Agent
      .put(`/api/leaves/${leaveId}/review`)
      .set('X-CSRF-Token', s1Csrf)
      .send({ status: 'approved' });
    expect(studentReview.status).toBe(403);

    const reviewRes = await teacherAgent
      .put(`/api/leaves/${leaveId}/review`)
      .set('X-CSRF-Token', teacherCsrf)
      .send({ status: 'approved', review_note: 'Approved' });
    expect(reviewRes.status).toBe(200);
    expect(reviewRes.body.item.status).toBe('approved');

    const attRows = await Attendance.findAll({ where: { student_id: s1Id }, order: [['date', 'ASC']] });
    expect(attRows.map((r) => `${r.date}:${r.status}`)).toEqual(['2026-12-09:leave', '2026-12-11:leave']);

    const calRes = await s1Agent.get('/api/calendar');
    expect(calRes.status).toBe(200);
    expect(calRes.body.leaves.length).toBe(1);
  });

  it('tracks syllabus topics, enforces teacher assignment scope, and computes completion percent', async () => {
    const addRes = await teacherAgent
      .post('/api/syllabus')
      .set('X-CSRF-Token', teacherCsrf)
      .send({ group_id: group9Id, subject_id: subjectId, title: 'Linear Equations', unit_order: 1 });
    expect(addRes.status).toBe(201);
    const topicId = addRes.body.item.id;

    const unassignedAdd = await teacherAgent
      .post('/api/syllabus')
      .set('X-CSRF-Token', teacherCsrf)
      .send({ group_id: group10Id, subject_id: subjectId, title: 'Unauthorized', unit_order: 1 });
    expect(unassignedAdd.status).toBe(403);

    const updRes = await teacherAgent
      .put(`/api/syllabus/${topicId}`)
      .set('X-CSRF-Token', teacherCsrf)
      .send({ status: 'completed' });
    expect(updRes.status).toBe(200);
    expect(updRes.body.item.completed_date).toBeTruthy();

    const stuGet = await s1Agent.get('/api/syllabus');
    expect(stuGet.status).toBe(200);
    expect(stuGet.body.summary.percent).toBe(100);

    const stuPost = await s1Agent
      .post('/api/syllabus')
      .set('X-CSRF-Token', s1Csrf)
      .send({ group_id: group9Id, subject_id: subjectId, title: 'Forbidden' });
    expect(stuPost.status).toBe(403);
  });

  it('supports PTM / doubt slot creation, group-scoped booking, double-book prevention, cancel & complete', async () => {
    const createRes = await teacherAgent
      .post('/api/ptm')
      .set('X-CSRF-Token', teacherCsrf)
      .send({
        slot_date: '2026-12-18',
        start_time: '11:00 AM',
        end_time: '11:30 AM',
        title: 'Algebra Doubt Slot',
        group_id: group9Id,
        meeting_mode: 'online',
      });
    expect(createRes.status).toBe(201);
    const slotId = createRes.body.item.id;

    const wrongGroupBook = await s2Agent
      .put(`/api/ptm/${slotId}/book`)
      .set('X-CSRF-Token', s2Csrf)
      .send({ booking_note: 'Wrong class' });
    expect(wrongGroupBook.status).toBe(403);

    const bookRes = await s1Agent
      .put(`/api/ptm/${slotId}/book`)
      .set('X-CSRF-Token', s1Csrf)
      .send({ booking_note: 'Need help with word problems' });
    expect(bookRes.status).toBe(200);
    expect(bookRes.body.item.status).toBe('booked');

    const doubleBook = await s1Agent
      .put(`/api/ptm/${slotId}/book`)
      .set('X-CSRF-Token', s1Csrf)
      .send({ booking_note: 'Double' });
    expect(doubleBook.status).toBe(409);

    const calRes = await s1Agent.get('/api/calendar');
    expect(calRes.status).toBe(200);
    expect(calRes.body.ptmSlots.length).toBe(1);

    const cancelRes = await s1Agent.put(`/api/ptm/${slotId}/cancel`).set('X-CSRF-Token', s1Csrf);
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.item.status).toBe('open');

    await s1Agent.put(`/api/ptm/${slotId}/book`).set('X-CSRF-Token', s1Csrf).send({ booking_note: 'Rebooked' });
    const compRes = await teacherAgent
      .put(`/api/ptm/${slotId}/status`)
      .set('X-CSRF-Token', teacherCsrf)
      .send({ status: 'completed' });
    expect(compRes.status).toBe(200);
    expect(compRes.body.item.status).toBe('completed');
  });

  it('bulk promotes students between groups and optionally archives the source group', async () => {
    const stuForbidden = await s1Agent
      .post('/api/users/students/bulk-promote')
      .set('X-CSRF-Token', s1Csrf)
      .send({ source_group_id: group9Id, target_group_id: group10Id });
    expect(stuForbidden.status).toBe(403);

    const sameGroup = await adminAgent
      .post('/api/users/students/bulk-promote')
      .set('X-CSRF-Token', adminCsrf)
      .send({ source_group_id: group9Id, target_group_id: group9Id });
    expect(sameGroup.status).toBe(400);

    const promoRes = await adminAgent
      .post('/api/users/students/bulk-promote')
      .set('X-CSRF-Token', adminCsrf)
      .send({
        source_group_id: group9Id,
        target_group_id: group10Id,
        student_ids: [s1Id],
        academic_session: '2027-28',
        archive_source: true,
      });
    expect(promoRes.status).toBe(200);
    expect(promoRes.body.promoted_count).toBe(1);

    const activeEnr = await Enrollment.findOne({ where: { student_id: s1Id, status: 'active' } });
    expect(activeEnr.group_id).toBe(group10Id);
    expect(activeEnr.academic_session).toBe('2027-28');

    const oldGroup = await Group.findByPk(group9Id);
    expect(oldGroup.is_archived).toBe(true);
  });

  it('marks teacher attendance, enforces RBAC, and computes teacher attendance report', async () => {
    const stuForbidden = await s1Agent.get('/api/teacher-attendance');
    expect(stuForbidden.status).toBe(403);

    const mark1 = await adminAgent
      .post('/api/teacher-attendance/bulk')
      .set('X-CSRF-Token', adminCsrf)
      .send({
        date: '2026-12-09',
        records: [{ teacher_id: teacherId, status: 'present', remarks: 'On time' }],
      });
    expect(mark1.status).toBe(200);

    const mark2 = await adminAgent
      .post('/api/teacher-attendance/bulk')
      .set('X-CSRF-Token', adminCsrf)
      .send({
        date: '2026-12-10',
        records: [{ teacher_id: teacherId, status: 'absent', remarks: 'Personal leave' }],
      });
    expect(mark2.status).toBe(200);

    const tchForbiddenMark = await teacherAgent
      .post('/api/teacher-attendance/bulk')
      .set('X-CSRF-Token', teacherCsrf)
      .send({
        date: '2026-12-11',
        records: [{ teacher_id: teacherId, status: 'present' }],
      });
    expect(tchForbiddenMark.status).toBe(403);

    const tchRep = await teacherAgent.get('/api/teacher-attendance/report');
    expect(tchRep.status).toBe(200);
    expect(tchRep.body.items.length).toBe(1);
    expect(tchRep.body.items[0].percentage).toBe(50);
  });

  it('manages teacher salary, links absent days, marks paid, and generates salary slip PDF', async () => {
    const stuForbidden = await s1Agent.get('/api/salaries');
    expect(stuForbidden.status).toBe(403);

    const calcRes = await adminAgent.get(`/api/salaries/calculate-deduction?teacher_id=${teacherId}&month=2026-12&base_salary=26000`);
    expect(calcRes.status).toBe(200);
    expect(calcRes.body.absent_days).toBe(1);
    expect(calcRes.body.working_days_in_month).toBeGreaterThan(20);
    expect(calcRes.body.suggested_deduction).toBe(Math.round((26000 / calcRes.body.working_days_in_month) * 1));

    const createSal = await adminAgent
      .post('/api/salaries')
      .set('X-CSRF-Token', adminCsrf)
      .send({
        teacher_id: teacherId,
        month: '2026-12',
        base_salary: 40000,
        bonus: 2000,
        deductions: 1000,
        notes: 'December payroll',
      });
    expect(createSal.status).toBe(201);
    expect(createSal.body.item.net_salary).toBe(41000);
    const salId = createSal.body.item.id;

    const payRes = await adminAgent
      .put(`/api/salaries/${salId}/pay`)
      .set('X-CSRF-Token', adminCsrf)
      .send({ paid_date: '2026-12-10', payment_method: 'bank_transfer', reference_no: 'TXN9988' });
    expect(payRes.status).toBe(200);
    expect(payRes.body.item.status).toBe('paid');
    const duplicate = await adminAgent.put('/api/salaries/' + salId + '/pay').set('X-CSRF-Token', adminCsrf).send({});
    expect(duplicate.status).toBe(409);
    const overwrite = await adminAgent.post('/api/salaries').set('X-CSRF-Token', adminCsrf)
      .send({ teacher_id: teacherId, month: '2026-12', base_salary: 1 });
    expect(overwrite.status).toBe(409);

    const tchList = await teacherAgent.get('/api/salaries');
    expect(tchList.status).toBe(200);
    expect(tchList.body.items.length).toBe(1);
    expect(tchList.body.items[0].absent_days).toBe(1);

    const slipPdf = await teacherAgent.get(`/api/salaries/${salId}/slip/pdf`);
    expect(slipPdf.status).toBe(200);
    expect(slipPdf.headers['content-type']).toContain('application/pdf');
  });
});
