function calculateGrade(percentage) {
  if (percentage >= 90) return 'A+';
  if (percentage >= 80) return 'A';
  if (percentage >= 70) return 'B';
  if (percentage >= 60) return 'C';
  if (percentage >= 45) return 'D';
  return 'F';
}

/**
 * Build a complete report card for a given student ID using the active database.
 */
function buildStudentReportCard(db, studentId) {
  const student = db.prepare(`
    SELECT id, name, email, department_or_class, roll_or_emp_id, guardian_name
    FROM users
    WHERE id = ? AND role = 'student'
  `).get(studentId);

  if (!student) return null;

  const rows = db.prepare(`
    SELECT
      e.id AS exam_id,
      e.title,
      e.subject,
      e.exam_date,
      e.max_marks,
      COALESCE(er.appeared, 0) AS appeared,
      er.marks_obtained,
      er.remarks
    FROM exams e
    LEFT JOIN exam_records er ON er.exam_id = e.id AND er.student_id = ?
    ORDER BY e.exam_date ASC, e.id ASC
  `).all(studentId);

  const gradedExams = rows.filter((r) => r.appeared === 1 && r.marks_obtained !== null && r.marks_obtained !== undefined);
  const totalObtained = gradedExams.reduce((sum, r) => sum + Number(r.marks_obtained), 0);
  const totalMax = gradedExams.reduce((sum, r) => sum + Number(r.max_marks), 0);
  const overallPercentage = totalMax > 0 ? Math.round((totalObtained / totalMax) * 1000) / 10 : 0;

  const subjects = rows.map((r) => {
    const hasScore = r.appeared === 1 && r.marks_obtained !== null && r.marks_obtained !== undefined;
    const pct = hasScore && r.max_marks > 0 ? Math.round((r.marks_obtained / r.max_marks) * 1000) / 10 : null;
    return {
      ...r,
      percentage: pct,
      grade: pct !== null ? calculateGrade(pct) : '—',
    };
  });

  return {
    student,
    summary: {
      examsGraded: gradedExams.length,
      totalObtained,
      totalMax,
      overallPercentage,
      overallGrade: gradedExams.length > 0 ? calculateGrade(overallPercentage) : '—',
    },
    subjects,
  };
}

module.exports = { buildStudentReportCard, calculateGrade };
