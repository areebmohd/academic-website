const INSTITUTE_PRESETS = {
  school: {
    instituteType: 'school',
    labels: {
      group: 'Class',
      groupPlural: 'Classes',
      section: 'Section',
      subject: 'Subject',
      subjectPlural: 'Subjects',
      session: 'Academic Session',
      rollLabel: 'Roll Number',
      guardianLabel: 'Parent / Guardian',
    },
    grading: 'percentage',
    workingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
    parentContact: true,
    lowAttendanceThreshold: 75,
    modules: {
      attendance: true,
      fees: true,
      results: true,
      certificates: false,
      notices: true,
      assignments: true,
      quizzes: false,
      documents: true,
    },
  },
  tuition: {
    instituteType: 'tuition',
    labels: {
      group: 'Batch',
      groupPlural: 'Batches',
      section: 'Timing',
      subject: 'Subject',
      subjectPlural: 'Subjects',
      session: 'Batch Session',
      rollLabel: 'Student ID',
      guardianLabel: 'Parent / Guardian',
    },
    grading: 'percentage',
    workingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
    parentContact: true,
    lowAttendanceThreshold: 75,
    modules: {
      attendance: true,
      fees: true,
      results: true,
      certificates: true,
      notices: true,
      assignments: true,
      quizzes: true,
      documents: true,
    },
  },
  college: {
    instituteType: 'college',
    labels: {
      group: 'Semester',
      groupPlural: 'Semesters',
      section: 'Division',
      subject: 'Course',
      subjectPlural: 'Courses',
      session: 'Academic Year',
      rollLabel: 'Enrollment No',
      guardianLabel: 'Guardian',
    },
    grading: 'cgpa',
    workingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
    parentContact: false,
    lowAttendanceThreshold: 75,
    modules: {
      attendance: true,
      fees: true,
      results: true,
      certificates: true,
      notices: true,
      assignments: true,
      quizzes: true,
      documents: true,
    },
  },
};

const ALL_MODULES = [
  'attendance',
  'fees',
  'results',
  'certificates',
  'notices',
  'assignments',
  'quizzes',
  'documents',
];

function getPreset(type) {
  return INSTITUTE_PRESETS[type] || INSTITUTE_PRESETS.school;
}

module.exports = { INSTITUTE_PRESETS, ALL_MODULES, getPreset };
