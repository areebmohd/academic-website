import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

const require = createRequire(import.meta.url);
const request = require('supertest');

const testDbPath = path.resolve(process.cwd(), 'db/test_phase6.sqlite');
const testConfigPath = path.resolve(process.cwd(), 'tests/test_phase6_institute.config.json');

process.env.NODE_ENV = 'test';
process.env.DB_DIALECT = 'sqlite';
process.env.DB_STORAGE = 'db/test_phase6.sqlite';
process.env.CONFIG_PATH = 'tests/test_phase6_institute.config.json';
process.env.SESSION_SECRET = 'test-secret-phase6';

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

describe('Phase 6: Certificates, Eligibility, Bulk PDF & QR Verification', () => {
  let groupId;
  let subjectId;
  let teacherId;
  let stuEligId;
  let stuIneligId;
  let templateId;

  beforeAll(async () => {
    await runMigrations(sequelize);
    app = createApp();

    adminAgent = request.agent(app);
    adminCsrf = await getCsrf(adminAgent);

    await adminAgent.post('/api/setup/complete').set('X-CSRF-Token', adminCsrf).send({
      instituteType: 'tuition',
      instituteName: 'Skill Academy',
      shortCode: 'SA',
      academicSession: '2026-27',
      adminName: 'Admin',
      adminEmail: 'admin@skill.edu',
      adminPassword: 'Password123',
    });

    await adminAgent.post('/api/auth/login').set('X-CSRF-Token', adminCsrf).send({
      identifier: 'admin@skill.edu',
      password: 'Password123',
    });

    const g = await adminAgent.post('/api/groups').set('X-CSRF-Token', adminCsrf).send({ name: 'Node.js Batch', section: 'Morning' });
    groupId = g.body.item.id;
    const sub = await adminAgent.post('/api/subjects').set('X-CSRF-Token', adminCsrf).send({ name: 'Node.js' });
    subjectId = sub.body.item.id;

    const tch = await adminAgent.post('/api/users').set('X-CSRF-Token', adminCsrf).send({
      name: 'Teacher T',
      email: 't@skill.edu',
      password: 'Password123',
      roles: ['teacher'],
    });
    teacherId = tch.body.item.id;
    await adminAgent.post(`/api/groups/${groupId}/assign-teacher`).set('X-CSRF-Token', adminCsrf).send({
      teacher_id: teacherId,
      subject_id: subjectId,
    });

    const s1 = await adminAgent.post('/api/users').set('X-CSRF-Token', adminCsrf).send({
      name: 'Eligible Student',
      email: 'elig@skill.edu',
      password: 'Password123',
      roles: ['student'],
      roll_number: 'S-01',
      group_id: groupId,
    });
    stuEligId = s1.body.item.studentProfile.id;

    const s2 = await adminAgent.post('/api/users').set('X-CSRF-Token', adminCsrf).send({
      name: 'Ineligible Student',
      email: 'inelig@skill.edu',
      password: 'Password123',
      roles: ['student'],
      roll_number: 'S-02',
      group_id: groupId,
    });
    stuIneligId = s2.body.item.studentProfile.id;

    // Attendance: Eligible = 100%, Ineligible = 0%
    await adminAgent.post('/api/attendance/bulk').set('X-CSRF-Token', adminCsrf).send({
      group_id: groupId,
      date: '2026-12-01',
      entries: [
        { student_id: stuEligId, status: 'present' },
        { student_id: stuIneligId, status: 'absent' },
      ],
    });

    // Exam & Marks: Eligible = 85%, Ineligible = 85%
    const ex = await adminAgent.post('/api/results/exams').set('X-CSRF-Token', adminCsrf).send({
      group_id: groupId,
      subject_id: subjectId,
      title: 'Final Test',
      exam_date: '2026-12-05',
      max_marks: 100,
    });
    await adminAgent.post('/api/results/marks').set('X-CSRF-Token', adminCsrf).send({
      exam_id: ex.body.item.id,
      student_id: stuEligId,
      appeared: true,
      marks_obtained: 85,
    });
    await adminAgent.post('/api/results/marks').set('X-CSRF-Token', adminCsrf).send({
      exam_id: ex.body.item.id,
      student_id: stuIneligId,
      appeared: true,
      marks_obtained: 85,
    });
  });

  afterAll(async () => {
    await sequelize.close();
    for (const f of [testDbPath, testConfigPath]) {
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }
  });

  it('creates template, enforces eligibility, supports teacher request -> admin approve, PDF & QR verify', async () => {
    const tpl = await adminAgent
      .post('/api/certificates/templates')
      .set('X-CSRF-Token', adminCsrf)
      .send({
        name: 'Course Completion',
        min_attendance_pct: 75,
        min_marks_pct: 50,
        positions: JSON.stringify({
          title: { x: 100, y: 170, fontSize: 22, color: '#1e1b4b' },
          studentName: { x: 100, y: 250, fontSize: 28, color: '#0f172a' },
        }),
      });
    expect(tpl.status).toBe(201);
    templateId = tpl.body.item.id;

    const tchAgent = request.agent(app);
    const tchCsrf = await getCsrf(tchAgent);
    await tchAgent.post('/api/auth/login').set('X-CSRF-Token', tchCsrf).send({
      identifier: 't@skill.edu',
      password: 'Password123',
    });

    // Ineligible student rejected
    const failReq = await tchAgent.post('/api/certificates/request').set('X-CSRF-Token', tchCsrf).send({
      template_id: templateId,
      student_id: stuIneligId,
      course_title: 'Node.js Backend',
      issue_date: '2026-12-08',
    });
    expect(failReq.status).toBe(400);
    expect(failReq.body.error.code).toBe('NOT_ELIGIBLE');

    // Eligible student request succeeds (status = requested)
    const okReq = await tchAgent.post('/api/certificates/request').set('X-CSRF-Token', tchCsrf).send({
      template_id: templateId,
      student_id: stuEligId,
      course_title: 'Node.js Backend',
      issue_date: '2026-12-08',
    });
    expect(okReq.status).toBe(201);
    expect(okReq.body.item.status).toBe('requested');

    const certDbId = okReq.body.item.id;
    const certPublicId = okReq.body.item.cert_id;

    // Before approval, QR verification is invalid
    const preVerify = await request(app).get(`/api/certificates/verify/${certPublicId}`);
    expect(preVerify.body.valid).toBe(false);

    // Admin approves
    const appRes = await adminAgent.post(`/api/certificates/${certDbId}/approve`).set('X-CSRF-Token', adminCsrf);
    expect(appRes.status).toBe(200);
    expect(appRes.body.item.status).toBe('approved');

    // Public QR verify JSON & HTML page both show valid
    const verJson = await request(app).get(`/api/certificates/verify/${certPublicId}`);
    expect(verJson.body.valid).toBe(true);
    expect(verJson.body.certificate.student_name).toBe('Eligible Student');
    expect(verJson.body.certificate.email).toBeUndefined();

    const verHtml = await request(app).get(`/verify/${certPublicId}`);
    expect(verHtml.status).toBe(200);
    expect(verHtml.text).toContain('VALID CERTIFICATE');

    // PDF download & Re-issue
    const pdfRes = await adminAgent.get(`/api/certificates/${certDbId}/pdf`);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');

    const reissue = await adminAgent.post(`/api/certificates/${certDbId}/reissue`).set('X-CSRF-Token', adminCsrf);
    expect(reissue.status).toBe(200);
    expect(reissue.body.item.reissue_count).toBe(1);
  });

  it('bulk-issues multiple certificates and exports multi-page PDF', async () => {
    const bulk = await adminAgent.post('/api/certificates/bulk-issue').set('X-CSRF-Token', adminCsrf).send({
      template_id: templateId,
      course_title: 'AI Fundamentals',
      issue_date: '2026-12-08',
      entries: [
        { student_name: 'Alice One' },
        { student_name: 'Bob Two' },
        { student_name: 'Charlie Three' },
      ],
    });
    expect(bulk.status).toBe(201);
    expect(bulk.body.issuedCount).toBe(3);

    const ids = bulk.body.items.map((c) => c.id);
    const bulkPdf = await adminAgent
      .post('/api/certificates/bulk-pdf')
      .set('X-CSRF-Token', adminCsrf)
      .send({ cert_ids: ids });
    expect(bulkPdf.status).toBe(200);
    expect(bulkPdf.headers['content-type']).toContain('application/pdf');
  });
});
