const fs = require('node:fs');
const path = require('node:path');
const PDFDocument = require('pdfkit');
const express = require('express');
const { Op } = require('sequelize');
const { getEffectiveConfig } = require('../config/instituteConfig');
const { requireAuth } = require('../middleware/auth');
const { enrolled, teaches, canReadNotice } = require('../auth/scope');
const { getUploadDir } = require('../utils/upload');
const {
  User, UserDocument, Student, StudyDocument, Assignment, Submission, Notice, CertificateTemplate,
} = require('../db/models');

const router = express.Router();

// These three paths are reserved by the demo seed. Real uploads always take precedence.
const samples = new Map([
  ['sample-notes.pdf', ['Formula sheet', 'Average speed = distance / elapsed time', 'Force = mass x acceleration', 'Work = force x distance along the force']],
  ['lab-manual.pdf', ['Lab manual', 'Measure the length and width of a sheet of paper three times.', 'Record all measurements in centimetres and calculate the mean of each dimension.', 'Estimate the area using the two means. Compare with a classmate and discuss measurement error.']],
  ['pyq-set.pdf', ['Practice questions', '1. Factor the expression x^2 - 5x + 6.', '2. Find the gradient of the line joining (2, 3) and (5, 9).', '3. A rectangle has a perimeter of 30 cm and a width of 6 cm. Calculate its area.']],
]);

async function allowed(user, file, config) {
  if (user.roles.includes('admin')) return true;
  if (await UserDocument.count({ where: { file_path: file, user_id: user.id } })) return true;
  if (await User.count({ where: { avatar_path: file } })) return true;
  const student = await Student.findOne({ where: { user_id: user.id } });
  if (student?.photo_path === file) return true;
  if (config.modules.documents) {
    const doc = await StudyDocument.findOne({ where: { file_path: file } });
    if (doc) return !doc.group_id || await teaches(user, doc.group_id) || (student && enrolled(student.id, doc.group_id));
  }
  if (config.modules.assignments) {
    const sub = await Submission.findOne({ where: { file_path: file }, include: [{ model: Assignment, as: 'assignment' }] });
    if (sub) return sub.student_id === student?.id || teaches(user, sub.assignment.group_id);
  }
  if (config.modules.notices) {
    const notice = await Notice.findOne({ where: { attachment_path: file } });
    if (notice) return canReadNotice(user, notice);
  }
  if (config.modules.certificates && user.roles.includes('teacher')) {
    return CertificateTemplate.count({ where: { [Op.or]: [{ background_image_path: file }, { logo_path: file }] } });
  }
  return false;
}

router.get('/:name', async (req, res, next) => {
  if (!/^[a-z0-9_-]+[.](png|jpe?g|webp|pdf|svg)$/i.test(req.params.name)) return res.sendStatus(404);
  req.uploadPath = '/uploads/' + req.params.name;
  req.instituteConfig = await getEffectiveConfig();
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "sandbox; default-src 'none'; style-src 'unsafe-inline'",
    'Cache-Control': 'private, no-store',
  });
  if (req.instituteConfig.logoPath === req.uploadPath) return res.sendFile(req.params.name, { root: getUploadDir() });
  return next();
}, requireAuth, async (req, res) => {
  if (!await allowed(req.authUser, req.uploadPath, req.instituteConfig)) return res.sendStatus(404);
  const root = getUploadDir();
  if (samples.has(req.params.name) && !fs.existsSync(path.join(root, req.params.name))) {
    const record = await StudyDocument.findOne({ where: { file_path: req.uploadPath } });
    if (!record || !req.instituteConfig.modules.documents) return res.sendStatus(404);
    const [title, ...lines] = samples.get(req.params.name);
    const doc = new PDFDocument({ size: 'A4' });
    res.type('pdf');
    doc.pipe(res);
    doc.fontSize(11).fillColor('#475569').text('DEMO MATERIAL  /  ' + req.instituteConfig.instituteName);
    doc.moveDown().fontSize(24).fillColor('#14233B').text(title);
    doc.moveDown().fontSize(13);
    for (const line of lines) doc.text(line).moveDown();
    return doc.end();
  }
  return res.sendFile(req.params.name, { root });
});

module.exports = router;
