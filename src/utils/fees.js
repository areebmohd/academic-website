const PDFDocument = require('pdfkit');

function computeFeeTotals(totalAmount, discountAmount = 0, paidAmount = 0) {
  const cents = (value) => Math.max(0, Math.round((Number(value) || 0) * 100));
  const total = cents(totalAmount);
  const discount = Math.min(total, cents(discountAmount));
  const net = total - discount;
  const paid = Math.min(net, cents(paidAmount));
  const status = paid === net ? 'paid' : paid > 0 ? 'partial' : 'pending';
  return {
    total: total / 100, discount: discount / 100, net: net / 100,
    paid: paid / 100, pending: (net - paid) / 100, status,
  };
}

function streamFeeReceiptPdf(res, { config, receipt, payment, assignment, student }) {
  const doc = new PDFDocument({ margin: 45, size: 'A4' });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${receipt.receipt_number}.pdf"`);
  doc.pipe(res);

  const startX = 45;
  const totalW = 505;
  const paidDate = new Date(payment.paid_at).toISOString().slice(0, 10);
  const remaining = Math.max(0, Number(assignment.net_amount || 0) - Number(assignment.paid_amount || 0));
  const methodText = `${String(payment.method || '').toUpperCase()}${payment.reference_no ? ` (Ref: ${payment.reference_no})` : ''}`;

  // Header
  doc.fontSize(20).font('Helvetica-Bold').fillColor('#111111').text(config.instituteName || 'Institute', startX, 45, { width: totalW, align: 'center' });
  if (config.address) {
    doc.fontSize(9.5).font('Helvetica').fillColor('#6b7280').text(config.address, startX, doc.y + 3, { width: totalW, align: 'center' });
  }
  doc.fontSize(10.5).font('Helvetica-Bold').fillColor('#2557f6').text('OFFICIAL FEE RECEIPT', startX, doc.y + 6, { width: totalW, align: 'center' });
  doc.moveTo(startX, doc.y + 10).lineTo(startX + totalW, doc.y + 10).lineWidth(1).stroke('#e5e7eb');

  // Receipt & Student Meta Card
  const metaY = doc.y + 20;
  doc.roundedRect(startX, metaY, totalW, 56, 8).fill('#f7f7f9');
  doc.fontSize(9.5).font('Helvetica-Bold').fillColor('#111111');
  doc.text(`Receipt No: ${receipt.receipt_number}`, startX + 14, metaY + 12, { width: 235 });
  doc.text(`Date: ${paidDate}`, startX + 265, metaY + 12, { width: 226, align: 'right' });
  doc.font('Helvetica').fillColor('#374151');
  doc.text(`Student: ${student.user?.name || ''}`, startX + 14, metaY + 32, { width: 250 });
  doc.text(`${config.labels?.rollLabel || 'Roll No'}: ${student.roll_number || '—'}`, startX + 265, metaY + 32, { width: 226, align: 'right' });

  // Fee Breakdown Table
  let y = metaY + 74;
  const hdrH = 26;
  doc.rect(startX, y, totalW, hdrH).fill('#eef2ff');
  doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#2557f6');
  doc.text('Fee Description', startX + 12, y + 8, { width: 320 });
  doc.text('Amount', startX + 340, y + 8, { width: 153, align: 'right' });
  y += hdrH;

  const rows = [
    { label: assignment.title || 'Fee Item', value: `INR ${assignment.total_amount}`, bold: true },
    { label: 'Discount', value: `- INR ${assignment.discount_amount || 0}` },
    { label: 'Net Payable', value: `INR ${assignment.net_amount}`, bold: true },
    { label: `Payment Method (${methodText})`, value: `INR ${payment.amount}`, highlight: true, subLabel: 'Amount Paid (This Receipt)' },
    { label: 'Remaining Balance', value: `INR ${remaining}`, bold: true, muted: remaining === 0 }
  ];

  rows.forEach((row, idx) => {
    const rowH = row.subLabel ? 36 : 26;
    if (row.highlight) {
      doc.rect(startX, y, totalW, rowH).fill('#eef2ff');
    } else if (idx % 2 === 1) {
      doc.rect(startX, y, totalW, rowH).fill('#f7f7f9');
    }
    if (row.subLabel) {
      doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#2557f6').text(row.subLabel, startX + 12, y + 7, { width: 320 });
      doc.font('Helvetica').fontSize(8.5).fillColor('#6b7280').text(row.label, startX + 12, y + 20, { width: 320 });
      doc.font('Helvetica-Bold').fontSize(10).fillColor('#2557f6').text(row.value, startX + 340, y + 12, { width: 153, align: 'right' });
    } else {
      doc.font(row.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9.5).fillColor('#111111').text(row.label, startX + 12, y + 8, { width: 320 });
      doc.font(row.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9.5).fillColor(row.muted ? '#16a34a' : '#111111').text(row.value, startX + 340, y + 8, { width: 153, align: 'right' });
    }
    y += rowH;
    doc.moveTo(startX, y).lineTo(startX + totalW, y).lineWidth(0.7).stroke('#e5e7eb');
  });

  // Footer
  doc.fontSize(9.5).font('Helvetica').fillColor('#6b7280').text('Thank you for your payment. This is a computer-generated receipt.', startX, y + 28, { width: totalW, align: 'center' });
  doc.end();
}

module.exports = { computeFeeTotals, streamFeeReceiptPdf };
