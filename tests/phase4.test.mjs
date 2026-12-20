import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

const require = createRequire(import.meta.url);
const request = require('supertest');

const testDbPath = path.resolve(process.cwd(), 'db/test_phase4.sqlite');
const testConfigPath = path.resolve(process.cwd(), 'tests/test_phase4_institute.config.json');

process.env.NODE_ENV = 'test';
process.env.DB_DIALECT = 'sqlite';
process.env.DB_STORAGE = 'db/test_phase4.sqlite';
process.env.CONFIG_PATH = 'tests/test_phase4_institute.config.json';
process.env.SESSION_SECRET = 'test-secret-phase4';

for (const f of [testDbPath, testConfigPath]) {
  if (fs.existsSync(f)) fs.unlinkSync(f);
}

const { sequelize } = require('../src/db/models');
const { runMigrations } = require('../src/db/migrate');
const { createApp } = require('../src/app');
const { computeGradeMetrics, computeRankList } = require('../src/utils/grading');

let app;
let adminAgent;
let adminCsrf;

async function getCsrf(agent) {
  const res = await agent.get('/api/auth/csrf');
  return res.body.csrfToken;
}

describe('Phase 4: Assignments, Quizzes, Exams, Marks & Results', () => {
  let groupId;
  let subjectId;
  let student1Id;
  let student2Id;

  beforeAll(async () => {
    await runMigrations(sequelize);
    app = createApp();

    adminAgent = request.agent(app);
    adminCsrf = await getCsrf(adminAgent);

    await adminAgent.post('/api/setup/complete').set('X-CSRF-Token', adminCsrf).send({
      instituteType: 'college',
      instituteName: 'Apex College',
      shortCode: 'AC',
      academicSession: '2026-27',
      adminName: 'Admin',
      adminEmail: 'admin@apex.edu',
      adminPassword: 'Password123',
    });

    await adminAgent.post('/api/auth/login').set('X-CSRF-Token', adminCsrf).send({
      identifier: 'admin@apex.edu',
      password: 'Password123',
    });

    const g = await adminAgent.post('/api/groups').set('X-CSRF-Token', adminCsrf).send({ name: 'Sem 1', section: 'A' });
    groupId = g.body.item.id;
    const sub = await adminAgent.post('/api/subjects').set('X-CSRF-Token', adminCsrf).send({ name: 'Algorithms', code: 'CS-101' });
    subjectId = sub.body.item.id;

    const s1 = await adminAgent.post('/api/users').set('X-CSRF-Token', adminCsrf).send({
      name: 'Stu One',
      email: 's1@apex.edu',
      password: 'Password123',
      roles: ['student'],
      roll_number: 'CS-01',
      group_id: groupId,
    });
    student1Id = s1.body.item.studentProfile.id;

    const s2 = await adminAgent.post('/api/users').set('X-CSRF-Token', adminCsrf).send({
      name: 'Stu Two',
      email: 's2@apex.edu',
      password: 'Password123',
      roles: ['student'],
      roll_number: 'CS-02',
      group_id: groupId,
    });
    student2Id = s2.body.item.studentProfile.id;
  });

  afterAll(async () => {
    await sequelize.close();
    for (const f of [testDbPath, testConfigPath]) {
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }
  });

  it('computes percentage, letter grade, CGPA, and rank list with tie handling', () => {
    expect(computeGradeMetrics(92, 100, 'letter').letter).toBe('A+');
    expect(computeGradeMetrics(85, 100, 'cgpa').cgpa).toBe(8.5);
    expect(computeGradeMetrics(40, 100, 'letter').letter).toBe('F');

    const ranked = computeRankList([
      { student_id: 1, totalObtained: 90 },
      { student_id: 2, totalObtained: 95 },
      { student_id: 3, totalObtained: 95 },
    ]);
    expect(ranked.map((r) => [r.student_id, r.rank])).toEqual([
      [2, 1],
      [3, 1],
      [1, 3],
    ]);
  });

  it('supports assignment creation, student submission, and grading', async () => {
    const aRes = await adminAgent.post('/api/assignments').set('X-CSRF-Token', adminCsrf).send({
      group_id: groupId,
      subject_id: subjectId,
      title: 'Binary Search HW',
      deadline: '2026-12-30',
      max_marks: 50,
    });
    expect(aRes.status).toBe(201);

    const stuAgent = request.agent(app);
    const stuCsrf = await getCsrf(stuAgent);
    await stuAgent.post('/api/auth/login').set('X-CSRF-Token', stuCsrf).send({
      identifier: 's1@apex.edu',
      password: 'Password123',
    });

    const subRes = await stuAgent.post(`/api/assignments/${aRes.body.item.id}/submit`).set('X-CSRF-Token', stuCsrf).send({
      content_text: 'My solution text',
    });
    expect(subRes.status).toBe(201);

    const gradeRes = await adminAgent
      .put(`/api/assignments/submissions/${subRes.body.item.id}/grade`)
      .set('X-CSRF-Token', adminCsrf)
      .send({ marks_obtained: 45, feedback: 'Clean work' });
    expect(gradeRes.status).toBe(200);
    expect(gradeRes.body.item.marks_obtained).toBe(45);
  });

  it('auto-scores MCQ quizzes and respects show_results_after_close', async () => {
    const futureClose = new Date(Date.now() + 3600 * 1000).toISOString();
    const qRes = await adminAgent.post('/api/quizzes').set('X-CSRF-Token', adminCsrf).send({
      group_id: groupId,
      subject_id: subjectId,
      title: 'Quiz 1',
      time_limit_minutes: 15,
      closes_at: futureClose,
      show_results_after_close: true,
      questions: [
        { question_type: 'mcq', prompt: '2+2?', options: ['3', '4'], correct_option: '4', marks: 5 },
      ],
    });
    expect(qRes.status).toBe(201);

    const stuAgent = request.agent(app);
    const stuCsrf = await getCsrf(stuAgent);
    await stuAgent.post('/api/auth/login').set('X-CSRF-Token', stuCsrf).send({
      identifier: 's1@apex.edu',
      password: 'Password123',
    });

    const quizList = await stuAgent.get('/api/quizzes');
    const qId = quizList.body.items[0].questions[0].id;

    const start = await stuAgent.post('/api/quizzes/' + qRes.body.item.id + '/start').set('X-CSRF-Token', stuCsrf);
    expect(start.status).toBe(200);
    expect(start.body.questions[0].id).toBe(qId);
    expect(start.body.questions[0].correct_option).toBeUndefined();
    const attRes = await stuAgent.post(`/api/quizzes/${qRes.body.item.id}/attempt`).set('X-CSRF-Token', stuCsrf).send({
      answers: { [String(qId)]: '4' },
    });
    expect(attRes.status).toBe(201);
    expect(attRes.body.attempt.resultsHiddenUntil).toBeTruthy();
    expect(attRes.body.attempt.score).toBeUndefined();
  });

  it('imports CSV marks, computes rank list, generates PDF result card, and isolates students', async () => {
    const exRes = await adminAgent.post('/api/results/exams').set('X-CSRF-Token', adminCsrf).send({
      group_id: groupId,
      subject_id: subjectId,
      title: 'Mid Term',
      exam_type: 'mid_term',
      exam_date: '2026-12-10',
      max_marks: 100,
    });
    expect(exRes.status).toBe(201);

    const csvRes = await adminAgent.post('/api/results/marks/import-csv').set('X-CSRF-Token', adminCsrf).send({
      exam_id: exRes.body.item.id,
      csv: 'roll_number,appeared,marks_obtained,remarks\nCS-01,true,90,Top\nCS-02,true,90,Top',
    });
    expect(csvRes.status).toBe(200);
    expect(csvRes.body.savedCount).toBe(2);

    const rankRes = await adminAgent.get(`/api/results/rank-list/${groupId}`);
    expect(rankRes.status).toBe(200);
    expect(rankRes.body.items[0].rank).toBe(1);
    expect(rankRes.body.items[1].rank).toBe(1);

    // Student 1 can download own PDF, blocked from Student 2's report card
    const stuAgent = request.agent(app);
    const stuCsrf = await getCsrf(stuAgent);
    await stuAgent.post('/api/auth/login').set('X-CSRF-Token', stuCsrf).send({
      identifier: 's1@apex.edu',
      password: 'Password123',
    });

    const pdfRes = await stuAgent.get(`/api/results/report-card/${student1Id}/pdf`);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');

    const forbiddenCard = await stuAgent.get(`/api/results/report-card/${student2Id}`);
    expect(forbiddenCard.status).toBe(403);
  });
  it('keeps one server deadline and scores short answers', async () => {
    const created = await adminAgent.post('/api/quizzes').set('X-CSRF-Token', adminCsrf).send({
      group_id: groupId, subject_id: subjectId, title: 'Short answer',
      questions: [{ question_type: 'short', prompt: 'Capital of Japan?', correct_option: 'Tokyo', marks: 3 }],
    });
    expect(created.status).toBe(201);
    const path = '/api/quizzes/' + created.body.item.id;
    const student = request.agent(app);
    const token = await getCsrf(student);
    const post = (route, body) => student.post(route).set('X-CSRF-Token', token).send(body);
    await post('/api/auth/login', { identifier: 's1@apex.edu', password: 'Password123' });
    expect((await post(path + '/attempt', { answers: {} })).status).toBe(409);
    const started = await post(path + '/start', {});
    expect(started.status).toBe(200);
    expect((await post(path + '/start', {})).body.deadline).toBe(started.body.deadline);
    const attempt = await post(path + '/attempt', { answers: { [started.body.questions[0].id]: ' tokyo ' } });
    expect(attempt.body.attempt.score).toBe(3);
  });
});
