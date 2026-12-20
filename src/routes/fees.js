const { registerEdit, checkEdit } = require('../middleware/edit');
const { today } = require('../utils/date');
const express = require('express');
const { Op } = require('sequelize');
const { z } = require('zod');
const { sequelize, FeeStructure, FeeAssignment, Payment, Receipt, Student, Enrollment, Group, User } = require('../db/models');
const { requireAuth, requirePermission, requireFeature } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const { hasPermission } = require('../auth/permissions');
const { getEffectiveConfig } = require('../config/instituteConfig');
const { computeFeeTotals, streamFeeReceiptPdf } = require('../utils/fees');
const { getPagination } = require('../utils/pagination');
const { sendMail } = require('../utils/mailer');
const { logActivity } = require('../utils/activityLogger');
const { sendError } = require('../utils/errors');

const router = express.Router();
router.use(requireFeature('fees'));

const money = z.coerce.number().nonnegative().max(Number.MAX_SAFE_INTEGER / 100).multipleOf(0.01);
const overdue = () => ({
  status: { [Op.in]: ['pending', 'partial'] },
  due_date: { [Op.lt]: today() },
  net_amount: { [Op.gt]: sequelize.col('paid_amount') },
});

const structureSchema = z.object({
  group_id: z.coerce.number().int().positive().nullable().optional(),
  title: z.string().trim().min(2).max(200),
  period: z.enum(['monthly', 'quarterly', 'semester', 'term', 'session']).default('session'),
  amount: money.positive(),
  due_date: z.preprocess((d) => d === '' ? null : d, z.iso.date().nullish()),
});

const assignSchema = z.object({
  student_id: z.coerce.number().int().positive().optional(),
  group_id: z.coerce.number().int().positive().optional(),
  fee_structure_id: z.coerce.number().int().positive().optional().nullable(),
  title: z.string().trim().min(2).max(200),
  total_amount: money.positive(),
  discount_amount: money.default(0),
  due_date: z.preprocess((d) => d === '' ? null : d, z.iso.date().nullish()),
}).refine((d) => Boolean(d.student_id || d.group_id), {
  message: 'Either student_id or group_id is required',
});

const paymentSchema = z.object({
  request_key: z.string().min(16).max(80).optional(),
  fee_assignment_id: z.coerce.number().int().positive(),
  amount: money.positive(),
  method: z.enum(['cash', 'upi', 'bank_transfer', 'online']).default('cash'),
  reference_no: z.string().trim().max(100).optional().nullable(),
});

router.get('/structures', requireAuth, requirePermission('fees:manage'), async (req, res, next) => {
  try {
    const items = await FeeStructure.findAll({
      include: [{ model: Group, as: 'group', attributes: ['id', 'name', 'section'] }],
      order: [['id', 'DESC']],
    });
    return res.json({ items });
  } catch (err) {
    return next(err);
  }
});

router.post('/structures', requireAuth, requirePermission('fees:manage'), validateBody(structureSchema), async (req, res, next) => {
  try {
    const item = await FeeStructure.create(req.validatedBody);
    return res.status(201).json({ item, message: 'Fee structure created' });
  } catch (err) {
    return next(err);
  }
});

router.get('/assignments', requireAuth, async (req, res, next) => {
  try {
    const isAdmin = hasPermission(req.authUser.roles, 'fees:read_all');
    const isStudent = hasPermission(req.authUser.roles, 'fees:read_own');
    if (!isAdmin && !isStudent) {
      return sendError(res, 403, 'FORBIDDEN', 'Missing permission to view fees');
    }

    const { page, limit, offset } = getPagination(req.query);
    const where = {};
    if (req.query.status) where.status = req.query.status;

    if (!isAdmin) {
      const stu = await Student.findOne({ where: { user_id: req.authUser.id } });
      if (!stu) return res.json({ items: [], pagination: { page, limit, total: 0 } });
      where.student_id = stu.id;
    } else if (req.query.student_id) {
      where.student_id = Number(req.query.student_id);
    }

    const { rows, count } = await FeeAssignment.findAndCountAll({
      where,
      include: [
        { model: Student, as: 'student', include: [{ model: User, as: 'user', attributes: ['id', 'name', 'email'] }] },
        { model: Payment, as: 'payments', include: [{ model: Receipt, as: 'receipt' }] },
      ],
      order: [['id', 'DESC']],
      limit,
      offset,
      distinct: true,
    });

    return res.json({ items: rows, pagination: { page, limit, total: count } });
  } catch (err) {
    return next(err);
  }
});

