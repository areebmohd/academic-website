const express = require('express');
const { Op } = require('sequelize');
const { z } = require('zod');
const { Subject } = require('../db/models');
const { requireAuth, requirePermission } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const { getPagination } = require('../utils/pagination');
const { sendError } = require('../utils/errors');

const router = express.Router();

const subjectSchema = z.object({
  name: z.string().trim().min(1).max(120),
  code: z.string().trim().max(40).optional().default(''),
});

router.get('/', requireAuth, requirePermission('subjects:read'), async (req, res, next) => {
  try {
    const { page, limit, offset } = getPagination(req.query);
    const search = (req.query.search || '').trim();
    const where = search
      ? {
          [Op.or]: [
            { name: { [Op.like]: `%${search}%` } },
            { code: { [Op.like]: `%${search}%` } },
          ],
        }
      : {};

    const { rows, count } = await Subject.findAndCountAll({
      where,
      order: [['name', 'ASC']],
      limit,
      offset,
    });

    return res.json({ items: rows, pagination: { page, limit, total: count } });
  } catch (err) {
    return next(err);
  }
});

router.post('/', requireAuth, requirePermission('subjects:manage'), validateBody(subjectSchema), async (req, res, next) => {
  try {
    const item = await Subject.create(req.validatedBody);
    return res.status(201).json({ item, message: 'Subject created' });
  } catch (err) {
    return next(err);
  }
});

router.put('/:id', requireAuth, requirePermission('subjects:manage'), validateBody(subjectSchema.partial()), async (req, res, next) => {
  try {
    const item = await Subject.findByPk(req.params.id);
    if (!item) return sendError(res, 404, 'NOT_FOUND', 'Subject not found');
    await item.update(req.validatedBody);
    return res.json({ item, message: 'Subject updated' });
  } catch (err) {
    return next(err);
  }
});

router.delete('/:id', requireAuth, requirePermission('subjects:manage'), async (req, res, next) => {
  try {
    const deleted = await Subject.destroy({ where: { id: req.params.id } });
    if (!deleted) return sendError(res, 404, 'NOT_FOUND', 'Subject not found');
    return res.json({ message: 'Subject deleted' });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
