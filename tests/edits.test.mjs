import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { it, expect, beforeAll, afterAll } from 'vitest';

const require = createRequire(import.meta.url);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'portal-edit-tests-'));
Object.assign(process.env, {
  DB_DIALECT: 'sqlite', DB_STORAGE: path.join(tmp, 'test.sqlite'),
  CONFIG_PATH: path.join(tmp, 'config.json'), UPLOAD_DIR: path.join(tmp, 'files'),
  NODE_ENV: 'test', SESSION_SECRET: 'edit-tests',
});
const request = require('supertest');
const { seedPreset } = require('../src/db/seed');
const { createApp } = require('../src/app');
const db = require('../src/db/models');
const app = createApp();
let admin, teacher, student;

async function login(name) {
  const agent = request.agent(app);
  const token = (await agent.get('/api/auth/csrf')).body.csrfToken;
  await agent.post('/api/auth/login').set('X-CSRF-Token', token)
    .send({ identifier: name + '@college.edu', password: 'Password123' }).expect(200);
  return (url, data, method = 'put') => agent[method]('/api/' + url).set('X-CSRF-Token', token).send(data);
}

beforeAll(async () => {
  await seedPreset('college');
  admin = await login('admin');
  teacher = await login('teacher');
  student = await login('student');
});
afterAll(async () => {
  await db.sequelize.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

it('limits assignment edits to assigned staff and preserves graded submissions', async () => {
  const data = { title: 'Revision', deadline: '2027-01-01', max_marks: 20, description: 'Practice' };
  await student('assignments/1', data).expect(403);
  await teacher('assignments/3', data).expect(403);
  await teacher('assignments/1', { ...data, group_id: 2 }).expect(400);
  await teacher('assignments/1', { ...data, max_marks: 10 }).expect(409);
  await teacher('assignments/1', data).expect(200);
  expect((await db.Assignment.findByPk(1)).title).toBe(data.title);
  await student('assignments/1/submit', { content_text: 'Replacement' }, 'post').expect(409);
});

it('updates only the owner?s pending leave and restricts staff attendance edits', async () => {
  const data = { from_date: '2027-02-10', to_date: '2027-02-11', reason: 'Family travel' };
  const leave = await db.LeaveRequest.findOne({ where: { status: 'pending', student_id: 1 } });
  await student('leaves/' + leave.id, data).expect(200);
  const other = await db.LeaveRequest.findOne({ where: { status: 'pending', student_id: 3 } });
  await student('leaves/' + other.id, data).expect(403);
  await leave.update({ status: 'approved' });
  await student('leaves/' + leave.id, data).expect(409);
  await teacher('teacher-attendance/1', { status: 'late' }).expect(403);
  await admin('teacher-attendance/1', { status: 'late', remarks: 'Corrected' }).expect(200);
});

it('recalculates unpaid balances but protects fees with payments and paid salaries', async () => {
  const data = { title: 'Term fees', total_amount: 5000, discount_amount: 250, due_date: '2027-01-01' };
  const pending = await db.UpiClaim.findOne({ where: { status: 'pending' } });
  await admin('fees/assignments/' + pending.fee_assignment_id, data).expect(409);
  const fee = await db.FeeAssignment.create({
    title: 'Unpaid test fee', student_id: 1, total_amount: 500, net_amount: 500, paid_amount: 0, status: 'pending',
  });
  const changed = await admin('fees/assignments/' + fee.id, data).expect(200);
  expect(changed.body.item.net_amount).toBe(4750);
  const payment = await db.Payment.findOne();
  await admin('fees/assignments/' + payment.fee_assignment_id, data).expect(409);
  const paid = await db.TeacherSalary.findOne({ where: { status: 'paid' } });
  await admin('salaries/' + paid.id, { base_salary: 1 }).expect(409);
});

it('edits open meetings but protects bookings and issued certificates', async () => {
  const data = { title: 'Meeting', slot_date: '2027-01-01', start_time: '10:00', end_time: '11:00', meeting_mode: 'in_person' };
  const booked = await db.PtmSlot.findOne({ where: { status: 'booked' } });
  await admin('ptm/' + booked.id, data).expect(409);
  const open = await db.PtmSlot.findOne({ where: { status: 'open' } });
  await admin('ptm/' + open.id, data).expect(200);
  const issued = await db.Certificate.findOne({ where: { status: 'approved' } });
  await admin('certificates/' + issued.id, { course_title: 'Changed', issue_date: '2027-01-01' }).expect(409);
});

it('allows quiz revisions only before students start', async () => {
  const data = { title: 'Review', closes_at: null, time_limit_minutes: 10,
    questions: [{ prompt: 'Capital?', question_type: 'short', correct_option: 'Tokyo', marks: 4 }] };
  const response = await teacher('quizzes', { ...data, group_id: 1, subject_id: 1 }, 'post').expect(201);
  const url = 'quizzes/' + response.body.item.id;
  data.questions[0].prompt = 'Capital of Japan?';
  await teacher(url, data).expect(200);
  const started = await student(url + '/start', {}, 'post').expect(200);
  expect(started.body.questions[0].prompt).toBe('Capital of Japan?');
  await teacher(url, data).expect(409);
});

it('opens seeded study material while keeping unrelated groups private', async () => {
  const agent = request.agent(app);
  const token = (await agent.get('/api/auth/csrf')).body.csrfToken;
  await agent.post('/api/auth/login').set('X-CSRF-Token', token)
    .send({ identifier: 'student@college.edu', password: 'Password123' }).expect(200);
  await agent.get('/uploads/sample-notes.pdf').expect('Content-Type', /pdf/).expect(200);
  await agent.get('/uploads/lab-manual.pdf').expect('Content-Type', /pdf/).expect(200);
  await agent.get('/uploads/pyq-set.pdf').expect(404);
  await request(app).get('/uploads/sample-notes.pdf').expect(401);
});

it('keeps existing exam, document and fee categories when titles change', async () => {
  await admin('results/exams/3', {
    title: 'December quiz', exam_type: 'quiz', exam_date: '2026-12-12', max_marks: 100,
  }).expect(200);
  await admin('documents/3', { title: 'Past questions', doc_type: 'pyq' }).expect(200);
  await admin('fees/structures/2', { title: 'Term fees', period: 'term', amount: 8500, due_date: '2026-12-31' }).expect(200);
  expect((await db.StudyDocument.findByPk(3)).doc_type).toBe('pyq');
});

it('lets only the student who booked a meeting edit its note', async () => {
  const slot = await db.PtmSlot.findOne({ where: { booked_by_student_id: 1, status: 'booked' } });
  const url = 'ptm/booking/' + slot.id;
  const second = await login('student2');
  await second(url, { booking_note: 'Other student' }).expect(403);
  await student(url, { booking_note: 'Review algebra' }).expect(200);
  expect((await slot.reload()).booking_note).toBe('Review algebra');
});
