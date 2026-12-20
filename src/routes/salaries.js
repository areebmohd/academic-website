const { registerEdit, checkEdit } = require('../middleware/edit');
const { today } = require('../utils/date');
const express = require('express');
const { Op } = require('sequelize');
const PDFDocument = require('pdfkit');
const { z } = require('zod');
const { TeacherSalary, TeacherAttendance, User, Role } = require('../db/models');
const { requireAuth } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const { hasPermission } = require('../auth/permissions');
const { getEffectiveConfig } = require('../config/instituteConfig');
const { logActivity } = require('../utils/activityLogger');
const { sendError } = require('../utils/errors');

const router = express.Router();

const upsertSalarySchema = z.object({
  teacher_id: z.coerce.number().int().positive(),
  month: z.string().trim().regex(/^\d{4}-\d{2}$/, 'Month must be YYYY-MM'),
  base_salary: z.coerce.number().min(0),
  bonus: z.coerce.number().min(0).optional().default(0),
  deductions: z.coerce.number().min(0).optional().default(0),
  notes: z.string().trim().max(500).optional().default(''),
});

const paySchema = z.object({
  paid_date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Paid date must be YYYY-MM-DD').optional(),
  payment_method: z.enum(['cash', 'upi', 'bank_transfer', 'cheque']).optional().default('bank_transfer'),
  reference_no: z.string().trim().max(120).optional().default(''),
  notes: z.string().trim().max(500).optional().default(''),
});

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const canManage = hasPermission(req.authUser.roles, 'salary:manage');
    const canReadOwn = hasPermission(req.authUser.roles, 'salary:read_own');
    if (!canManage && !canReadOwn) {
      return sendError(res, 403, 'FORBIDDEN', 'Missing permission to view salaries');
    }

    const where = {};
    if (!canManage) {
      where.teacher_id = req.authUser.id;
    } else if (req.query.teacher_id) {
      where.teacher_id = Number.parseInt(req.query.teacher_id, 10);
    }
    if (req.query.month && /^\d{4}-\d{2}$/.test(String(req.query.month))) {
      where.month = String(req.query.month);
    }

    const items = await TeacherSalary.findAll({
      where,
      include: [
        { model: User, as: 'teacher', attributes: ['id', 'name', 'email', 'phone', 'avatar_path'] },
        { model: User, as: 'creator', attributes: ['id', 'name'] },
      ],
      order: [
        ['month', 'DESC'],
        ['id', 'DESC'],
      ],
      limit: 200,
    });

    // Attach absent days count per (teacher_id, month) for quick payroll context
    const months = [...new Set(items.map((i) => i.month))];
    const absentMap = new Map();
    if (months.length > 0) {
      const attRows = await TeacherAttendance.findAll({
        where: {
          status: 'absent',
          ...(canManage ? {} : { teacher_id: req.authUser.id }),
        },
        attributes: ['teacher_id', 'date'],
      });
      for (const a of attRows) {
        const key = `${a.teacher_id}_${String(a.date).slice(0, 7)}`;
        if (!absentMap.has(key)) absentMap.set(key, []);
        absentMap.get(key).push(a.date);
      }
    }

    const out = items.map((s) => {
      const dates = (absentMap.get(`${s.teacher_id}_${s.month}`) || []).sort();
      return {
        ...s.toJSON(),
        absent_days: dates.length,
        absent_dates: dates,
      };
    });

    return res.json({ items: out });
  } catch (err) {
    return next(err);
  }
});

function countWorkingDaysInMonth(monthStr, workingDays, holidays) {
  const [yr, mo] = monthStr.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(yr, mo, 0)).getUTCDate();
  const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const workingSet = new Set(workingDays || []);
  const holidaySet = new Set(holidays || []);
  let count = 0;
  for (let d = 1; d <= daysInMonth; d += 1) {
    const dt = new Date(Date.UTC(yr, mo - 1, d, 12, 0, 0));
    const iso = dt.toISOString().slice(0, 10);
    const dayName = weekdays[dt.getUTCDay()];
    if (workingSet.size > 0 && !workingSet.has(dayName)) continue;
    if (holidaySet.has(iso)) continue;
    count += 1;
  }
  return count;
}

