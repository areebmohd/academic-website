const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');
const { Attendance, Mark, Exam } = require('../db/models');

const DEFAULT_POSITIONS = {
  title: { enabled: true, x: 421, y: 125, fontSize: 28, color: '#0f172a' },
  studentName: { enabled: true, x: 421, y: 225, fontSize: 34, color: '#1e3a8a' },
  body: { enabled: true, x: 421, y: 300, fontSize: 15, color: '#334155' },
  issueDate: { enabled: true, x: 421, y: 495, fontSize: 13, color: '#0f172a' },
  certId: { enabled: true, x: 165, y: 495, fontSize: 11, color: '#475569' },
  signature: { enabled: true, x: 615, y: 420, width: 145, height: 55 },
  qr: { enabled: true, x: 705, y: 55, size: 84 },
  customTexts: [],
};

function parsePositions(raw) {
  if (!raw) return DEFAULT_POSITIONS;
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return {
      title: { ...DEFAULT_POSITIONS.title, ...(parsed.title || {}) },
      studentName: { ...DEFAULT_POSITIONS.studentName, ...(parsed.studentName || {}) },
      body: { ...DEFAULT_POSITIONS.body, ...(parsed.body || {}) },
      issueDate: { ...DEFAULT_POSITIONS.issueDate, ...(parsed.issueDate || {}) },
      certId: { ...DEFAULT_POSITIONS.certId, ...(parsed.certId || {}) },
      signature: { ...DEFAULT_POSITIONS.signature, ...(parsed.signature || {}) },
      qr: { ...DEFAULT_POSITIONS.qr, ...(parsed.qr || {}) },
      customTexts: Array.isArray(parsed.customTexts) ? parsed.customTexts : [],
    };
  } catch {
    return DEFAULT_POSITIONS;
  }
}

async function checkCertificateEligibility(studentId, template) {
  const minAtt = Number(template.min_attendance_pct || 0);
  const minMarks = Number(template.min_marks_pct || 0);
  const reasons = [];

  const attRecords = await Attendance.findAll({ where: { student_id: studentId } });
  const totalAtt = attRecords.length;
  const attended = attRecords.filter((a) => a.status === 'present' || a.status === 'late').length;
  const attendancePct = totalAtt > 0 ? Math.round((attended / totalAtt) * 100) : 0;

  if (minAtt > 0 && attendancePct < minAtt) {
    reasons.push(`Attendance ${attendancePct}% is below required ${minAtt}%`);
  }

  const markRecords = await Mark.findAll({
    where: { student_id: studentId, appeared: true },
    include: [{ model: Exam, as: 'exam', attributes: ['max_marks'] }],
  });
  let obt = 0;
  let max = 0;
  for (const m of markRecords) {
    if (m.marks_obtained !== null && m.exam) {
      obt += Number(m.marks_obtained);
      max += Number(m.exam.max_marks);
    }
  }
  const marksPct = max > 0 ? Math.round((obt / max) * 100) : 0;
  if (minMarks > 0 && marksPct < minMarks) {
    reasons.push(`Marks ${marksPct}% is below required ${minMarks}%`);
  }

  return {
    eligible: reasons.length === 0,
    attendancePct,
    marksPct,
    reasons,
  };
}

