import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

const require = createRequire(import.meta.url);
const request = require('supertest');

const testDbPath = path.resolve(process.cwd(), 'db/test_phase5.sqlite');
const testConfigPath = path.resolve(process.cwd(), 'tests/test_phase5_institute.config.json');

process.env.NODE_ENV = 'test';
process.env.DB_DIALECT = 'sqlite';
process.env.DB_STORAGE = 'db/test_phase5.sqlite';
process.env.CONFIG_PATH = 'tests/test_phase5_institute.config.json';
process.env.SESSION_SECRET = 'test-secret-phase5';

for (const f of [testDbPath, testConfigPath]) {
  if (fs.existsSync(f)) fs.unlinkSync(f);
}

const { sequelize } = require('../src/db/models');
const { runMigrations } = require('../src/db/migrate');
const { createApp } = require('../src/app');
const { computeFeeTotals } = require('../src/utils/fees');

let app;
let adminAgent;
let adminCsrf;

async function getCsrf(agent) {
  const res = await agent.get('/api/auth/csrf');
  return res.body.csrfToken;
}

describe('Phase 5: Fees, Payments, Discounts & PDF Receipts', () => {
  let groupId;
  let student1Id;

  beforeAll(async () => {
    await runMigrations(sequelize);
    app = createApp();

    adminAgent = request.agent(app);
    adminCsrf = await getCsrf(adminAgent);

    await adminAgent.post('/api/setup/complete').set('X-CSRF-Token', adminCsrf).send({
      instituteType: 'school',
      instituteName: 'Crescent School',
      shortCode: 'CS',
      academicSession: '2026-27',
      adminName: 'Admin',
      adminEmail: 'admin@crescent.edu',
      adminPassword: 'Password123',
    });

    await adminAgent.post('/api/auth/login').set('X-CSRF-Token', adminCsrf).send({
      identifier: 'admin@crescent.edu',
      password: 'Password123',
    });

    const g = await adminAgent.post('/api/groups').set('X-CSRF-Token', adminCsrf).send({ name: 'Class 5', section: 'A' });
    groupId = g.body.item.id;

    const s1 = await adminAgent.post('/api/users').set('X-CSRF-Token', adminCsrf).send({
      name: 'Stu Fee',
      email: 'stufee@crescent.edu',
      password: 'Password123',
      roles: ['student'],
      roll_number: 'F-01',
      group_id: groupId,
    });
    student1Id = s1.body.item.studentProfile.id;

    await adminAgent.post('/api/users').set('X-CSRF-Token', adminCsrf).send({
      name: 'Stu Other',
      email: 'other@crescent.edu',
      password: 'Password123',
      roles: ['student'],
      roll_number: 'F-02',
      group_id: groupId,
    });
  });

  afterAll(async () => {
    await sequelize.close();
    for (const f of [testDbPath, testConfigPath]) {
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }
  });

  it('computes fee totals, discounts, and statuses accurately', () => {
    expect(computeFeeTotals(10000, 2000, 0)).toEqual({
      total: 10000,
      discount: 2000,
      net: 8000,
      paid: 0,
      pending: 8000,
      status: 'pending',
    });
    expect(computeFeeTotals(10000, 2000, 3000).status).toBe('partial');
    expect(computeFeeTotals(10000, 2000, 8000).status).toBe('paid');
  });

  it('assigns fees, records payments, issues PDF receipt, and enforces student isolation', async () => {
    const assign = await adminAgent.post('/api/fees/assignments').set('X-CSRF-Token', adminCsrf).send({
      student_id: student1Id,
      title: 'Term 1 Fee',
      total_amount: 10000,
      discount_amount: 1000,
      due_date: '2000-01-01',
    });
    expect(assign.status).toBe(201);
    const feeId = assign.body.items[0].id;
    expect(assign.body.items[0].net_amount).toBe(9000);

    // Partial UPI payment
    const pay1 = await adminAgent.post('/api/fees/payments').set('X-CSRF-Token', adminCsrf).send({
      fee_assignment_id: feeId,
      amount: 4000,
      method: 'upi',
      reference_no: 'UPI-12345',
    });
    expect(pay1.status).toBe(201);
    expect(pay1.body.receipt.receipt_number).toMatch(/^RCPT-/);

    // Overpayment rejected
    const over = await adminAgent.post('/api/fees/payments').set('X-CSRF-Token', adminCsrf).send({
      fee_assignment_id: feeId,
      amount: 6000,
      method: 'cash',
    });
    expect(over.status).toBe(400);
    expect(over.body.error.code).toBe('OVERPAYMENT');

    // Defaulters includes feeId with pending 5000
    const def = await adminAgent.get('/api/fees/defaulters');
    expect(def.status).toBe(200);
    expect(def.body.items[0].pending_amount).toBe(5000);

    // Student 1 can download PDF receipt; Student 2 is blocked (403)
    const stu1 = request.agent(app);
    const stu1Csrf = await getCsrf(stu1);
    await stu1.post('/api/auth/login').set('X-CSRF-Token', stu1Csrf).send({
      identifier: 'stufee@crescent.edu',
      password: 'Password123',
    });
    const pdfRes = await stu1.get(`/api/fees/receipts/${pay1.body.receipt.id}/pdf`);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');

    const stu2 = request.agent(app);
    const stu2Csrf = await getCsrf(stu2);
    await stu2.post('/api/auth/login').set('X-CSRF-Token', stu2Csrf).send({
      identifier: 'other@crescent.edu',
      password: 'Password123',
    });
    const upload = await stu1.post('/api/profile/documents').set('X-CSRF-Token', stu1Csrf)
      .attach('document', pdfRes.body, 'receipt.pdf');
    expect(upload.status).toBe(201);
    const file = upload.body.item.file_path;
    try {
      expect((await stu1.get(file)).status).toBe(200);
      expect((await stu2.get(file)).status).toBe(404);
      expect((await request(app).get(file)).status).toBe(401);
      const invalid = await stu1.post('/api/profile/documents').set('X-CSRF-Token', stu1Csrf)
        .attach('document', Buffer.from('invalid'), 'invalid.pdf');
      expect(invalid.status).toBe(400);
    } finally {
      fs.unlinkSync(path.join(process.env.UPLOAD_DIR || 'uploads', path.basename(file)));
    }

    const blocked = await stu2.get(`/api/fees/receipts/${pay1.body.receipt.id}/pdf`);
    expect(blocked.status).toBe(403);
  });
  it('settles fully discounted fees and rounds to paise', () => {
    expect(computeFeeTotals(100, 100).status).toBe('paid');
    expect(computeFeeTotals(0.3, 0.1).pending).toBe(0.2);
  });

  it('serializes competing payments and excludes future dues', async () => {
    const fee = await adminAgent.post('/api/fees/assignments').set('X-CSRF-Token', adminCsrf).send({
      student_id: student1Id, title: 'New fee', total_amount: 10, due_date: '2999-01-01',
    });
    const id = fee.body.item?.id ?? fee.body.items[0].id;
    const post = (key) => adminAgent.post('/api/fees/payments').set('X-CSRF-Token', adminCsrf).send({
      fee_assignment_id: id, amount: 6.25, method: 'cash', request_key: key,
    });
    const outcomes = await Promise.all([post('first-test-payment'), post('second-test-payment')]);
    expect(outcomes.map((r) => r.status).sort()).toEqual([201, 400]);
    const winner = outcomes.find((r) => r.status === 201);
    expect((await post(winner.body.payment.request_key)).status).toBe(409);
    const overdue = await adminAgent.get('/api/fees/defaulters');
    expect(overdue.body.items.some((a) => a.id === id)).toBe(false);
  });
});
