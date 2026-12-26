const { Router } = require('express');
const { z } = require('zod');
const QRCode = require('qrcode');
const { sequelize, Student, FeeAssignment, UpiClaim, Integration } = require('../db/models');
const { requireAuth, requirePermission } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const { hasPermission } = require('../auth/permissions');
const { checkEdit } = require('../middleware/edit');
const { AppError } = require('../utils/errors');
const { logActivity } = require('../utils/activityLogger');
const { computeFeeTotals } = require('../utils/fees');

async function studentId(user) {
  const student = await Student.findOne({ where: { user_id: user.id } });
  if (!student) throw new AppError(403, 'FORBIDDEN', 'Student account required');
  return student.id;
}

async function scope(user) {
  return hasPermission(user.roles, 'fees:manage') ? {} : { student_id: await studentId(user) };
}

const payment = z.object({
  fee_assignment_id: z.number().int().positive(), amount: z.number().positive().multipleOf(0.01).max(999999999999.99),
});
const claim = payment.extend({
  payee: z.string().max(100),
  reference: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{8,35}$/),
  proof: z.string().max(1400000).regex(/^data:image\/(png;base64,iVBORw0KGgo|jpeg;base64,\/9j\/)[A-Za-z0-9+/]+=*$/).optional(),
});
const review = z.object({
  action: z.enum(['approve', 'reject', 'cancel']), verified: z.boolean().optional(),
  reason: z.string().trim().max(250).optional(),
});

async function validateFee(user, data, transaction) {
  const options = (await Integration.findByPk(1, { transaction, lock: Boolean(transaction) }))?.options;
  if (!options?.upi) throw new AppError(403, 'OFF', 'UPI payments are disabled');
  const fee = await FeeAssignment.findOne({ where: { student_id: await studentId(user), id: data.fee_assignment_id },
    transaction, lock: Boolean(transaction) });
  if (!fee) throw new AppError(404, 'FEE', 'Fee unavailable');
  const { pending } = computeFeeTotals(fee.total_amount, fee.discount_amount, fee.paid_amount);
  checkEdit(data.amount <= pending && (options.partial || data.amount === pending), 'Check the outstanding amount');
  checkEdit(!await UpiClaim.count({ where: { fee_assignment_id: fee.id, status: 'pending' }, transaction }),
    'Payment already awaiting verification');
  return { options, fee };
}

module.exports = function upiRoutes({ recordPayment, checkReference }) {
  const router = Router();
  router.use(requireAuth, (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.post('/intent', requirePermission('fees:read_own'), validateBody(payment), async (req, res) => {
    const data = req.validatedBody;
    const { options, fee } = await validateFee(req.authUser, data);
    if (req.app.locals.demo) return res.json({ payee: options.vpa, name: options.payee });
    const params = { pa: options.vpa, pn: options.payee, am: data.amount.toFixed(2), cu: 'INR', tn: 'Fee ' + fee.id };
    const link = 'upi://pay?' + Object.entries(params).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
    res.json({ link, qr: await QRCode.toDataURL(link, { width: 320 }), payee: options.vpa, name: options.payee });
  });

  router.post('/', requirePermission('fees:read_own'), validateBody(claim), async (req, res) => {
    const data = req.validatedBody;
    const item = await sequelize.transaction({ type: 'IMMEDIATE' }, async transaction => {
      const { options, fee } = await validateFee(req.authUser, data, transaction);
      checkEdit(data.payee === options.vpa, 'Payment details changed. Contact the institute before paying again.');
      await checkReference(data.reference, transaction);
      return UpiClaim.create({ ...data, student_id: fee.student_id, has_proof: Boolean(data.proof),
        status: 'pending', submitted_at: new Date() }, { transaction });
    });
    res.status(201).json({ id: item.id });
  });

  router.get('/', async (req, res) => {
    const items = await UpiClaim.findAll({ where: await scope(req.authUser), attributes: { exclude: ['proof'] },
      order: [['id', 'DESC']] });
    res.json({ items });
  });

  router.get('/:id/proof', async (req, res) => {
    const item = await UpiClaim.findOne({ attributes: ['proof'], where: { ...await scope(req.authUser), id: req.params.id } });
    if (!item?.proof) throw new AppError(404, 'PROOF', 'Screenshot unavailable');
    res.json({ proof: item.proof });
  });

  router.post('/:id', validateBody(review), async (req, res) => {
    const { action, verified, reason } = req.validatedBody;
    const user = req.authUser;
    const cancel = action === 'cancel';
    if (!cancel && !hasPermission(user.roles, 'fees:manage')) throw new AppError(403, 'FORBIDDEN', 'Fee manager required');
    const where = { id: req.params.id };
    if (cancel) where.student_id = await studentId(user);
    const result = await sequelize.transaction({ type: 'IMMEDIATE' }, async transaction => {
      const item = await UpiClaim.findOne({ where, transaction, lock: true, attributes: { exclude: ['proof'] } });
      if (!item) throw new AppError(404, 'CLAIM', 'Submission unavailable');
      checkEdit(item.status === 'pending', 'Submission already reviewed');
      let payment_id = null;
      if (action === 'approve') {
        checkEdit(verified, 'Confirm the bank credit first');
        const fee = await FeeAssignment.findByPk(item.fee_assignment_id, { transaction, lock: true });
        checkEdit(fee?.student_id === item.student_id, 'Fee has changed');
        const { createdPayment } = await recordPayment(fee, { amount: Number(item.amount), method: 'upi',
          reference_no: item.reference, request_key: 'manual-upi-claim-' + item.id, claimId: item.id }, user.id, transaction);
        payment_id = createdPayment.id;
      } else if (!cancel) checkEdit(reason, 'Enter a reason for rejection');
      const status = cancel ? 'cancelled' : payment_id ? 'approved' : 'rejected';
      await item.update({ status, reviewed_by: user.id, reviewed_at: new Date(), payment_id,
        reason: status === 'rejected' ? reason : null }, { transaction });
      return { status, payment_id };
    });
    await logActivity({ userId: user.id, action, entityType: 'upi_claim', entityId: where.id, details: result });
    res.json(result);
  });
  return router;
};
