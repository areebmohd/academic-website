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


const options = { whatsapp: true, phone: '919999999999', prefix: '91', upi: true,
  vpa: 'college@example', payee: 'Demo College', partial: true };
const get = (who, path) => who(path, undefined, 'get');

it('isolates settings and restricts group invitations to active students', async () => {
  await admin('manual', { ...options, whatsapp: false }).expect(200);
  await get(student, 'manual/groups').expect(403);
  await teacher('manual', options).expect(403);
  await admin('manual', options).expect(200);
  const group = { group_id: 1, name: 'Science', audience: 'students', visible: true, invite: 'https://chat.whatsapp.com/Example' };
  await teacher('manual/groups', group).expect(403);
  await admin('manual/groups', { ...group, invite: 'https://chat.whatsapp.com.fake.org' }).expect(400);
  const { body } = await admin('manual/groups', group).expect(200);
  await admin('manual/groups', { ...group, audience: 'parents' }).expect(200);
  await admin('manual/groups', { ...group, group_id: 2 }).expect(200);
  const studentGroups = (await get(student, 'manual/groups')).body;
  expect(studentGroups.items.map(g => g.id)).toEqual([body.item.id]);
  expect(studentGroups.groups.map(g => g.id)).toEqual([1]);
  const teacherGroups = (await get(teacher, 'manual/groups')).body;
  expect(teacherGroups.items.some(g => g.id === body.item.id)).toBe(true);
  expect(teacherGroups.items.every(g => teacherGroups.groups.some(batch => batch.id === g.group_id))).toBe(true);
  await admin('manual/groups', { ...group, id: body.item.id, visible: false }).expect(200);
  expect((await get(student, 'manual/groups')).body.items).toHaveLength(0);
  await admin('manual/groups/' + body.item.id, undefined, 'delete').expect(200);
});

it('requires bank confirmation and records exactly one payment after review', async () => {
  await admin('manual', options).expect(200);
  const fee = await db.FeeAssignment.create({ title: 'Test', student_id: 1, total_amount: 500, net_amount: 500, paid_amount: 0, status: 'pending' });
  const data = { fee_assignment_id: fee.id, amount: 300.25, payee: options.vpa, reference: '123456789123' };
  const base = 'fees/upi';
  await admin('fees/payments', { ...data, method: 'upi', reference_no: '  ' }, 'post').expect(400);
  const post = (changes = {}) => student(base, { ...data, ...changes }, 'post');
  await post({ fee_assignment_id: 9 }).expect(404);
  await post({ amount: 501 }).expect(409);
  await post({ proof: 'not an image' }).expect(400);
  const intent = await student(base + '/intent', data, 'post').expect(200);
  expect(intent.body.link).toContain('am=300.25');
  expect(intent.body.qr).toMatch(/^data:image/);
  const submit = async () => base + '/' + (await post().expect(201)).body.id;
  const first = await submit();
  const secondFee = await db.FeeAssignment.create({ title: 'Books', student_id: 1, total_amount: 500, net_amount: 500, paid_amount: 0, status: 'pending' });
  await admin('fees/payments', { fee_assignment_id: secondFee.id, amount: 100, method: 'upi',
    reference_no: data.reference }, 'post').expect(409);
  await post().expect(409);
  await admin('fees/payments', data, 'post').expect(409);
  await student(first, { action: 'approve', verified: true }, 'post').expect(403);
  await student(first, { action: 'cancel' }, 'post').expect(200);
  await admin(await submit(), { action: 'reject', reason: 'Unknown reference' }, 'post').expect(200);
  const url = await submit();
  await admin(url, { action: 'approve' }, 'post').expect(409);
  expect(Number((await fee.reload()).paid_amount)).toBe(0);
  const approve = () => admin(url, { action: 'approve', verified: true }, 'post');
  const result = await approve().expect(200);
  await approve().expect(409);
  expect(await db.Receipt.count({ where: { payment_id: result.body.payment_id } })).toBe(1);
  expect(Number((await fee.reload()).paid_amount)).toBe(300.25);
  await post({ amount: 100 }).expect(409);
  await admin('fees/payments', { ...data, amount: 100, method: 'upi', reference_no: data.reference }, 'post').expect(409);
});

it('keeps evidence private and allows review after disabling new payments', async () => {
  const other = await login('student2');
  const fee = await db.FeeAssignment.create({ title: 'Lab', student_id: 1, total_amount: 100, net_amount: 100, paid_amount: 0, status: 'pending' });
  const data = { fee_assignment_id: fee.id, amount: 100, payee: options.vpa, reference: 'ABC123456789' };
  await admin('manual', { ...options, partial: false }).expect(200);
  await student('fees/upi', { ...data, amount: 20 }, 'post').expect(409);
  const intent = await student('fees/upi/intent', data, 'post').expect(200);
  const submission = await student('fees/upi', { ...data, proof: intent.body.qr }, 'post').expect(201);
  const url = 'fees/upi/' + submission.body.id;
  await get(other, url + '/proof').expect(404);
  await get(teacher, url + '/proof').expect(403);
  expect((await get(admin, url + '/proof')).body.proof).toEqual(intent.body.qr);
  expect((await get(student, 'fees/upi')).body.items[0].proof).toBeUndefined();
  await other(url, { action: 'cancel' }, 'post').expect(404);
  await admin('fees/assignments/' + fee.id, { title: 'Updated', total_amount: 300, discount_amount: 0 }).expect(409);
  await admin('manual', { ...options, upi: false }).expect(200);
  await student('fees/upi/intent', data, 'post').expect(403);
  await admin(url, { action: 'approve', verified: true }, 'post').expect(200);
  expect((await fee.reload()).status).toBe('paid');
});

it('uses sample contact data for public demo profiles and new accounts', async () => {
  app.locals.demo = { accounts: new Map() };
  try {
    const before = (await get(student, 'profile')).body.profile;
    await student('profile', { phone: '1234567890' }).expect(200);
    expect((await get(student, 'profile')).body.profile.phone).toBe(before.phone);
    await admin('users', { name: 'Sample Staff', roles: ['teacher'], email: 'visitor@example.org',
      phone: '1234567890' }, 'post').expect(201);
    const account = await db.User.findOne({ where: { name: 'Sample Staff' } });
    expect(account.email.endsWith('@example.invalid')).toBe(true);
    expect(account.phone).toBeFalsy();
  } finally {
    delete app.locals.demo;
  }
});
