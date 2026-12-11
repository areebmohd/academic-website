const PDFDocument = require('pdfkit');

function calculateLetterGrade(percentage) {
  if (percentage >= 90) return 'A+';
  if (percentage >= 80) return 'A';
  if (percentage >= 70) return 'B';
  if (percentage >= 60) return 'C';
  if (percentage >= 45) return 'D';
  return 'F';
}

function calculateCgpa(percentage) {
  return Math.min(10, Math.round((percentage / 10) * 100) / 100);
}

function computeGradeMetrics(obtained, maxMarks, gradingType = 'percentage') {
  const pct = maxMarks > 0 ? Math.round((obtained / maxMarks) * 1000) / 10 : 0;
  const letter = calculateLetterGrade(pct);
  const cgpa = calculateCgpa(pct);

  let display = `${pct}%`;
  if (gradingType === 'letter') display = letter;
  else if (gradingType === 'cgpa') display = `${cgpa} CGPA`;

  return { percentage: pct, letter, cgpa, display };
}

/**
 * Standard competition ranking (1, 1, 3) for ties.
 */
function computeRankList(entries) {
  const sorted = [...entries].sort((a, b) => b.totalObtained - a.totalObtained);
  let lastScore = null;
  let lastRank = 0;

  return sorted.map((entry, idx) => {
    const rank = lastScore !== null && entry.totalObtained === lastScore ? lastRank : idx + 1;
    lastScore = entry.totalObtained;
    lastRank = rank;
    return { ...entry, rank };
  });
}

function streamResultCardPdf(res, { config, student, summary, items }) {
  const doc = new PDFDocument({ margin: 45, size: 'A4' });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="result-card-${student.roll_number}.pdf"`);
  doc.pipe(res);

  doc.fontSize(20).font('Helvetica-Bold').fillColor('#111111').text(config.instituteName, 45, 45, { width: 505, align: 'center' });
  doc
    .fontSize(10.5)
    .font('Helvetica')
    .fillColor('#6b7280')
    .text(`${config.labels.session} ${config.academicSession}  |  Result Card`, 45, doc.y + 4, { width: 505, align: 'center' });
  doc.moveDown(1);

  doc.fontSize(11).font('Helvetica-Bold').fillColor('#111111').text(`Student   ${student.user?.name || ''}`, 45);
  doc.fontSize(10.5).font('Helvetica').fillColor('#374151').text(`${config.labels.rollLabel}   ${student.roll_number}`, 45);
  if (student.groupName) doc.text(`${config.labels.group}   ${student.groupName}`, 45);
  doc.moveDown(1);

  const startX = 45;
  const colW = [225, 85, 100, 95];
  const totalW = colW.reduce((a, b) => a + b, 0);
  const padX = 6;
  const padY = 6;

  let y = doc.y;
  const drawHeader = () => {
    const hdrH = 24;
    doc.rect(startX, y, totalW, hdrH).fill('#eef2ff');
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#2557f6');
    doc.text('Exam / Subject', startX + padX, y + 7, { width: colW[0] - padX * 2, align: 'left' });
    doc.text('Date', startX + colW[0] + padX, y + 7, { width: colW[1] - padX * 2, align: 'left' });
    doc.text('Marks', startX + colW[0] + colW[1] + padX, y + 7, { width: colW[2] - padX * 2, align: 'left' });
    doc.text('Result', startX + colW[0] + colW[1] + colW[2] + padX, y + 7, { width: colW[3] - padX * 2, align: 'left' });
    y += hdrH;
    doc.moveTo(startX, y).lineTo(startX + totalW, y).lineWidth(0.8).stroke('#e5e7eb');
  };

  drawHeader();

  items.forEach((row, idx) => {
    const titleText = `${row.title} (${row.subjectName})`;
    const scoreText = row.appeared && row.marks_obtained !== null ? `${row.marks_obtained} / ${row.max_marks}` : 'Absent';
    const gradeText = row.appeared && row.marks_obtained !== null ? row.gradeDisplay : 'N/A';

    doc.font('Helvetica').fontSize(9.5);
    const titleH = doc.heightOfString(titleText, { width: colW[0] - padX * 2 });
    const rowH = Math.max(22, titleH + padY * 2);

    if (y + rowH > 760) {
      doc.addPage();
      y = 45;
      drawHeader();
    }

    if (idx % 2 === 1) {
      doc.rect(startX, y, totalW, rowH).fill('#f7f7f9');
    }

    doc.font('Helvetica').fontSize(9.5).fillColor('#111111');
    doc.text(titleText, startX + padX, y + padY, { width: colW[0] - padX * 2, align: 'left' });
    doc.text(row.exam_date, startX + colW[0] + padX, y + padY, { width: colW[1] - padX * 2, align: 'left' });
    doc.text(scoreText, startX + colW[0] + colW[1] + padX, y + padY, { width: colW[2] - padX * 2, align: 'left' });
    doc.text(gradeText, startX + colW[0] + colW[1] + colW[2] + padX, y + padY, { width: colW[3] - padX * 2, align: 'left' });

    y += rowH;
    doc.moveTo(startX, y).lineTo(startX + totalW, y).lineWidth(0.5).stroke('#e5e7eb');
  });

  y += 14;
  doc.rect(startX, y, totalW, 30).fill('#eef2ff');
  doc
    .font('Helvetica-Bold')
    .fontSize(11.5)
    .fillColor('#2557f6')
    .text(`Total   ${summary.totalObtained} / ${summary.totalMax}     |     Overall   ${summary.display}`, startX + 10, y + 9, {
      width: totalW - 20,
      align: 'right',
    });
  doc.end();
}

module.exports = {
  calculateLetterGrade,
  calculateCgpa,
  computeGradeMetrics,
  computeRankList,
  streamResultCardPdf,
};
