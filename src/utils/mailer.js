const nodemailer = require('nodemailer');
const logger = require('./logger');

let transporter = null;

function getTransporter() {
  if (transporter) return transporter;
  if (process.env.SMTP_HOST) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === 'true',
      auth: process.env.SMTP_USER
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
        : undefined,
    });
  }
  return transporter;
}

async function sendMail({ to, subject, text, html }) {
  const smtp = getTransporter();
  if (!smtp) {
    if (process.env.NODE_ENV === 'production') {
      logger.warn('SMTP is not configured. Email delivery skipped');
      return { mocked: true };
    }
    logger.info({ to, subject, text }, 'Email preview (SMTP_HOST not configured)');
    return { mocked: true };
  }

  return smtp.sendMail({
    from: process.env.SMTP_FROM || 'noreply@institute.edu',
    to,
    subject,
    text,
    html,
  });
}

module.exports = { sendMail };