router.post('/assignments', requireAuth, requirePermission('fees:manage'), validateBody(assignSchema), async (req, res, next) => {
  try {
    const data = req.validatedBody;
    const totals = computeFeeTotals(data.total_amount, data.discount_amount, 0);

    let targetStudentIds = [];
    if (data.student_id) {
      targetStudentIds = [data.student_id];
    } else if (data.group_id) {
      const enrollments = await Enrollment.findAll({ where: { group_id: data.group_id, status: 'active' } });
      targetStudentIds = enrollments.map((e) => e.student_id);
    }

    if (targetStudentIds.length === 0) {
      return sendError(res, 400, 'NO_STUDENTS', 'No target students found for fee assignment');
    }

    const created = await FeeAssignment.bulkCreate([...new Set(targetStudentIds)].map((student_id) => ({
      student_id,
      fee_structure_id: data.fee_structure_id || null,
      title: data.title,
      total_amount: totals.total,
      discount_amount: totals.discount,
      net_amount: totals.net,
      paid_amount: 0,
      status: totals.status,
      due_date: data.due_date || null,
    })), { validate: true });

    return res.status(201).json({ items: created, assignedCount: created.length, message: `Fee assigned to ${created.length} student(s)` });
  } catch (err) {
    return next(err);
  }
});

