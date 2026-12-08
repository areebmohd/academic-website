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

  doc.fontSize(20).font('Helvetica-Bold').text(config.instituteName, { align: 'center' });
  doc.fontSize(11).font('Helvetica').text(`${config.labels.session}: ${config.academicSession}  |  Result Card`, { align: 'center' });
  doc.moveDown(1);

  doc.fontSize(11).font('Helvetica-Bold').text(`Student: ${student.user?.name || ''}`);
  doc.font('Helvetica').text(`${config.labels.rollLabel}: ${student.roll_number}`);
  if (student.groupName) doc.text(`${config.labels.group}: ${student.groupName}`);
  doc.moveDown(1);

  // Table header
  doc.font('Helvetica-Bold').fontSize(10);
  doc.text('Exam / Subject', 45, doc.y, { continued: true, width: 220 });
  doc.text('Date', 265, doc.y, { continued: true, width: 80 });
  doc.text('Marks', 345, doc.y, { continued: true, width: 90 });
  doc.text('Result', 435, doc.y, { width: 100 });
  doc.moveDown(0.4);
  doc.moveTo(45, doc.y).lineTo(545, doc.y).stroke();
  doc.moveDown(0.4);

  doc.font('Helvetica').fontSize(10);
  for (const row of items) {
    const y = doc.y;
    const scoreText = row.appeared && row.marks_obtained !== null ? `${row.marks_obtained} / ${row.max_marks}` : 'Absent';
    const gradeText = row.appeared && row.marks_obtained !== null ? row.gradeDisplay : '—';
    doc.text(`${row.title} (${row.subjectName})`, 45, y, { width: 215 });
    doc.text(row.exam_date, 265, y, { width: 75 });
    doc.text(scoreText, 345, y, { width: 85 });
    doc.text(gradeText, 435, y, { width: 100 });
    doc.moveDown(0.6);
  }

  doc.moveDown(1);
  doc.moveTo(45, doc.y).lineTo(545, doc.y).stroke();
  doc.moveDown(0.6);
  doc.font('Helvetica-Bold').fontSize(12).text(`Total: ${summary.totalObtained} / ${summary.totalMax}   |   Overall: ${summary.display}`);
  doc.end();
}

module.exports = {
  calculateLetterGrade,
  calculateCgpa,
  computeGradeMetrics,
  computeRankList,
  streamResultCardPdf,
};
