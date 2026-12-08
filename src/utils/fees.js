const PDFDocument = require('pdfkit');

function computeFeeTotals(totalAmount, discountAmount = 0, paidAmount = 0) {
  const total = Math.max(0, Number(totalAmount) || 0);
  const discount = Math.min(total, Math.max(0, Number(discountAmount) || 0));
  const net = Math.max(0, total - discount);
  const paid = Math.min(net, Math.max(0, Number(paidAmount) || 0));
  const pending = Math.max(0, net - paid);

  let status = 'pending';
  if (paid >= net && net > 0) status = 'paid';
  else if (paid > 0) status = 'partial';

  return { total, discount, net, paid, pending, status };
}

function streamFeeReceiptPdf(res, { config, receipt, payment, assignment, student }) {
  const doc = new PDFDocument({ margin: 45, size: 'A4' });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${receipt.receipt_number}.pdf"`);
  doc.pipe(res);

  doc.fontSize(20).font('Helvetica-Bold').text(config.instituteName, { align: 'center' });
  if (config.address) doc.fontSize(10).font('Helvetica').text(config.address, { align: 'center' });
  doc.moveDown(0.5);
  doc.fontSize(13).font('Helvetica-Bold').text('OFFICIAL FEE RECEIPT', { align: 'center' });
  doc.moveDown(1);

  doc.fontSize(11).font('Helvetica');
  doc.text(`Receipt No: ${receipt.receipt_number}`);
  doc.text(`Date: ${new Date(payment.paid_at).toISOString().slice(0, 10)}`);
  doc.text(`Student: ${student.user?.name || ''}`);
  doc.text(`${config.labels.rollLabel}: ${student.roll_number}`);
  doc.moveDown(0.8);

  doc.moveTo(45, doc.y).lineTo(545, doc.y).stroke();
  doc.moveDown(0.6);

  doc.font('Helvetica-Bold').text(`Fee Item: ${assignment.title}`);
  doc.font('Helvetica');
  doc.text(`Total Amount: INR ${assignment.total_amount}`);
  doc.text(`Discount: INR ${assignment.discount_amount}`);
  doc.text(`Net Payable: INR ${assignment.net_amount}`);
  doc.text(`Amount Paid (This Receipt): INR ${payment.amount}`);
  doc.text(`Payment Method: ${payment.method.toUpperCase()}${payment.reference_no ? ` (Ref: ${payment.reference_no})` : ''}`);
  doc.text(`Remaining Balance: INR ${Math.max(0, assignment.net_amount - assignment.paid_amount)}`);
  doc.moveDown(1.5);

  doc.fontSize(10).text('Thank you for your payment.', { align: 'center' });
  doc.end();
}

module.exports = { computeFeeTotals, streamFeeReceiptPdf };