function resolveLocalUpload(webPath) {
  if (!webPath) return null;
  const clean = String(webPath).replace(/^\/?uploads\//, '');
  const root = require('./upload').getUploadDir();
  const full = path.resolve(root, clean);
  if (!full.startsWith(root + path.sep)) return null;
  return fs.existsSync(full) ? full : null;
}

async function drawCertificatePage(doc, { config, template, cert, baseUrl }) {
  const pageW = 841.89;
  const pageH = 595.28;
  const pos = parsePositions(template.positions_json);

  const drawCentered = (text, cx, cy, maxW, fontSize = 14, opts = {}) => {
    const cNum = Number(cx);
    const maxSymW = Math.max(80, 2 * Math.min(cNum - 20, pageW - 20 - cNum));
    const w = Math.min(maxW, maxSymW);
    const leftX = Math.max(20, Math.min(pageW - 20 - w, cNum - w / 2));
    const topY = Math.max(10, Number(cy) - Number(fontSize) * 0.45);
    doc.text(text, leftX, topY, { width: w, align: 'center', ...opts });
  };

  let bgDrawn = false;
  const customBgFile = resolveLocalUpload(template.background_image_path);
  const defaultBgFile = path.resolve(process.cwd(), 'public/images/default-certificate-bg.jpg');
  const bgFile = customBgFile || (fs.existsSync(defaultBgFile) ? defaultBgFile : null);
  if (bgFile) {
    try {
      doc.image(bgFile, 0, 0, { width: pageW, height: pageH });
      bgDrawn = true;
    } catch {
      bgDrawn = false;
    }
  }

  if (!bgDrawn) {
    doc.rect(24, 24, pageW - 48, pageH - 48).lineWidth(3).stroke('#1e3a8a');
    doc.rect(34, 34, pageW - 68, pageH - 68).lineWidth(1).stroke('#3b82f6');
    doc.fontSize(26).font('Times-Bold').fillColor('#0f172a').text(config.instituteName, 60, 62, { width: 580 });
    doc.fontSize(12).font('Times-Roman').fillColor('#475569').text('CERTIFICATE OF ACHIEVEMENT', 60, 96);
  }

  // Course / Certification Title
  if (pos.title.enabled !== false) {
    const tFs = pos.title.fontSize || 28;
    doc.fontSize(tFs).font('Times-Bold').fillColor(pos.title.color || '#0f172a');
    drawCentered(cert.course_title, pos.title.x, pos.title.y, 600, tFs);
  }

  // Student Name
  if (pos.studentName.enabled !== false) {
    const nFs = pos.studentName.fontSize || 36;
    doc.fontSize(nFs).font('Times-BoldItalic').fillColor(pos.studentName.color || '#1e3a8a');
    drawCentered(cert.student_name, pos.studentName.x, pos.studentName.y, 600, nFs);
  }

  // Body text with placeholder substitution (no colons)
  if (pos.body.enabled !== false) {
    const rawBody =
      template.body_text !== null && template.body_text !== undefined
        ? template.body_text
        : 'This is to certify that {{student_name}} has successfully completed {{course_title}}.';
    const body = rawBody
      .replace(/\{\{student_name\}\}/g, cert.student_name)
      .replace(/\{\{course_title\}\}/g, cert.course_title)
      .replace(/\{\{issue_date\}\}/g, cert.issue_date)
      .replace(/\{\{cert_id\}\}/g, cert.cert_id)
      .replace(/:/g, '');

    if (body.trim()) {
      const bFs = pos.body.fontSize || 15;
      doc.fontSize(bFs).font('Times-Roman').fillColor(pos.body.color || '#334155');
      drawCentered(body, pos.body.x, pos.body.y, 580, bFs, { lineGap: 5 });
    }
  }

  // Issue Date (separate)
  if (pos.issueDate.enabled !== false) {
    const dFs = pos.issueDate.fontSize || 13;
    doc.fontSize(dFs).font('Times-Roman').fillColor(pos.issueDate.color || '#0f172a');
    drawCentered(`${cert.issue_date}`, pos.issueDate.x, pos.issueDate.y, 320, dFs);
  }

  // Certificate ID (separate)
  if (pos.certId.enabled !== false) {
    const cFs = pos.certId.fontSize || 11;
    doc.fontSize(cFs).font('Times-Roman').fillColor(pos.certId.color || '#475569');
    drawCentered(`${cert.cert_id}`, pos.certId.x, pos.certId.y, 320, cFs);
  }

  // Simple Text custom fields
  if (Array.isArray(pos.customTexts)) {
    for (const ct of pos.customTexts) {
      const txt = ct && ct.text ? String(ct.text).trim() : '';
      if (!txt) continue;
      const ctFs = Number(ct.fontSize) || 14;
      doc.fontSize(ctFs).font('Times-Roman').fillColor(ct.color || '#0f172a');
      drawCentered(txt, Number(ct.x ?? 421), Number(ct.y ?? 75), 580, ctFs);
    }
  }

  // Signature image
  if (pos.signature.enabled !== false) {
    const sigX = Math.max(40, Math.min(pageW - 40 - pos.signature.width, Number(pos.signature.x)));
    const sigY = Number(pos.signature.y);
    const sigFile = resolveLocalUpload(template.signature_path || config.signaturePath);
    if (sigFile) {
      try {
        doc.image(sigFile, sigX, sigY, {
          fit: [pos.signature.width, pos.signature.height],
          align: 'center',
          valign: 'bottom',
        });
      } catch {
        // Ignore unreadable signature image formats
      }
    }
    doc
      .moveTo(sigX, sigY + pos.signature.height + 2)
      .lineTo(sigX + pos.signature.width, sigY + pos.signature.height + 2)
      .lineWidth(1)
      .stroke('#475569');
    doc.fontSize(11).font('Times-Roman').fillColor('#334155')
      .text('Authorized Signature', sigX, sigY + pos.signature.height + 6, {
        width: pos.signature.width,
        align: 'center',
      });
  }

  // QR Verification Code
  if (pos.qr.enabled !== false) {
    const verifyUrl = `${baseUrl}/verify/${encodeURIComponent(cert.cert_id)}`;
    const qrBuffer = await QRCode.toBuffer(verifyUrl, { width: 220, margin: 1 });
    doc.image(qrBuffer, pos.qr.x, pos.qr.y, { width: pos.qr.size, height: pos.qr.size });
    doc.fontSize(8).font('Helvetica').fillColor('#64748b').text('Scan to verify', pos.qr.x, pos.qr.y + pos.qr.size + 3, {
      width: pos.qr.size,
      align: 'center',
    });
  }
}

async function streamCertificatesPdf(res, { config, template, certs, baseUrl, filename = 'certificates.pdf' }) {
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 0, autoFirstPage: false });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
  doc.pipe(res);

  for (const cert of certs) {
    doc.addPage();
    await drawCertificatePage(doc, { config, template, cert, baseUrl });
  }

  doc.end();
}

module.exports = {
  DEFAULT_POSITIONS,
  parsePositions,
  checkCertificateEligibility,
  streamCertificatesPdf,
};
