/**
 * Central RBAC Permission Map (role -> allowed actions).
 * Every protected route checks against this map via requirePermission(action).
 */
const PERMISSIONS = {
  admin: new Set([
    'settings:read',
    'settings:write',
    'users:manage',
    'users:read',
    'groups:manage',
    'groups:read',
    'subjects:manage',
    'subjects:read',
    'syllabus:manage',
    'syllabus:read',
    'timetable:manage',
    'timetable:read',
    'calendar:read',
    'calendar:manage',
    'ptm:manage',
    'ptm:read',
    'attendance:mark',
    'attendance:read_all',
    'teacher_attendance:manage',
    'leaves:review',
    'leaves:read_all',
    'notices:manage',
    'notices:read',
    'assignments:manage',
    'quizzes:manage',
    'results:manage',
    'results:read_all',
    'fees:manage',
    'fees:read_all',
    'salary:manage',
    'certificates:template_manage',
    'certificates:approve',
    'certificates:issue',
    'documents:manage',
    'documents:read',
    'reports:read',
    'activity:read',
    'backup:export',
  ]),

  teacher: new Set([
    'settings:read',
    'groups:read',
    'subjects:read',
    'syllabus:manage',
    'syllabus:read',
    'timetable:read',
    'calendar:read',
    'calendar:manage',
    'ptm:manage',
    'ptm:read',
    'users:read_assigned',
    'attendance:mark',
    'attendance:read_assigned',
    'teacher_attendance:read_own',
    'salary:read_own',
    'leaves:review',
    'leaves:read_assigned',
    'notices:create',
    'notices:read',
    'assignments:manage',
    'quizzes:manage',
    'results:manage_assigned',
    'certificates:request',
    'documents:manage',
    'documents:read',
    'reports:read_assigned',
  ]),

  student: new Set([
    'settings:read',
    'timetable:read',
    'syllabus:read',
    'calendar:read',
    'ptm:book',
    'ptm:read',
    'attendance:read_own',
    'leaves:apply',
    'leaves:read_own',
    'notices:read',
    'assignments:submit',
    'quizzes:attempt',
    'results:read_own',
    'fees:read_own',
    'certificates:read_own',
    'documents:read',
  ]),
};

function hasPermission(userRoles, action) {
  if (!Array.isArray(userRoles) || userRoles.length === 0) return false;
  return userRoles.some((role) => PERMISSIONS[role] && PERMISSIONS[role].has(action));
}

function getPermissionsForRoles(userRoles) {
  const combined = new Set();
  if (!Array.isArray(userRoles)) return [];
  for (const role of userRoles) {
    const perms = PERMISSIONS[role];
    if (perms) {
      for (const p of perms) combined.add(p);
    }
  }
  return Array.from(combined);
}

module.exports = {
  PERMISSIONS,
  hasPermission,
  getPermissionsForRoles,
};
