const router = require('express').Router();
const { z } = require('zod');
const { Integration, WhatsAppGroup, Group, Student, Enrollment } = require('../db/models');
const { requireAuth, requirePermission } = require('../middleware/auth');
const { hasPermission } = require('../auth/permissions');
const { getTeacherAssignedGroupIds } = require('../utils/pagination');
const { logActivity } = require('../utils/activityLogger');
const { AppError } = require('../utils/errors');

const settings = z.object({
  whatsapp: z.boolean(), phone: z.string().trim().regex(/^$|^[1-9]\d{7,14}$/, 'Use international digits including country code'),
  prefix: z.string().regex(/^[1-9]\d{0,2}$/, 'Enter a country code such as 91'),
  upi: z.boolean(), partial: z.boolean(),
  vpa: z.string().trim().max(100).regex(/^$|^[\w.-]{2,}@[a-zA-Z0-9.-]{2,}$/, 'Enter a valid UPI ID'),
  payee: z.string().trim().max(80),
}).strict().refine(d => !d.upi || (d.vpa && d.payee), 'Enter the institute UPI ID and payee name');

function parse(schema, data) {
  const result = schema.safeParse(data);
  if (!result.success) throw new AppError(400, 'INVALID', result.error.issues[0].message);
  return result.data;
}

router.use(requireAuth, (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

router.get('/', async (req, res) => {
  const options = (await Integration.findByPk(1))?.options || { prefix: '91' };
  if (!hasPermission(req.authUser.roles, 'settings:write')) {
    return res.json({ whatsapp: options.whatsapp, phone: options.whatsapp ? options.phone : '',
      prefix: options.prefix, upi: options.upi, partial: options.partial });
  }
  res.json(options);
});

router.put('/', requirePermission('settings:write'), async (req, res) => {
  const options = parse(settings, req.body);
  const payment = req.app.locals.demo?.payment;
  if (payment && options.upi && (options.vpa !== payment.vpa || options.payee !== payment.payee)) {
    throw new AppError(409, 'DEMO_PAYMENT', 'The shared demo only supports the sample UPI recipient.');
  }
  await Integration.upsert({ id: 1, options });
  await logActivity({ userId: req.authUser.id, action: 'update', entityType: 'integrations',
    details: { whatsapp: options.whatsapp, upi: options.upi, vpa: options.vpa, payee: options.payee } });
  res.json(options);
});

router.use(async (req, res, next) => {
  if (!(await Integration.findByPk(1))?.options.whatsapp) throw new AppError(403, 'OFF', 'WhatsApp disabled');
  next();
});

router.get('/groups', async (req, res) => {
  const { id, roles } = req.authUser;
  const staff = hasPermission(roles, 'groups:read');
  const where = { is_archived: false };
  if (!staff) {
    const student = await Student.findOne({ where: { user_id: id } });
    if (!student) return res.json({ items: [] });
    where.id = (await Enrollment.findAll({ where: { student_id: student.id, status: 'active' } })).map(e => e.group_id);
  } else if (!hasPermission(roles, 'groups:manage')) where.id = await getTeacherAssignedGroupIds(id);
  const groups = await Group.findAll({ where, attributes: ['id', 'name', 'section'], order: [['name', 'ASC']] });
  const filter = { group_id: groups.map(g => g.id) };
  if (!staff) Object.assign(filter, { audience: 'students', visible: true });
  const items = await WhatsAppGroup.findAll({ where: filter, order: [['name', 'ASC']] });
  res.json({ items, groups: staff ? groups : undefined });
});

router.put('/groups', requirePermission('groups:manage'), async (req, res) => {
  const { id, ...fields } = parse(z.object({
    id: z.number().int().positive().optional(), group_id: z.number().int().positive(),
    audience: z.enum(['students', 'parents']), name: z.string().trim().min(2).max(100),
    invite: z.string().trim().max(250).regex(/^$|^https:\/\/chat\.whatsapp\.com\/[\w-]+(?:\?[\w=&%-]+)?$/, 'Use a WhatsApp group invitation URL'),
    visible: z.boolean(),
  }).strict(), req.body);
  if (!await Group.count({ where: { id: fields.group_id, is_archived: false } })) throw new AppError(404, 'GROUP', 'Class unavailable');
  fields.visible = Boolean(fields.visible && fields.invite && fields.audience === 'students');
  const item = id ? await WhatsAppGroup.findByPk(id) : WhatsAppGroup.build();
  if (!item) throw new AppError(404, 'GROUP', 'Group unavailable');
  await item.set(fields).save();
  res.json({ item });
});

router.delete('/groups/:id', requirePermission('groups:manage'), async (req, res) => {
  await WhatsAppGroup.destroy({ where: { id: parse(z.coerce.number().int().positive(), req.params.id) } });
  res.json({ message: 'Group removed from portal' });
});

module.exports = router;