router.post('/payments', requireAuth, requirePermission('fees:manage'), validateBody(paymentSchema), async (req, res, next) => {
  try {
    const data = req.validatedBody;
    let createdPayment;
    let createdReceipt;
    await sequelize.transaction({ type: 'IMMEDIATE' }, async (t) => {
      const assignment = await FeeAssignment.findByPk(data.fee_assignment_id, { transaction: t, lock: t.LOCK.UPDATE });
      if (!assignment) throw Object.assign(new Error('Fee assignment not found'), { status: 404, code: 'NOT_FOUND' });
      if (data.request_key && await Payment.count({ where: { request_key: data.request_key }, transaction: t })) {
        throw Object.assign(new Error('Payment already recorded'), { status: 409, code: 'DUPLICATE_PAYMENT' });
      }
      const { pending } = computeFeeTotals(assignment.total_amount, assignment.discount_amount, assignment.paid_amount);
      if (data.amount > pending) throw Object.assign(new Error('Payment exceeds remaining balance (' + pending + ')'), {
        status: 400, code: 'OVERPAYMENT',
      });
      createdPayment = await Payment.create(
        {
          request_key: data.request_key || null,
          fee_assignment_id: assignment.id,
          student_id: assignment.student_id,
          amount: data.amount,
          method: data.method,
          reference_no: data.reference_no || null,
          recorded_by: req.authUser.id,
        },
        { transaction: t }
      );

      const nextPaid = Number(assignment.paid_amount) + data.amount;
      const totals = computeFeeTotals(assignment.total_amount, assignment.discount_amount, nextPaid);
      await assignment.update({ paid_amount: totals.paid, status: totals.status }, { transaction: t });

      const receiptNo = `RCPT-${Date.now()}-${createdPayment.id}`;
      createdReceipt = await Receipt.create(
        {
          payment_id: createdPayment.id,
          receipt_number: receiptNo,
        },
        { transaction: t }
      );
    });

    await logActivity({
      userId: req.authUser.id,
      action: 'create',
      entityType: 'payment',
      entityId: createdPayment.id,
      details: { amount: data.amount, method: data.method },
    });

    return res.status(201).json({
      payment: createdPayment,
      receipt: createdReceipt,
      message: 'Payment recorded & receipt issued',
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/receipts/:receiptId/pdf', requireAuth, async (req, res, next) => {
  try {
    const receipt = await Receipt.findByPk(req.params.receiptId, {
      include: [
        {
          model: Payment,
          as: 'payment',
          include: [
            { model: FeeAssignment, as: 'assignment' },
            { model: Student, as: 'student', include: [{ model: User, as: 'user', attributes: ['id', 'name', 'email'] }] },
          ],
        },
      ],
    });

    if (!receipt || !receipt.payment) return sendError(res, 404, 'NOT_FOUND', 'Receipt not found');

    const isAdmin = hasPermission(req.authUser.roles, 'fees:read_all');
    if (!isAdmin && receipt.payment.student?.user_id !== req.authUser.id) {
      return sendError(res, 403, 'FORBIDDEN', 'You can only download your own fee receipts');
    }

    const config = await getEffectiveConfig();
    return streamFeeReceiptPdf(res, {
      config,
      receipt,
      payment: receipt.payment,
      assignment: receipt.payment.assignment,
      student: receipt.payment.student,
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/defaulters', requireAuth, requirePermission('fees:read_all'), async (req, res, next) => {
  try {
    const items = await FeeAssignment.findAll({
      where: overdue(),
      include: [
        { model: Student, as: 'student', include: [{ model: User, as: 'user', attributes: ['id', 'name', 'email', 'phone'] }] },
      ],
      order: [['due_date', 'ASC'], ['id', 'DESC']],
    });

    const formatted = items.map((a) => ({
      ...a.toJSON(),
      pending_amount: computeFeeTotals(a.total_amount, a.discount_amount, a.paid_amount).pending,
    }));

    return res.json({ items: formatted });
  } catch (err) {
    return next(err);
  }
});

router.post('/defaulters/remind', requireAuth, requirePermission('fees:manage'), async (req, res, next) => {
  try {
    const items = await FeeAssignment.findAll({
      where: overdue(),
      include: [{ model: Student, as: 'student', include: [{ model: User, as: 'user', attributes: ['name', 'email'] }] }],
    });

    let sentCount = 0;
    for (const a of items) {
      const target = a.student?.guardian_email || a.student?.user?.email;
      const pending = computeFeeTotals(a.total_amount, a.discount_amount, a.paid_amount).pending;
      if (target && pending > 0) {
        const delivery = await sendMail({
          to: target,
          subject: `Fee Reminder: ${a.title}`,
          text: `Pending balance for ${a.student?.user?.name || 'Student'} (${a.title}) is INR ${pending}.`,
        });
        if (!delivery.mocked) sentCount += 1;
      }
    }

    return res.json({ sentCount, message: `Sent ${sentCount} fee reminder(s)` });
  } catch (err) {
    return next(err);
  }
});

registerEdit(router, '/structures/:id', FeeStructure, structureSchema.omit({ group_id: true }), {
  permission: 'fees:manage',
});

registerEdit(router, '/assignments/:id', FeeAssignment, z.object({
  title: structureSchema.shape.title, due_date: structureSchema.shape.due_date,
  total_amount: money.positive(), discount_amount: money,
}), {
  permission: 'fees:manage',
  async prepare(row, fields, transaction) {
    checkEdit(!row.paid_amount && !await Payment.count({ where: { fee_assignment_id: row.id }, transaction }),
      'Fees with recorded payments are locked');
    checkEdit(fields.discount_amount <= fields.total_amount, 'Discount cannot exceed the total');
    const totals = computeFeeTotals(fields.total_amount, fields.discount_amount);
    fields.net_amount = totals.net;
    fields.status = totals.status;
  },
});

module.exports = router;