router.get('/calculate-deduction', requireAuth, async (req, res, next) => {
  try {
    if (!hasPermission(req.authUser.roles, 'salary:manage')) {
      return sendError(res, 403, 'FORBIDDEN', 'Missing permission to calculate salary deductions');
    }
    const teacherId = Number.parseInt(req.query.teacher_id, 10);
    const month = String(req.query.month || '');
    const baseSalary = Number(req.query.base_salary || 0);
    if (!teacherId || !/^\d{4}-\d{2}$/.test(month) || Number.isNaN(baseSalary) || baseSalary < 0) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Provide valid teacher_id, month (YYYY-MM), and base_salary');
    }

    const config = await getEffectiveConfig();
    const workingDaysInMonth = countWorkingDaysInMonth(month, config.workingDays, config.holidays);
    const absentDays = await TeacherAttendance.count({
      where: {
        teacher_id: teacherId,
        status: 'absent',
        date: { [Op.like]: `${month}%` },
      },
    });

    const perDay = workingDaysInMonth > 0 ? baseSalary / workingDaysInMonth : 0;
    const suggestedDeduction = Math.round(perDay * absentDays);

    return res.json({
      teacher_id: teacherId,
      month,
      working_days_in_month: workingDaysInMonth,
      absent_days: absentDays,
      per_day: Math.round(perDay * 100) / 100,
      suggested_deduction: suggestedDeduction,
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/', requireAuth, validateBody(upsertSalarySchema), async (req, res, next) => {
  try {
    if (!hasPermission(req.authUser.roles, 'salary:manage')) {
      return sendError(res, 403, 'FORBIDDEN', 'Missing permission to manage salaries');
    }

    const data = req.validatedBody;
    const teacher = await User.findByPk(data.teacher_id, {
      include: [{ model: Role, as: 'roles' }],
    });
    if (!teacher || !(teacher.roles || []).some((r) => r.name === 'teacher')) {
      return sendError(res, 404, 'NOT_FOUND', 'Teacher not found');
    }

    const net_salary = Math.max(0, Number(data.base_salary) + Number(data.bonus) - Number(data.deductions));
    const existing = await TeacherSalary.findOne({
      where: { teacher_id: data.teacher_id, month: data.month },
    });

    let item;
    if (existing) {
      const [changed] = await TeacherSalary.update({
        base_salary: data.base_salary,
        bonus: data.bonus,
        deductions: data.deductions,
        net_salary,
        notes: data.notes || existing.notes,
      }, { where: { id: existing.id, status: 'pending' } });
      if (!changed) return sendError(res, 409, 'ALREADY_PAID', 'Paid salary cannot be edited');
      item = await existing.reload();
    } else {
      item = await TeacherSalary.create({
        teacher_id: data.teacher_id,
        month: data.month,
        base_salary: data.base_salary,
        bonus: data.bonus,
        deductions: data.deductions,
        net_salary,
        status: 'pending',
        notes: data.notes || null,
        created_by: req.authUser.id,
      });
    }

    await logActivity({
      userId: req.authUser.id,
      action: existing ? 'UPDATE' : 'CREATE',
      entityType: 'TeacherSalary',
      entityId: item.id,
      details: { teacher_id: data.teacher_id, month: data.month, net_salary },
    });

    return res.status(existing ? 200 : 201).json({
      item,
      message: existing ? 'Salary record updated' : 'Salary record created',
    });
  } catch (err) {
    return next(err);
  }
});

router.put('/:id/pay', requireAuth, validateBody(paySchema), async (req, res, next) => {
  try {
    if (!hasPermission(req.authUser.roles, 'salary:manage')) {
      return sendError(res, 403, 'FORBIDDEN', 'Missing permission to pay salaries');
    }

    const item = await TeacherSalary.findByPk(req.params.id);
    if (!item) return sendError(res, 404, 'NOT_FOUND', 'Salary record not found');

    const data = req.validatedBody;
    const paidDate = data.paid_date || today();

    const [changed] = await TeacherSalary.update({
      status: 'paid',
      paid_date: paidDate,
      payment_method: data.payment_method,
      reference_no: data.reference_no || null,
      notes: data.notes || item.notes,
    }, { where: { id: item.id, status: 'pending' } });
    if (!changed) return sendError(res, 409, 'ALREADY_PAID', 'Salary already paid');
    await item.reload();

    await logActivity({
      userId: req.authUser.id,
      action: 'PAY_SALARY',
      entityType: 'TeacherSalary',
      entityId: item.id,
      details: { teacher_id: item.teacher_id, month: item.month, net_salary: item.net_salary, payment_method: data.payment_method },
    });

    return res.json({ item, message: 'Salary marked as paid' });
  } catch (err) {
    return next(err);
  }
});

router.get('/:id/slip/pdf', requireAuth, async (req, res, next) => {
  try {
    const canManage = hasPermission(req.authUser.roles, 'salary:manage');
    const canReadOwn = hasPermission(req.authUser.roles, 'salary:read_own');
    if (!canManage && !canReadOwn) {
      return sendError(res, 403, 'FORBIDDEN', 'Missing permission to download salary slip');
    }

    const item = await TeacherSalary.findByPk(req.params.id, {
      include: [{ model: User, as: 'teacher', attributes: ['id', 'name', 'email', 'phone'] }],
    });
    if (!item) return sendError(res, 404, 'NOT_FOUND', 'Salary record not found');
    if (!canManage && item.teacher_id !== req.authUser.id) {
      return sendError(res, 403, 'FORBIDDEN', 'You can only download your own salary slip');
    }

    const absentRows = await TeacherAttendance.findAll({
      where: {
        teacher_id: item.teacher_id,
        status: 'absent',
        date: { [Op.like]: `${item.month}%` },
      },
      attributes: ['date'],
      order: [['date', 'ASC']],
    });
    const absentDates = absentRows.map((a) => a.date);

    const config = await getEffectiveConfig();
    const doc = new PDFDocument({ margin: 45, size: 'A4' });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="salary-slip-${item.month}-${item.teacher_id}.pdf"`);
    doc.pipe(res);

    doc.fontSize(20).font('Helvetica-Bold').fillColor('#111111').text(config.instituteName, 45, 45, { width: 505, align: 'center' });
    doc
      .fontSize(10.5)
      .font('Helvetica')
      .fillColor('#6b7280')
      .text(`Salary Slip  |  Month ${item.month}`, 45, doc.y + 4, { width: 505, align: 'center' });
    doc.moveDown(1.2);

    doc.fontSize(11).font('Helvetica-Bold').fillColor('#111111').text(`Teacher   ${item.teacher?.name || ''}`, 45);
    doc.fontSize(10).font('Helvetica').fillColor('#374151');
    if (item.teacher?.email) doc.text(`Email   ${item.teacher.email}`, 45);
    if (item.teacher?.phone) doc.text(`Phone   ${item.teacher.phone}`, 45);
    doc.text(`Status   ${item.status.toUpperCase()}${item.paid_date ? `  |  Paid on ${item.paid_date}` : ''}`, 45);
    if (item.payment_method) doc.text(`Payment Method   ${item.payment_method.toUpperCase()}${item.reference_no ? `  |  Ref ${item.reference_no}` : ''}`, 45);
    doc.moveDown(1);

    const startX = 45;
    const colW = [320, 185];
    const totalW = 505;
    let y = doc.y;

    doc.rect(startX, y, totalW, 24).fill('#eef2ff');
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#2557f6');
    doc.text('Component', startX + 8, y + 7, { width: colW[0] - 16 });
    doc.text('Amount (INR)', startX + colW[0] + 8, y + 7, { width: colW[1] - 16, align: 'right' });
    y += 24;

    const dedLabel = absentDates.length > 0 && Number(item.deductions) > 0
      ? `Deductions (${absentDates.length} absent day(s))`
      : 'Deductions';
    const rows = [
      ['Base Salary', `INR ${Number(item.base_salary).toLocaleString('en-IN')}`],
      ['Bonus / Allowance', `+ INR ${Number(item.bonus).toLocaleString('en-IN')}`],
      [dedLabel, `- INR ${Number(item.deductions).toLocaleString('en-IN')}`],
    ];
    rows.forEach((r, idx) => {
      if (idx % 2 === 1) doc.rect(startX, y, totalW, 24).fill('#f7f7f9');
      doc.font('Helvetica').fontSize(10).fillColor('#111111');
      doc.text(r[0], startX + 8, y + 7, { width: colW[0] - 16 });
      doc.text(r[1], startX + colW[0] + 8, y + 7, { width: colW[1] - 16, align: 'right' });
      y += 24;
      doc.moveTo(startX, y).lineTo(startX + totalW, y).lineWidth(0.5).stroke('#e5e7eb');
    });

    doc.rect(startX, y, totalW, 28).fill('#eef2ff');
    doc.font('Helvetica-Bold').fontSize(11).fillColor('#2557f6');
    doc.text('Net Salary', startX + 8, y + 8, { width: colW[0] - 16 });
    doc.text(`INR ${Number(item.net_salary).toLocaleString('en-IN')}`, startX + colW[0] + 8, y + 8, { width: colW[1] - 16, align: 'right' });
    y += 40;

    if (absentDates.length > 0 && Number(item.deductions) > 0) {
      doc.font('Helvetica').fontSize(9.5).fillColor('#6b7280').text(
        `Deduction Reason   Absent on ${absentDates.join(', ')}`,
        startX,
        y,
        { width: totalW }
      );
      y = doc.y + 6;
    }
    if (item.notes) {
      doc.font('Helvetica').fontSize(9.5).fillColor('#6b7280').text(`Notes   ${item.notes}`, startX, y, { width: totalW });
    }

    doc.end();
  } catch (err) {
    return next(err);
  }
});

registerEdit(router, '/:id', TeacherSalary, upsertSalarySchema.omit({ teacher_id: true, month: true }), {
  permission: 'salary:manage',
  prepare(row, fields) {
    checkEdit(row.status === 'pending', 'Paid salaries are locked');
    fields.net_salary = Math.max(0, Math.round((fields.base_salary + fields.bonus - fields.deductions) * 100) / 100);
  },
});

module.exports = router;
