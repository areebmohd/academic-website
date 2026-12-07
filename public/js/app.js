const state = {
  user: null,
  school: null,
  activeTab: 'overview',
  selectedExamId: null,
  selectedReportStudentId: null,
  editingUserId: null,
};

function applySchoolBranding() {
  if (!state.school) return;
  const s = state.school;
  document.title = `${s.school_name} — Dashboard`;
  const logoEl = document.getElementById('schoolBrandLogo');
  const nameEl = document.getElementById('schoolBrandName');
  const sessionEl = document.getElementById('schoolBrandSession');
  if (logoEl) logoEl.textContent = s.short_code || 'SC';
  if (nameEl) nameEl.textContent = s.school_name;
  if (sessionEl) sessionEl.textContent = s.academic_session || 'School Portal';
}

function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatMoney(amount) {
  const num = Number(amount || 0);
  return '₹' + num.toLocaleString('en-IN');
}

function getInitials(name) {
  return String(name || 'U')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');
}

function openModal(title, bodyHtml, { wide = false } = {}) {
  const modal = document.getElementById('appModal');
  const card = document.getElementById('appModalCard');
  const titleEl = document.getElementById('appModalTitle');
  const bodyEl = document.getElementById('appModalBody');
  if (!modal || !card || !titleEl || !bodyEl) return;

  card.classList.toggle('wide', Boolean(wide));
  titleEl.textContent = title;
  bodyEl.innerHTML = bodyHtml;
  enhanceSelects(bodyEl);
  modal.classList.add('show');
}

function closeModal() {
  const modal = document.getElementById('appModal');
  if (modal) modal.classList.remove('show');
}

function openInfoModal(title, fields) {
  const html = `
    <div class="profile-grid">
      ${fields
        .map(
          (f) => `
          <div class="profile-field">
            <span>${escapeHtml(f.label)}</span>
            <strong>${escapeHtml(f.value || '—')}</strong>
          </div>`
        )
        .join('')}
    </div>
  `;
  openModal(title, html);
}

function openConfirmModal(message, onConfirm) {
  const html = `
    <p style="font-size:14.5px;color:var(--text-secondary);line-height:1.6;">${escapeHtml(message)}</p>
    <div class="modal-actions">
      <button type="button" id="confirmCancelBtn" class="btn btn-secondary">Cancel</button>
      <button type="button" id="confirmDeleteBtn" class="btn btn-danger">Yes, Delete</button>
    </div>
  `;
  openModal('Confirm Delete', html);
  document.getElementById('confirmCancelBtn')?.addEventListener('click', closeModal);
  document.getElementById('confirmDeleteBtn')?.addEventListener('click', async () => {
    closeModal();
    await onConfirm();
  });
}

function showFeedback(message, type = 'success') {
  const banner = document.getElementById('feedbackBanner');
  banner.textContent = message;
  banner.className = `alert show ${type === 'error' ? 'alert-error' : 'alert-success'}`;
  setTimeout(() => {
    banner.classList.remove('show');
  }, 4000);
}

async function apiFetch(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });

  if (res.status === 401) {
    window.location.href = '/';
    throw new Error('Session expired');
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Request failed');
  }
  return data;
}

const ICONS = {
  overview: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
  attendance: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>',
  fees: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>',
  exams: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>',
  users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  timetable: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
  homework: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
  announcements: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>',
  report: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>',
  account: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg>',
};

const ROLE_TABS = {
  student: [
    { id: 'overview', label: 'Overview', icon: 'overview' },
    { id: 'timetable', label: 'Timetable', icon: 'timetable' },
    { id: 'homework', label: 'Homework', icon: 'homework' },
    { id: 'attendance', label: 'My Attendance', icon: 'attendance' },
    { id: 'fees', label: 'School Fees', icon: 'fees' },
    { id: 'exams', label: 'Exams & Marks', icon: 'exams' },
    { id: 'report', label: 'Report Card', icon: 'report' },
    { id: 'announcements', label: 'Announcements', icon: 'announcements' },
  ],
  teacher: [
    { id: 'overview', label: 'Overview', icon: 'overview' },
    { id: 'attendance', label: 'Class Attendance', icon: 'attendance' },
    { id: 'timetable', label: 'Timetable', icon: 'timetable' },
    { id: 'homework', label: 'Homework', icon: 'homework' },
    { id: 'exams', label: 'School Exams', icon: 'exams' },
    { id: 'report', label: 'Report Cards', icon: 'report' },
    { id: 'directory', label: 'Student & Teacher Info', icon: 'users' },
    { id: 'announcements', label: 'Announcements', icon: 'announcements' },
  ],
  admin: [
    { id: 'overview', label: 'School Overview', icon: 'overview' },
    { id: 'users', label: 'Students & Staff', icon: 'users' },
    { id: 'attendance', label: 'Attendance', icon: 'attendance' },
    { id: 'timetable', label: 'Timetable', icon: 'timetable' },
    { id: 'homework', label: 'Homework', icon: 'homework' },
    { id: 'fees', label: 'Fees & Payments', icon: 'fees' },
    { id: 'exams', label: 'Exams', icon: 'exams' },
    { id: 'report', label: 'Report Cards', icon: 'report' },
    { id: 'announcements', label: 'Announcements', icon: 'announcements' },
    { id: 'account', label: 'Admin Account', icon: 'account' },
  ],
};

function renderSidebar() {
  const navList = document.getElementById('navList');
  const tabs = ROLE_TABS[state.user.role] || [];
  navList.innerHTML = tabs
    .map(
      (tab) => `
      <li class="nav-item">
        <button type="button" data-tab="${tab.id}" class="${state.activeTab === tab.id ? 'active' : ''}">
          ${ICONS[tab.icon] || ''}
          <span>${escapeHtml(tab.label)}</span>
        </button>
      </li>`
    )
    .join('');

  navList.querySelectorAll('button').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeTab = btn.dataset.tab;
      state.selectedExamId = null;
      state.editingUserId = null;
      document.getElementById('sidebar')?.classList.remove('open');
      document.getElementById('sidebarBackdrop')?.classList.remove('show');
      renderSidebar();
      loadActiveTab();
    });
  });
}

function setHeader(title, subtitle) {
  document.getElementById('pageTitle').textContent = title;
  document.getElementById('pageSubtitle').textContent = subtitle;
}

function profileCardHtml(user) {
  const idLabel = user.role === 'student' ? 'Roll Number' : 'Staff ID';
  const classLabel = user.role === 'student' ? 'Class & Section' : 'Department';
  return `
    <div class="card">
      <div class="card-header">
        <h3>School Profile</h3>
        <span class="role-badge">${escapeHtml(user.role)}</span>
      </div>
      <div class="profile-grid">
        <div class="profile-field"><span>Full Name</span><strong>${escapeHtml(user.name)}</strong></div>
        <div class="profile-field"><span>Email Address</span><strong>${escapeHtml(user.email)}</strong></div>
        <div class="profile-field"><span>${idLabel}</span><strong>${escapeHtml(user.roll_or_emp_id || '—')}</strong></div>
        <div class="profile-field"><span>${classLabel}</span><strong>${escapeHtml(user.department_or_class || '—')}</strong></div>
      </div>
    </div>
  `;
}

function announcementsHtml(items, allowDelete = false) {
  if (!items || items.length === 0) {
    return '<div class="empty-state">No announcements posted yet.</div>';
  }
  return `
    <div class="announcement-list">
      ${items
        .map(
          (a) => `
          <div class="announcement-card">
            <div class="announcement-meta">
              <h4>${escapeHtml(a.title)}</h4>
              <div style="display:flex;gap:8px;align-items:center;">
                <span class="badge badge-info">${escapeHtml(a.audience)}</span>
                ${
                  allowDelete
                    ? `<button type="button" class="btn btn-danger btn-sm delete-ann-btn" data-id="${a.id}">Delete</button>`
                    : ''
                }
              </div>
            </div>
            <p>${escapeHtml(a.message)}</p>
            <div class="announcement-footer">
              Posted by ${escapeHtml(a.author_name || 'School Office')} &bull; ${escapeHtml(String(a.created_at || '').slice(0, 10))}
            </div>
          </div>`
        )
        .join('')}
    </div>
  `;
}

function reportCardHtml(report) {
  if (!report) return '<div class="empty-state">Select a student to view their report card.</div>';
  const rows = report.subjects
    .map((s) => {
      const marks = s.appeared && s.marks_obtained !== null && s.marks_obtained !== undefined
        ? `${s.marks_obtained} / ${s.max_marks}`
        : 'Absent / Pending';
      const pct = s.percentage !== null ? `${s.percentage}%` : '—';
      const gradeClass = s.grade === 'A+' || s.grade === 'A'
        ? 'badge-success'
        : s.grade === 'F'
        ? 'badge-danger'
        : 'badge-info';
      return `
        <tr>
          <td>${escapeHtml(s.exam_date)}</td>
          <td>${escapeHtml(s.title)}</td>
          <td>${escapeHtml(s.subject)}</td>
          <td>${escapeHtml(marks)}</td>
          <td>${escapeHtml(pct)}</td>
          <td><span class="badge ${gradeClass}">${escapeHtml(s.grade)}</span></td>
          <td>${escapeHtml(s.remarks || '—')}</td>
        </tr>`;
    })
    .join('');

  return `
    <div class="card">
      <div class="report-header">
        <div>
          <h3>${escapeHtml(state.school?.school_name || 'School')} — Report Card</h3>
          <p style="font-size:13.5px;color:var(--muted);margin-top:4px;">
            <strong>${escapeHtml(report.student.name)}</strong> &bull;
            ${escapeHtml(report.student.roll_or_emp_id || '—')} &bull;
            ${escapeHtml(report.student.department_or_class || '—')}
            ${report.student.guardian_name ? ` &bull; Guardian: ${escapeHtml(report.student.guardian_name)}` : ''}
          </p>
        </div>
        <div style="display:flex;align-items:center;gap:12px;">
          <div class="report-grade-pill">
            ${report.summary.overallPercentage}% (${escapeHtml(report.summary.overallGrade)})
          </div>
          <button type="button" class="btn btn-secondary btn-sm no-print" onclick="window.print()">
            Print Report Card
          </button>
        </div>
      </div>

      <div class="stats-grid" style="margin-bottom:18px;">
        <div class="stat-card">
          <div class="stat-label">Exams Graded</div>
          <div class="stat-value">${report.summary.examsGraded}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Total Marks</div>
          <div class="stat-value">${report.summary.totalObtained} / ${report.summary.totalMax}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Overall Percentage</div>
          <div class="stat-value">${report.summary.overallPercentage}%</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Overall Grade</div>
          <div class="stat-value">${escapeHtml(report.summary.overallGrade)}</div>
        </div>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>Date</th><th>Exam</th><th>Subject</th><th>Marks</th><th>Percentage</th><th>Grade</th><th>Remarks</th></tr>
          </thead>
          <tbody>${rows || '<tr><td colspan="7" class="empty-state">No exam records available.</td></tr>'}</tbody>
        </table>
      </div>
    </div>
  `;
}

function attachTableFilter(tableId, searchInputId, filterSelects = []) {
  const table = document.getElementById(tableId);
  const searchEl = document.getElementById(searchInputId);
  if (!table) return;

  function applyFilter() {
    const query = (searchEl ? searchEl.value : '').trim().toLowerCase();
    const activeFilters = filterSelects
      .map((f) => {
        const el = document.getElementById(f.id);
        return { attr: f.attr, value: el ? el.value.trim().toLowerCase() : '' };
      })
      .filter((f) => f.value !== '');

    table.querySelectorAll('tbody tr').forEach((row) => {
      if (row.querySelector('.empty-state')) return;
      const text = row.textContent.toLowerCase();
      const matchesSearch = !query || text.includes(query);
      const matchesDropdowns = activeFilters.every((f) => {
        const cellVal = (row.dataset[f.attr] || '').toLowerCase();
        return cellVal === f.value;
      });
      row.style.display = matchesSearch && matchesDropdowns ? '' : 'none';
    });
  }

  if (searchEl) searchEl.addEventListener('input', applyFilter);
  filterSelects.forEach((f) => {
    const el = document.getElementById(f.id);
    if (el) el.addEventListener('change', applyFilter);
  });
}

function renderBulkAttendanceCard(students, endpoint, onSuccess) {
  const today = new Date().toISOString().slice(0, 10);
  const studentRows = students
    .map(
      (s) => `
      <tr data-student-id="${s.id}" data-status="present">
        <td><strong>${escapeHtml(s.name)}</strong></td>
        <td>${escapeHtml(s.roll_or_emp_id || '—')}</td>
        <td>${escapeHtml(s.department_or_class || '—')}</td>
        <td>
          <div class="att-toggle-group">
            <button type="button" class="att-toggle-btn active-present" data-val="present">Present</button>
            <button type="button" class="att-toggle-btn" data-val="absent">Absent</button>
          </div>
        </td>
      </tr>`
    )
    .join('');

  return {
    html: `
      <div class="card">
        <div class="card-header">
          <h3>Bulk Class Attendance</h3>
          <span class="badge badge-info">Mark All &amp; Flip Exceptions</span>
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label>Subject</label>
            <input id="bulkSubject" class="form-control" placeholder="e.g. Science" required />
          </div>
          <div class="form-group">
            <label>Date</label>
            <input id="bulkDate" type="date" class="form-control" value="${today}" required />
          </div>
        </div>
        <div class="bulk-bar">
          <div class="bulk-bar-actions">
            <button type="button" id="markAllPresentBtn" class="btn btn-secondary btn-sm">Mark All Present</button>
            <button type="button" id="markAllAbsentBtn" class="btn btn-secondary btn-sm">Mark All Absent</button>
          </div>
          <div id="bulkCountLabel" style="font-size:13px;font-weight:600;color:var(--text-secondary);"></div>
          <button type="button" id="saveBulkAttendanceBtn" class="btn btn-primary btn-sm">Save All Attendance</button>
        </div>
        <div class="table-wrap">
          <table id="bulkAttendanceTable">
            <thead><tr><th>Student</th><th>Roll No</th><th>Class</th><th>Status</th></tr></thead>
            <tbody>${studentRows || '<tr><td colspan="4" class="empty-state">No students found.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `,
    bind: () => {
      const table = document.getElementById('bulkAttendanceTable');
      const countLabel = document.getElementById('bulkCountLabel');
      if (!table) return;

      function updateCounts() {
        const rows = Array.from(table.querySelectorAll('tbody tr[data-student-id]'));
        const present = rows.filter((r) => r.dataset.status === 'present').length;
        const absent = rows.length - present;
        countLabel.textContent = `Present: ${present} | Absent: ${absent}`;
      }

      function setRowStatus(row, status) {
        row.dataset.status = status;
        const [pBtn, aBtn] = row.querySelectorAll('.att-toggle-btn');
        pBtn.className = `att-toggle-btn ${status === 'present' ? 'active-present' : ''}`;
        aBtn.className = `att-toggle-btn ${status === 'absent' ? 'active-absent' : ''}`;
      }

      table.querySelectorAll('.att-toggle-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          setRowStatus(btn.closest('tr'), btn.dataset.val);
          updateCounts();
        });
      });

      document.getElementById('markAllPresentBtn').addEventListener('click', () => {
        table.querySelectorAll('tbody tr[data-student-id]').forEach((r) => setRowStatus(r, 'present'));
        updateCounts();
      });

      document.getElementById('markAllAbsentBtn').addEventListener('click', () => {
        table.querySelectorAll('tbody tr[data-student-id]').forEach((r) => setRowStatus(r, 'absent'));
        updateCounts();
      });

      document.getElementById('saveBulkAttendanceBtn').addEventListener('click', async () => {
        const subject = document.getElementById('bulkSubject').value.trim();
        const date = document.getElementById('bulkDate').value.trim();
        if (!subject || !date) {
          showFeedback('Please enter Subject and Date before saving', 'error');
          return;
        }
        const entries = Array.from(table.querySelectorAll('tbody tr[data-student-id]')).map((r) => ({
          student_id: Number(r.dataset.studentId),
          status: r.dataset.status,
        }));
        try {
          const res = await apiFetch(endpoint, {
            method: 'POST',
            body: JSON.stringify({ subject, date, entries }),
          });
          showFeedback(res.message || 'Bulk attendance saved');
          onSuccess();
        } catch (err) {
          showFeedback(err.message, 'error');
        }
      });

      updateCounts();
    },
  };
}

// ==================== STUDENT VIEWS ====================
async function renderStudentTab() {
  const container = document.getElementById('viewContainer');

  if (state.activeTab === 'overview') {
    setHeader('Student Dashboard', 'Your school attendance, term fees, exams & notices');
    const data = await apiFetch('/api/student/dashboard');
    const feePct = data.fees.totalAmount > 0
      ? Math.round((data.fees.paidAmount / data.fees.totalAmount) * 100)
      : 100;

    container.innerHTML = `
      <div class="stats-grid">
        <div class="stat-card">
          <div class="stat-top"><span class="stat-label">Attendance</span><span class="stat-icon indigo">${ICONS.attendance}</span></div>
          <div class="stat-value">${data.attendance.percentage}%</div>
          <div class="stat-sub">${data.attendance.presentCount} of ${data.attendance.totalClasses} classes present</div>
          <div class="progress-track"><div class="progress-fill" style="width:${data.attendance.percentage}%"></div></div>
        </div>
        <div class="stat-card">
          <div class="stat-top"><span class="stat-label">School Fees Paid</span><span class="stat-icon emerald">${ICONS.fees}</span></div>
          <div class="stat-value">${formatMoney(data.fees.paidAmount)}</div>
          <div class="stat-sub">Pending: ${formatMoney(data.fees.pendingAmount)}</div>
          <div class="progress-track"><div class="progress-fill" style="width:${feePct}%"></div></div>
        </div>
        <div class="stat-card">
          <div class="stat-top"><span class="stat-label">Upcoming Exams</span><span class="stat-icon sky">${ICONS.exams}</span></div>
          <div class="stat-value">${data.exams.upcomingCount}</div>
          <div class="stat-sub">Scheduled on school calendar</div>
        </div>
        <div class="stat-card">
          <div class="stat-top"><span class="stat-label">Exams Appeared</span><span class="stat-icon amber">${ICONS.overview}</span></div>
          <div class="stat-value">${data.exams.appearedCount}</div>
          <div class="stat-sub">Completed tests &amp; exams</div>
        </div>
      </div>
      ${profileCardHtml(data.profile)}
      <div class="card">
        <div class="card-header"><h3>Admin Account Security (Change Email &amp; Password)</h3></div>
        <form id="adminAccountForm" class="form-grid">
          <div class="form-group">
            <label>Admin Email</label>
            <input name="email" type="email" class="form-control" value="${escapeHtml(state.user.email)}" required />
          </div>
          <div class="form-group">
            <label>Current Password</label>
            <input name="current_password" type="password" class="form-control" placeholder="Enter current password" required />
          </div>
          <div class="form-group">
            <label>New Password (optional)</label>
            <input name="new_password" type="password" class="form-control" placeholder="Min 6 chars if changing" />
          </div>
          <div class="form-group">
            <button type="submit" class="btn btn-primary btn-full">Update Credentials</button>
          </div>
        </form>
      </div>
      <div class="card">
        <div class="card-header"><h3>Latest School Announcements</h3></div>
        ${announcementsHtml(data.announcements)}
      </div>
    `;

    document.getElementById('adminAccountForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await apiFetch('/api/admin/account', {
          method: 'PUT',
          body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())),
        });
        state.user.email = res.email;
        showFeedback(res.message || 'Admin credentials updated');
        loadActiveTab();
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });
    return;
  }

  if (state.activeTab === 'timetable') {
    setHeader('Class Timetable', 'Weekly class schedule and subject teachers');
    const data = await apiFetch('/api/student/timetable');
    const rows = data.slots
      .map(
        (s) => `
        <tr data-day="${escapeHtml(s.day_of_week)}">
          <td><strong>${escapeHtml(s.day_of_week)}</strong></td>
          <td>${escapeHtml(s.period_time)}</td>
          <td>${escapeHtml(s.subject)}</td>
          <td>${escapeHtml(s.teacher_name || '—')}</td>
        </tr>`
      )
      .join('');

    container.innerHTML = `
      <div class="card">
        <div class="card-header"><h3>Weekly Timetable</h3></div>
        <div class="toolbar">
          <input id="ttSearch" class="form-control search-input" placeholder="Search subject or teacher..." />
          <select id="ttDayFilter" class="form-control filter-select">
            <option value="">All Days</option>
            <option value="Monday">Monday</option>
            <option value="Tuesday">Tuesday</option>
            <option value="Wednesday">Wednesday</option>
            <option value="Thursday">Thursday</option>
            <option value="Friday">Friday</option>
            <option value="Saturday">Saturday</option>
          </select>
        </div>
        <div class="table-wrap">
          <table id="studentTimetableTable">
            <thead><tr><th>Day</th><th>Time</th><th>Subject</th><th>Teacher</th></tr></thead>
            <tbody>${rows || '<tr><td colspan="4" class="empty-state">No timetable slots added yet.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;
    attachTableFilter('studentTimetableTable', 'ttSearch', [{ id: 'ttDayFilter', attr: 'day' }]);
    return;
  }

  if (state.activeTab === 'homework') {
    setHeader('Homework & Assignments', 'Pending homework and submission due dates');
    const data = await apiFetch('/api/student/homework');
    const cards = data.items
      .map(
        (h) => `
        <div class="homework-card">
          <div class="homework-top">
            <span class="badge badge-info">${escapeHtml(h.subject)}</span>
            <span class="badge badge-warning">Due: ${escapeHtml(h.due_date)}</span>
          </div>
          <h4>${escapeHtml(h.title)}</h4>
          <p>${escapeHtml(h.description || 'No additional notes.')}</p>
          <div class="announcement-footer">Assigned by ${escapeHtml(h.teacher_name || 'Teacher')}</div>
        </div>`
      )
      .join('');

    container.innerHTML = `
      <div class="card">
        <div class="card-header"><h3>Assigned Homework</h3></div>
        ${cards ? `<div class="homework-grid">${cards}</div>` : '<div class="empty-state">No homework assigned right now.</div>'}
      </div>
    `;
    return;
  }

  if (state.activeTab === 'attendance') {
    setHeader('My Attendance', 'Daily subject-wise classroom attendance');
    const data = await apiFetch('/api/student/attendance');
    const subjects = [...new Set(data.records.map((r) => r.subject))];
    const rows = data.records
      .map(
        (r) => `
        <tr data-status="${escapeHtml(r.status)}" data-subject="${escapeHtml(r.subject)}">
          <td>${escapeHtml(r.date)}</td>
          <td>${escapeHtml(r.subject)}</td>
          <td><span class="badge ${r.status === 'present' ? 'badge-success' : 'badge-danger'}">${escapeHtml(r.status)}</span></td>
          <td>${escapeHtml(r.marked_by_name || '—')}</td>
        </tr>`
      )
      .join('');

    container.innerHTML = `
      <div class="card">
        <div class="card-header"><h3>Attendance Log</h3></div>
        <div class="toolbar">
          <input id="stuAttSearch" class="form-control search-input" placeholder="Search date, subject, teacher..." />
          <select id="stuAttSubject" class="form-control filter-select">
            <option value="">All Subjects</option>
            ${subjects.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('')}
          </select>
          <select id="stuAttStatus" class="form-control filter-select">
            <option value="">All Statuses</option>
            <option value="present">Present</option>
            <option value="absent">Absent</option>
          </select>
        </div>
        <div class="table-wrap">
          <table id="stuAttTable">
            <thead><tr><th>Date</th><th>Subject</th><th>Status</th><th>Teacher</th></tr></thead>
            <tbody>${rows || '<tr><td colspan="4" class="empty-state">No attendance records found yet.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;
    attachTableFilter('stuAttTable', 'stuAttSearch', [
      { id: 'stuAttSubject', attr: 'subject' },
      { id: 'stuAttStatus', attr: 'status' },
    ]);
    return;
  }

  if (state.activeTab === 'fees') {
    setHeader('School Fees & Payments', 'Your tuition, books, and lab fee breakdown');
    const data = await apiFetch('/api/student/fees');
    const rows = data.records
      .map((f) => {
        const pending = Math.max(0, f.total_amount - f.paid_amount);
        const badgeClass =
          f.status === 'paid' ? 'badge-success' : f.status === 'partial' ? 'badge-warning' : 'badge-danger';
        return `
          <tr data-status="${escapeHtml(f.status)}">
            <td>${escapeHtml(f.title)}</td>
            <td>${formatMoney(f.total_amount)}</td>
            <td>${formatMoney(f.paid_amount)}</td>
            <td>${formatMoney(pending)}</td>
            <td><span class="badge ${badgeClass}">${escapeHtml(f.status)}</span></td>
          </tr>`;
      })
      .join('');

    container.innerHTML = `
      <div class="card">
        <div class="card-header"><h3>Fee Details</h3></div>
        <div class="toolbar">
          <input id="stuFeeSearch" class="form-control search-input" placeholder="Search fee title..." />
          <select id="stuFeeStatus" class="form-control filter-select">
            <option value="">All Statuses</option>
            <option value="paid">Paid</option>
            <option value="partial">Partial</option>
            <option value="pending">Pending</option>
          </select>
        </div>
        <div class="table-wrap">
          <table id="stuFeeTable">
            <thead><tr><th>Fee Item</th><th>Total</th><th>Paid</th><th>Pending</th><th>Status</th></tr></thead>
            <tbody>${rows || '<tr><td colspan="5" class="empty-state">No fee records assigned yet.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;
    attachTableFilter('stuFeeTable', 'stuFeeSearch', [{ id: 'stuFeeStatus', attr: 'status' }]);
    return;
  }

  if (state.activeTab === 'exams') {
    setHeader('Exams & Marks', 'School exam schedule, appearance status, and scores');
    const data = await apiFetch('/api/student/exams');
    const today = new Date().toISOString().slice(0, 10);
    const rows = data.records
      .map((e) => {
        let statusBadge = '<span class="badge badge-danger">Absent</span>';
        if (e.appeared) {
          statusBadge = '<span class="badge badge-success">Appeared</span>';
        } else if (e.exam_date > today) {
          statusBadge = '<span class="badge badge-info">Upcoming</span>';
        }
        const marks = e.marks_obtained !== null && e.marks_obtained !== undefined
          ? `${e.marks_obtained} / ${e.max_marks}`
          : '—';
        return `
          <tr>
            <td>${escapeHtml(e.exam_date)}</td>
            <td>${escapeHtml(e.title)}</td>
            <td>${escapeHtml(e.subject)}</td>
            <td>${statusBadge}</td>
            <td>${escapeHtml(marks)}</td>
            <td>${escapeHtml(e.remarks || '—')}</td>
          </tr>`;
      })
      .join('');

    container.innerHTML = `
      <div class="card">
        <div class="card-header"><h3>Exam Timetable &amp; Results</h3></div>
        <div class="toolbar">
          <input id="stuExamSearch" class="form-control search-input" placeholder="Search exam or subject..." />
        </div>
        <div class="table-wrap">
          <table id="stuExamTable">
            <thead><tr><th>Exam Date</th><th>Exam Name</th><th>Subject</th><th>Status</th><th>Marks</th><th>Remarks</th></tr></thead>
            <tbody>${rows || '<tr><td colspan="6" class="empty-state">No exams scheduled yet.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;
    attachTableFilter('stuExamTable', 'stuExamSearch');
    return;
  }

  if (state.activeTab === 'report') {
    setHeader('Report Card', 'Official academic performance & grade summary');
    const data = await apiFetch('/api/student/report-card');
    container.innerHTML = reportCardHtml(data.report);
    return;
  }

  if (state.activeTab === 'announcements') {
    setHeader('School Announcements', 'Circulars, reminders, and notices from school');
    const data = await apiFetch('/api/student/announcements');
    container.innerHTML = `
      <div class="card">
        <div class="card-header"><h3>Notice Board</h3></div>
        ${announcementsHtml(data.items)}
      </div>
    `;
  }
}

// ==================== TEACHER VIEWS ====================
async function renderTeacherTab() {
  const container = document.getElementById('viewContainer');

  if (state.activeTab === 'overview') {
    setHeader('Teacher Dashboard', 'Your school profile, classroom stats & notices');
    const data = await apiFetch('/api/teacher/dashboard');
    container.innerHTML = `
      <div class="stats-grid">
        <div class="stat-card">
          <div class="stat-top"><span class="stat-label">School Students</span><span class="stat-icon indigo">${ICONS.users}</span></div>
          <div class="stat-value">${data.stats.studentCount}</div>
          <div class="stat-sub">Enrolled in school</div>
        </div>
        <div class="stat-card">
          <div class="stat-top"><span class="stat-label">Attendance Marked</span><span class="stat-icon emerald">${ICONS.attendance}</span></div>
          <div class="stat-value">${data.stats.markedCount}</div>
          <div class="stat-sub">Entries marked by you</div>
        </div>
        <div class="stat-card">
          <div class="stat-top"><span class="stat-label">School Exams</span><span class="stat-icon sky">${ICONS.exams}</span></div>
          <div class="stat-value">${data.stats.totalExams}</div>
          <div class="stat-sub">${data.stats.upcomingExams} upcoming</div>
        </div>
      </div>
      ${profileCardHtml(data.profile)}
      <div class="card">
        <div class="card-header"><h3>Admin Account Security (Change Email &amp; Password)</h3></div>
        <form id="adminAccountForm" class="form-grid">
          <div class="form-group">
            <label>Admin Email</label>
            <input name="email" type="email" class="form-control" value="${escapeHtml(state.user.email)}" required />
          </div>
          <div class="form-group">
            <label>Current Password</label>
            <input name="current_password" type="password" class="form-control" placeholder="Enter current password" required />
          </div>
          <div class="form-group">
            <label>New Password (optional)</label>
            <input name="new_password" type="password" class="form-control" placeholder="Min 6 chars if changing" />
          </div>
          <div class="form-group">
            <button type="submit" class="btn btn-primary btn-full">Update Credentials</button>
          </div>
        </form>
      </div>
      <div class="card">
        <div class="card-header"><h3>Latest School Announcements</h3></div>
        ${announcementsHtml(data.announcements)}
      </div>
    `;

    document.getElementById('adminAccountForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await apiFetch('/api/admin/account', {
          method: 'PUT',
          body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())),
        });
        state.user.email = res.email;
        showFeedback(res.message || 'Admin credentials updated');
        loadActiveTab();
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });
    return;
  }

  if (state.activeTab === 'attendance') {
    setHeader('Class Attendance', 'Bulk mark all present/absent with exceptions & review logs');
    const [studentsRes, attRes] = await Promise.all([
      apiFetch('/api/teacher/students'),
      apiFetch('/api/teacher/attendance'),
    ]);

    const bulk = renderBulkAttendanceCard(studentsRes.students, '/api/teacher/attendance/bulk', loadActiveTab);
    const rows = attRes.records
      .map(
        (r) => `
        <tr data-status="${escapeHtml(r.status)}">
          <td>${escapeHtml(r.date)}</td>
          <td>${escapeHtml(r.student_name)}</td>
          <td>${escapeHtml(r.roll_or_emp_id || '—')}</td>
          <td>${escapeHtml(r.subject)}</td>
          <td><span class="badge ${r.status === 'present' ? 'badge-success' : 'badge-danger'}">${escapeHtml(r.status)}</span></td>
        </tr>`
      )
      .join('');

    container.innerHTML = `
      ${bulk.html}
      <div class="card">
        <div class="card-header"><h3>Recent Class Attendance</h3></div>
        <div class="toolbar">
          <input id="tchAttSearch" class="form-control search-input" placeholder="Search student, roll no, subject, date..." />
          <select id="tchAttStatus" class="form-control filter-select">
            <option value="">All Statuses</option>
            <option value="present">Present</option>
            <option value="absent">Absent</option>
          </select>
        </div>
        <div class="table-wrap">
          <table id="tchAttTable">
            <thead><tr><th>Date</th><th>Student</th><th>Roll No</th><th>Subject</th><th>Status</th></tr></thead>
            <tbody>${rows || '<tr><td colspan="5" class="empty-state">No attendance records yet.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;
    bulk.bind();
    attachTableFilter('tchAttTable', 'tchAttSearch', [{ id: 'tchAttStatus', attr: 'status' }]);
    return;
  }

  if (state.activeTab === 'timetable') {
    setHeader('Class Timetable', 'View and add school period schedules');
    const data = await apiFetch('/api/teacher/timetable');
    const rows = data.slots
      .map(
        (s) => `
        <tr data-day="${escapeHtml(s.day_of_week)}">
          <td>${escapeHtml(s.class_section)}</td>
          <td><strong>${escapeHtml(s.day_of_week)}</strong></td>
          <td>${escapeHtml(s.period_time)}</td>
          <td>${escapeHtml(s.subject)}</td>
          <td>${escapeHtml(s.teacher_name || '—')}</td>
        </tr>`
      )
      .join('');

    container.innerHTML = `
      <div class="card">
        <div class="card-header"><h3>Add Timetable Period</h3></div>
        <form id="teacherTimetableForm" class="form-grid">
          <div class="form-group">
            <label>Class &amp; Section</label>
            <input name="class_section" class="form-control" value="Class 10 - Section A" required />
          </div>
          <div class="form-group">
            <label>Day</label>
            <select name="day_of_week" class="form-control" required>
              <option value="Monday">Monday</option>
              <option value="Tuesday">Tuesday</option>
              <option value="Wednesday">Wednesday</option>
              <option value="Thursday">Thursday</option>
              <option value="Friday">Friday</option>
              <option value="Saturday">Saturday</option>
            </select>
          </div>
          <div class="form-group">
            <label>Period Time</label>
            <input name="period_time" class="form-control" placeholder="e.g. 11:30 AM - 12:20 PM" required />
          </div>
          <div class="form-group">
            <label>Subject</label>
            <input name="subject" class="form-control" placeholder="e.g. Science" required />
          </div>
          <div class="form-group">
            <button type="submit" class="btn btn-primary btn-full">Add Period</button>
          </div>
        </form>
      </div>
      <div class="card">
        <div class="card-header"><h3>School Timetable</h3></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Class</th><th>Day</th><th>Time</th><th>Subject</th><th>Teacher</th></tr></thead>
            <tbody>${rows || '<tr><td colspan="5" class="empty-state">No timetable slots yet.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById('teacherTimetableForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await apiFetch('/api/teacher/timetable', {
          method: 'POST',
          body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())),
        });
        showFeedback('Timetable slot added');
        loadActiveTab();
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });
    return;
  }

  if (state.activeTab === 'homework') {
    setHeader('Homework & Assignments', 'Assign and manage class homework');
    const data = await apiFetch('/api/teacher/homework');
    const cards = data.items
      .map(
        (h) => `
        <div class="homework-card">
          <div class="homework-top">
            <span class="badge badge-info">${escapeHtml(h.subject)} &bull; ${escapeHtml(h.class_section)}</span>
            <span class="badge badge-warning">Due: ${escapeHtml(h.due_date)}</span>
          </div>
          <h4>${escapeHtml(h.title)}</h4>
          <p>${escapeHtml(h.description || 'No description.')}</p>
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span class="announcement-footer">By ${escapeHtml(h.teacher_name || 'Teacher')}</span>
            <button type="button" class="btn btn-danger btn-sm del-hw-btn" data-id="${h.id}">Delete</button>
          </div>
        </div>`
      )
      .join('');

    container.innerHTML = `
      <div class="card">
        <div class="card-header"><h3>Post Homework</h3></div>
        <form id="teacherHomeworkForm" class="form-grid">
          <div class="form-group">
            <label>Class &amp; Section</label>
            <input name="class_section" class="form-control" value="Class 10 - Section A" required />
          </div>
          <div class="form-group">
            <label>Subject</label>
            <input name="subject" class="form-control" placeholder="e.g. Mathematics" required />
          </div>
          <div class="form-group">
            <label>Title</label>
            <input name="title" class="form-control" placeholder="e.g. Chapter 5 Worksheet" required />
          </div>
          <div class="form-group">
            <label>Due Date</label>
            <input name="due_date" type="date" class="form-control" required />
          </div>
          <div class="form-group" style="grid-column:1 / -1;">
            <label>Instructions / Description</label>
            <input name="description" class="form-control" placeholder="Homework instructions for students..." />
          </div>
          <div class="form-group">
            <button type="submit" class="btn btn-primary btn-full">Assign Homework</button>
          </div>
        </form>
      </div>
      <div class="card">
        <div class="card-header"><h3>Assigned Homework</h3></div>
        ${cards ? `<div class="homework-grid">${cards}</div>` : '<div class="empty-state">No homework posted yet.</div>'}
      </div>
    `;

    document.getElementById('teacherHomeworkForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await apiFetch('/api/teacher/homework', {
          method: 'POST',
          body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())),
        });
        showFeedback('Homework posted');
        loadActiveTab();
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });

    container.querySelectorAll('.del-hw-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        openConfirmModal('Are you sure you want to delete this homework assignment?', async () => {
          try {
            await apiFetch(`/api/teacher/homework/${btn.dataset.id}`, { method: 'DELETE' });
            showFeedback('Homework deleted');
            loadActiveTab();
          } catch (err) {
            showFeedback(err.message, 'error');
          }
        });
      });
    });
    return;
  }

  if (state.activeTab === 'exams') {
    setHeader('School Exams', 'Schedule exams and record student appearance & marks');
    const examsRes = await apiFetch('/api/teacher/exams');
    const examRows = examsRes.exams
      .map(
        (ex) => `
        <tr>
          <td>${escapeHtml(ex.exam_date)}</td>
          <td>${escapeHtml(ex.title)}</td>
          <td>${escapeHtml(ex.subject)}</td>
          <td>${escapeHtml(ex.max_marks)}</td>
          <td><span class="badge badge-info">${ex.appeared_count} appeared</span></td>
          <td>
            <button type="button" class="btn btn-secondary btn-sm manage-exam-btn" data-exam-id="${ex.id}">
              Manage Marks
            </button>
          </td>
        </tr>`
      )
      .join('');

    container.innerHTML = `
      <div class="card">
        <div class="card-header"><h3>Schedule New Exam</h3></div>
        <form id="teacherExamForm" class="form-grid">
          <div class="form-group"><label>Exam Title</label><input name="title" class="form-control" placeholder="e.g. Unit Test III" required /></div>
          <div class="form-group"><label>Subject</label><input name="subject" class="form-control" placeholder="e.g. Mathematics" required /></div>
          <div class="form-group"><label>Exam Date</label><input name="exam_date" type="date" class="form-control" required /></div>
          <div class="form-group"><label>Max Marks</label><input name="max_marks" type="number" class="form-control" value="100" min="1" required /></div>
          <div class="form-group"><button type="submit" class="btn btn-primary btn-full">Schedule Exam</button></div>
        </form>
      </div>
      <div class="card">
        <div class="card-header"><h3>All Scheduled Exams</h3></div>
        <div class="toolbar">
          <input id="tchExamSearch" class="form-control search-input" placeholder="Search exam title or subject..." />
        </div>
        <div class="table-wrap">
          <table id="tchExamTable">
            <thead><tr><th>Date</th><th>Exam Title</th><th>Subject</th><th>Max Marks</th><th>Participation</th><th>Action</th></tr></thead>
            <tbody>${examRows || '<tr><td colspan="6" class="empty-state">No exams scheduled yet.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;
    attachTableFilter('tchExamTable', 'tchExamSearch');

    document.getElementById('teacherExamForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await apiFetch('/api/teacher/exams', {
          method: 'POST',
          body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())),
        });
        showFeedback('Exam scheduled successfully');
        loadActiveTab();
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });

    container.querySelectorAll('.manage-exam-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const examId = Number(btn.dataset.examId);
        try {
          const recRes = await apiFetch(`/api/teacher/exams/${examId}/records`);
          const recRows = recRes.records
            .map(
              (r) => `
              <tr data-student-id="${r.student_id}">
                <td><strong>${escapeHtml(r.student_name)}</strong></td>
                <td>${escapeHtml(r.roll_or_emp_id || '—')}</td>
                <td>
                  <select class="form-control rec-appeared">
                    <option value="1" ${r.appeared ? 'selected' : ''}>Appeared</option>
                    <option value="0" ${!r.appeared ? 'selected' : ''}>Absent</option>
                  </select>
                </td>
                <td><input type="number" class="form-control rec-marks" value="${r.marks_obtained ?? ''}" placeholder="Marks" style="min-width:90px;" /></td>
                <td><input type="text" class="form-control rec-remarks" value="${escapeHtml(r.remarks || '')}" placeholder="Remarks" style="min-width:120px;" /></td>
                <td><button type="button" class="btn btn-primary btn-sm save-rec-btn">Save</button></td>
              </tr>`
            )
            .join('');

          const modalHtml = `
            <p style="font-size:13.5px;color:var(--muted);margin-bottom:14px;">
              <strong>${escapeHtml(recRes.exam.title)}</strong> &bull; ${escapeHtml(recRes.exam.subject)} &bull; Max Marks: ${recRes.exam.max_marks}
            </p>
            <div class="table-wrap">
              <table>
                <thead><tr><th>Student</th><th>Roll No</th><th>Appeared</th><th>Marks</th><th>Remarks</th><th>Action</th></tr></thead>
                <tbody>${recRows || '<tr><td colspan="6" class="empty-state">No students found.</td></tr>'}</tbody>
              </table>
            </div>
          `;
          openModal('Manage Exam Marks', modalHtml, { wide: true });

          document.getElementById('appModalBody').querySelectorAll('.save-rec-btn').forEach((saveBtn) => {
            saveBtn.addEventListener('click', async () => {
              const row = saveBtn.closest('tr');
              const student_id = Number(row.dataset.studentId);
              const appeared = row.querySelector('.rec-appeared').value === '1';
              const marks_obtained = row.querySelector('.rec-marks').value;
              const remarks = row.querySelector('.rec-remarks').value;
              try {
                await apiFetch(`/api/teacher/exams/${examId}/records`, {
                  method: 'POST',
                  body: JSON.stringify({ student_id, appeared, marks_obtained, remarks }),
                });
                showFeedback('Exam record updated');
                loadActiveTab();
              } catch (err) {
                showFeedback(err.message, 'error');
              }
            });
          });
        } catch (err) {
          showFeedback(err.message, 'error');
        }
      });
    });
    return;
  }

  if (state.activeTab === 'report') {
    setHeader('Student Report Cards', 'View and print student marksheets & grades');
    const studentsRes = await apiFetch('/api/teacher/students');
    const students = studentsRes.students;
    if (!state.selectedReportStudentId && students.length > 0) {
      state.selectedReportStudentId = students[0].id;
    }

    const reportRes = state.selectedReportStudentId
      ? await apiFetch(`/api/teacher/report-card/${state.selectedReportStudentId}`)
      : { report: null };

    const options = students
      .map(
        (s) =>
          `<option value="${s.id}" ${s.id === Number(state.selectedReportStudentId) ? 'selected' : ''}>${escapeHtml(s.name)} (${escapeHtml(s.roll_or_emp_id || s.id)})</option>`
      )
      .join('');

    container.innerHTML = `
      <div class="card no-print">
        <div class="card-header"><h3>Select Student</h3></div>
        <div class="form-group" style="max-width:380px;margin-bottom:0;">
          <select id="reportStudentSelect" class="form-control">${options}</select>
        </div>
      </div>
      ${reportCardHtml(reportRes.report)}
    `;

    const sel = document.getElementById('reportStudentSelect');
    if (sel) {
      sel.addEventListener('change', () => {
        state.selectedReportStudentId = Number(sel.value);
        loadActiveTab();
      });
    }
    return;
  }

  if (state.activeTab === 'directory') {
    setHeader('Student & Teacher Info', 'Main school directory — click Info to view full contact & guardian details');
    const data = await apiFetch('/api/teacher/directory');
    const stuRows = data.students
      .map(
        (s) => `
        <tr>
          <td><strong>${escapeHtml(s.name)}</strong></td>
          <td>${escapeHtml(s.roll_or_emp_id || '—')}</td>
          <td>${escapeHtml(s.department_or_class || '—')}</td>
          <td><button type="button" class="btn btn-secondary btn-sm dir-stu-info-btn" data-id="${s.id}">Info</button></td>
        </tr>`
      )
      .join('');

    const tchRows = data.teachers
      .map(
        (t) => `
        <tr>
          <td><strong>${escapeHtml(t.name)}</strong></td>
          <td>${escapeHtml(t.roll_or_emp_id || '—')}</td>
          <td>${escapeHtml(t.department_or_class || '—')}</td>
          <td><button type="button" class="btn btn-secondary btn-sm dir-tch-info-btn" data-id="${t.id}">Info</button></td>
        </tr>`
      )
      .join('');

    container.innerHTML = `
      <div class="card">
        <div class="card-header"><h3>Students Directory</h3></div>
        <div class="toolbar">
          <input id="dirStuSearch" class="form-control search-input" placeholder="Search student name, roll no, class..." />
        </div>
        <div class="table-wrap">
          <table id="dirStuTable">
            <thead><tr><th>Name</th><th>Roll No</th><th>Class</th><th>Action</th></tr></thead>
            <tbody>${stuRows || '<tr><td colspan="4" class="empty-state">No students found.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
      <div class="card">
        <div class="card-header"><h3>Teachers Directory</h3></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Name</th><th>Staff ID</th><th>Department</th><th>Action</th></tr></thead>
            <tbody>${tchRows || '<tr><td colspan="4" class="empty-state">No teachers found.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;
    attachTableFilter('dirStuTable', 'dirStuSearch');

    container.querySelectorAll('.dir-stu-info-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const s = data.students.find((item) => item.id === Number(btn.dataset.id));
        if (!s) return;
        openInfoModal('Student Info', [
          { label: 'Full Name', value: s.name },
          { label: 'Roll Number', value: s.roll_or_emp_id },
          { label: 'Class & Section', value: s.department_or_class },
          { label: 'Email', value: s.email },
          { label: 'Phone', value: s.phone },
          { label: 'Guardian Name', value: s.guardian_name },
          { label: 'Guardian Phone', value: s.guardian_phone },
        ]);
      });
    });

    container.querySelectorAll('.dir-tch-info-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const t = data.teachers.find((item) => item.id === Number(btn.dataset.id));
        if (!t) return;
        openInfoModal('Teacher Info', [
          { label: 'Full Name', value: t.name },
          { label: 'Staff ID', value: t.roll_or_emp_id },
          { label: 'Department', value: t.department_or_class },
          { label: 'Email', value: t.email },
          { label: 'Phone', value: t.phone },
        ]);
      });
    });
    return;
  }

  if (state.activeTab === 'announcements') {
    setHeader('School Announcements', 'Publish notices for students or staff');
    const data = await apiFetch('/api/teacher/announcements');
    container.innerHTML = `
      <div class="card">
        <div class="card-header"><h3>Publish Announcement</h3></div>
        <form id="teacherAnnForm" class="form-grid">
          <div class="form-group"><label>Title</label><input name="title" class="form-control" placeholder="Notice title" required /></div>
          <div class="form-group">
            <label>Audience</label>
            <select name="audience" class="form-control">
              <option value="students">Students</option>
              <option value="all">Everyone</option>
            </select>
          </div>
          <div class="form-group" style="grid-column:1 / -1;">
            <label>Message</label>
            <input name="message" class="form-control" placeholder="Write the school announcement..." required />
          </div>
          <div class="form-group"><button type="submit" class="btn btn-primary btn-full">Publish</button></div>
        </form>
      </div>
      <div class="card">
        <div class="card-header"><h3>Notice Board</h3></div>
        ${announcementsHtml(data.items)}
      </div>
    `;

    document.getElementById('teacherAnnForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await apiFetch('/api/teacher/announcements', {
          method: 'POST',
          body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())),
        });
        showFeedback('Announcement published');
        loadActiveTab();
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });
  }
}

// ==================== ADMIN VIEWS ====================
async function renderAdminTab() {
  const container = document.getElementById('viewContainer');

  if (state.activeTab === 'overview') {
    setHeader('School Overview', 'Complete summary across students, teachers, fees, exams & notices');
    const data = await apiFetch('/api/admin/overview');
    const feePct = data.fees.totalAmount > 0
      ? Math.round((data.fees.paidAmount / data.fees.totalAmount) * 100)
      : 100;

    container.innerHTML = `
      <div class="stats-grid">
        <div class="stat-card">
          <div class="stat-top"><span class="stat-label">School Students</span><span class="stat-icon indigo">${ICONS.users}</span></div>
          <div class="stat-value">${data.users.students}</div>
          <div class="stat-sub">Teachers: ${data.users.teachers} &bull; Admins: ${data.users.admins}</div>
        </div>
        <div class="stat-card">
          <div class="stat-top"><span class="stat-label">School Attendance</span><span class="stat-icon sky">${ICONS.attendance}</span></div>
          <div class="stat-value">${data.attendance.percentage}%</div>
          <div class="stat-sub">${data.attendance.present} of ${data.attendance.total} records present</div>
          <div class="progress-track"><div class="progress-fill" style="width:${data.attendance.percentage}%"></div></div>
        </div>
        <div class="stat-card">
          <div class="stat-top"><span class="stat-label">Fees Collected</span><span class="stat-icon emerald">${ICONS.fees}</span></div>
          <div class="stat-value">${formatMoney(data.fees.paidAmount)}</div>
          <div class="stat-sub">Pending: ${formatMoney(data.fees.pendingAmount)}</div>
          <div class="progress-track"><div class="progress-fill" style="width:${feePct}%"></div></div>
        </div>
        <div class="stat-card">
          <div class="stat-top"><span class="stat-label">School Exams</span><span class="stat-icon amber">${ICONS.exams}</span></div>
          <div class="stat-value">${data.exams.total}</div>
          <div class="stat-sub">${data.exams.upcoming} upcoming exams</div>
        </div>
      </div>
      <div class="card">
        <div class="card-header"><h3>Latest School Announcements</h3></div>
        ${announcementsHtml(data.announcements)}
      </div>
    `;
    return;
  }

  if (state.activeTab === 'account') {
    const s = state.school || {};
    setHeader('Admin Account & School Info', 'Manage your administrator login credentials and school details');
    container.innerHTML = `
      ${profileCardHtml(state.user)}
      <div class="card">
        <div class="card-header"><h3>School Information (Shown Across All Accounts)</h3></div>
        <form id="schoolSettingsForm" class="form-grid">
          <div class="form-group">
            <label>School Name</label>
            <input name="school_name" class="form-control" value="${escapeHtml(s.school_name || '')}" placeholder="e.g. Sunrise Public School" required />
          </div>
          <div class="form-group">
            <label>Short Code (2-3 letters)</label>
            <input name="short_code" class="form-control" maxlength="3" value="${escapeHtml(s.short_code || '')}" placeholder="e.g. SPS" required />
          </div>
          <div class="form-group">
            <label>Academic Session</label>
            <input name="academic_session" class="form-control" value="${escapeHtml(s.academic_session || '')}" placeholder="e.g. Academic Session 2026–27" />
          </div>
          <div class="form-group">
            <label>Tagline / Classes</label>
            <input name="tagline" class="form-control" value="${escapeHtml(s.tagline || '')}" placeholder="e.g. Classes 1 to 12" />
          </div>
          <div class="form-group">
            <label>School Phone</label>
            <input name="phone" class="form-control" value="${escapeHtml(s.phone || '')}" placeholder="e.g. 011-4500-2200" />
          </div>
          <div class="form-group">
            <label>School Email</label>
            <input name="email" type="email" class="form-control" value="${escapeHtml(s.email || '')}" placeholder="info@myschool.edu" />
          </div>
          <div class="form-group" style="grid-column:1 / -1;">
            <label>School Address</label>
            <input name="address" class="form-control" value="${escapeHtml(s.address || '')}" placeholder="Full school address" />
          </div>
          <div class="form-group">
            <button type="submit" class="btn btn-primary btn-full">Save School Info</button>
          </div>
        </form>
      </div>
      <div class="card">
        <div class="card-header"><h3>Change Email &amp; Password</h3></div>
        <form id="adminAccountForm" class="form-grid">
          <div class="form-group">
            <label>Admin Email</label>
            <input name="email" type="email" class="form-control" value="${escapeHtml(state.user.email)}" required />
          </div>
          <div class="form-group">
            <label>Current Password</label>
            <input name="current_password" type="password" class="form-control" placeholder="Enter current password" required />
          </div>
          <div class="form-group">
            <label>New Password (optional)</label>
            <input name="new_password" type="password" class="form-control" placeholder="Min 6 chars if changing" />
          </div>
          <div class="form-group">
            <button type="submit" class="btn btn-primary btn-full">Update Credentials</button>
          </div>
        </form>
      </div>
    `;

    document.getElementById('schoolSettingsForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await apiFetch('/api/admin/school', {
          method: 'PUT',
          body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())),
        });
        state.school = res.school;
        applySchoolBranding();
        showFeedback(res.message || 'School information updated');
        loadActiveTab();
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });

    document.getElementById('adminAccountForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await apiFetch('/api/admin/account', {
          method: 'PUT',
          body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())),
        });
        state.user.email = res.email;
        showFeedback(res.message || 'Admin credentials updated');
        loadActiveTab();
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });
    return;
  }

  if (state.activeTab === 'users') {
    setHeader('Students & Staff', 'Manage student & teacher profiles, guardian contacts, and accounts');
    const usersRes = await apiFetch('/api/admin/users');
    const rows = usersRes.users
      .map(
        (u) => `
        <tr data-role="${escapeHtml(u.role)}">
          <td><strong>${escapeHtml(u.name)}</strong></td>
          <td><span class="role-badge">${escapeHtml(u.role)}</span></td>
          <td>${escapeHtml(u.roll_or_emp_id || '—')}</td>
          <td>${escapeHtml(u.department_or_class || '—')}</td>
          <td>
            <div style="display:flex;gap:6px;">
              <button type="button" class="btn btn-secondary btn-sm info-user-btn" data-id="${u.id}">Info</button>
              <button type="button" class="btn btn-secondary btn-sm edit-user-btn" data-id="${u.id}">Edit</button>
              ${
                u.id !== state.user.id
                  ? `<button type="button" class="btn btn-danger btn-sm delete-user-btn" data-id="${u.id}">Delete</button>`
                  : ''
              }
            </div>
          </td>
        </tr>`
      )
      .join('');

    container.innerHTML = `
      <div class="card">
        <div class="card-header"><h3>Add Student or Staff Member</h3></div>
        <form id="adminUserForm" class="form-grid">
          <div class="form-group"><label>Full Name</label><input name="name" class="form-control" placeholder="e.g. Neha Singh" required /></div>
          <div class="form-group"><label>Email</label><input name="email" type="email" class="form-control" placeholder="neha@academy.edu" required /></div>
          <div class="form-group"><label>Password</label><input name="password" type="password" class="form-control" placeholder="Min 6 chars" required /></div>
          <div class="form-group">
            <label>Role</label>
            <select name="role" class="form-control" required>
              <option value="student">Student</option>
              <option value="teacher">Teacher</option>
              <option value="admin">Admin</option>
            </select>
          </div>
          <div class="form-group"><label>Roll No / Staff ID</label><input name="roll_or_emp_id" class="form-control" placeholder="e.g. ROLL-10A-04" /></div>
          <div class="form-group"><label>Class &amp; Section / Dept</label><input name="department_or_class" class="form-control" placeholder="e.g. Class 10 - Section A" /></div>
          <div class="form-group"><label>Phone</label><input name="phone" class="form-control" placeholder="e.g. 98100-55001" /></div>
          <div class="form-group"><label>Guardian Name</label><input name="guardian_name" class="form-control" placeholder="For students" /></div>
          <div class="form-group"><label>Guardian Phone</label><input name="guardian_phone" class="form-control" placeholder="For students" /></div>
          <div class="form-group"><button type="submit" class="btn btn-primary btn-full">Create Account</button></div>
        </form>
      </div>
      <div class="card">
        <div class="card-header"><h3>All School Accounts</h3></div>
        <div class="toolbar">
          <input id="admUserSearch" class="form-control search-input" placeholder="Search name, role, roll no, class..." />
          <select id="admUserRole" class="form-control filter-select">
            <option value="">All Roles</option>
            <option value="student">Student</option>
            <option value="teacher">Teacher</option>
            <option value="admin">Admin</option>
          </select>
        </div>
        <div class="table-wrap">
          <table id="admUserTable">
            <thead><tr><th>Name</th><th>Role</th><th>ID</th><th>Class / Dept</th><th>Action</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    `;
    attachTableFilter('admUserTable', 'admUserSearch', [{ id: 'admUserRole', attr: 'role' }]);

    document.getElementById('adminUserForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await apiFetch('/api/admin/users', {
          method: 'POST',
          body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())),
        });
        showFeedback('Account created successfully');
        loadActiveTab();
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });

    container.querySelectorAll('.info-user-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const u = usersRes.users.find((item) => item.id === Number(btn.dataset.id));
        if (!u) return;
        openInfoModal('Account Info', [
          { label: 'Full Name', value: u.name },
          { label: 'Email', value: u.email },
          { label: 'Role', value: u.role },
          { label: u.role === 'student' ? 'Roll Number' : 'Staff ID', value: u.roll_or_emp_id },
          { label: u.role === 'student' ? 'Class & Section' : 'Department', value: u.department_or_class },
          { label: 'Phone', value: u.phone },
          ...(u.role === 'student'
            ? [
                { label: 'Guardian Name', value: u.guardian_name },
                { label: 'Guardian Phone', value: u.guardian_phone },
              ]
            : []),
        ]);
      });
    });

    container.querySelectorAll('.edit-user-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const u = usersRes.users.find((item) => item.id === Number(btn.dataset.id));
        if (!u) return;
        const formHtml = `
          <form id="adminEditUserForm" class="form-grid">
            <div class="form-group"><label>Full Name</label><input name="name" class="form-control" value="${escapeHtml(u.name)}" required /></div>
            <div class="form-group"><label>Roll No / Staff ID</label><input name="roll_or_emp_id" class="form-control" value="${escapeHtml(u.roll_or_emp_id || '')}" /></div>
            <div class="form-group"><label>Class / Department</label><input name="department_or_class" class="form-control" value="${escapeHtml(u.department_or_class || '')}" /></div>
            <div class="form-group"><label>Phone</label><input name="phone" class="form-control" value="${escapeHtml(u.phone || '')}" /></div>
            <div class="form-group"><label>Guardian Name</label><input name="guardian_name" class="form-control" value="${escapeHtml(u.guardian_name || '')}" /></div>
            <div class="form-group"><label>Guardian Phone</label><input name="guardian_phone" class="form-control" value="${escapeHtml(u.guardian_phone || '')}" /></div>
            <div class="form-group" style="grid-column:1 / -1;">
              <div class="modal-actions" style="margin-top:6px;">
                <button type="button" id="cancelEditModalBtn" class="btn btn-secondary">Cancel</button>
                <button type="submit" class="btn btn-primary">Save Changes</button>
              </div>
            </div>
          </form>
        `;
        openModal('Edit Profile', formHtml, { wide: true });
        document.getElementById('cancelEditModalBtn')?.addEventListener('click', closeModal);
        document.getElementById('adminEditUserForm')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          try {
            await apiFetch(`/api/admin/users/${u.id}`, {
              method: 'PUT',
              body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())),
            });
            closeModal();
            showFeedback('Profile updated');
            loadActiveTab();
          } catch (err) {
            showFeedback(err.message, 'error');
          }
        });
      });
    });

    container.querySelectorAll('.delete-user-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const u = usersRes.users.find((item) => item.id === Number(btn.dataset.id));
        openConfirmModal(`Are you sure you want to delete ${u ? u.name : 'this account'}?`, async () => {
          try {
            await apiFetch(`/api/admin/users/${btn.dataset.id}`, { method: 'DELETE' });
            showFeedback('Account deleted');
            loadActiveTab();
          } catch (err) {
            showFeedback(err.message, 'error');
          }
        });
      });
    });
    return;
  }

  if (state.activeTab === 'attendance') {
    setHeader('Attendance Logs', 'Bulk mark attendance & filter school attendance records');
    const [studentsRes, attRes] = await Promise.all([
      apiFetch('/api/admin/users?role=student'),
      apiFetch('/api/admin/attendance'),
    ]);
    const bulk = renderBulkAttendanceCard(studentsRes.users, '/api/admin/attendance/bulk', loadActiveTab);

    const rows = attRes.records
      .map(
        (r) => `
        <tr data-status="${escapeHtml(r.status)}">
          <td>${escapeHtml(r.date)}</td>
          <td>${escapeHtml(r.student_name)}</td>
          <td>${escapeHtml(r.subject)}</td>
          <td><span class="badge ${r.status === 'present' ? 'badge-success' : 'badge-danger'}">${escapeHtml(r.status)}</span></td>
          <td>${escapeHtml(r.marked_by_name || '—')}</td>
        </tr>`
      )
      .join('');

    container.innerHTML = `
      ${bulk.html}
      <div class="card">
        <div class="card-header"><h3>All Attendance Records</h3></div>
        <div class="toolbar">
          <input id="admAttSearch" class="form-control search-input" placeholder="Search student, subject, date..." />
          <select id="admAttStatus" class="form-control filter-select">
            <option value="">All Statuses</option>
            <option value="present">Present</option>
            <option value="absent">Absent</option>
          </select>
        </div>
        <div class="table-wrap">
          <table id="admAttTable">
            <thead><tr><th>Date</th><th>Student</th><th>Subject</th><th>Status</th><th>Marked By</th></tr></thead>
            <tbody>${rows || '<tr><td colspan="5" class="empty-state">No records found.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;
    bulk.bind();
    attachTableFilter('admAttTable', 'admAttSearch', [{ id: 'admAttStatus', attr: 'status' }]);
    return;
  }

  if (state.activeTab === 'timetable') {
    setHeader('School Timetable', 'Manage class periods and teacher assignments');
    const [ttRes, teachersRes] = await Promise.all([
      apiFetch('/api/admin/timetable'),
      apiFetch('/api/admin/users?role=teacher'),
    ]);

    const teacherOptions = teachersRes.users
      .map((t) => `<option value="${t.id}">${escapeHtml(t.name)}</option>`)
      .join('');

    const rows = ttRes.slots
      .map(
        (s) => `
        <tr data-day="${escapeHtml(s.day_of_week)}">
          <td>${escapeHtml(s.class_section)}</td>
          <td><strong>${escapeHtml(s.day_of_week)}</strong></td>
          <td>${escapeHtml(s.period_time)}</td>
          <td>${escapeHtml(s.subject)}</td>
          <td>${escapeHtml(s.teacher_name || '—')}</td>
          <td><button type="button" class="btn btn-danger btn-sm del-tt-btn" data-id="${s.id}">Delete</button></td>
        </tr>`
      )
      .join('');

    container.innerHTML = `
      <div class="card">
        <div class="card-header"><h3>Add Timetable Slot</h3></div>
        <form id="adminTimetableForm" class="form-grid">
          <div class="form-group"><label>Class &amp; Section</label><input name="class_section" class="form-control" value="Class 10 - Section A" required /></div>
          <div class="form-group">
            <label>Day</label>
            <select name="day_of_week" class="form-control" required>
              <option value="Monday">Monday</option>
              <option value="Tuesday">Tuesday</option>
              <option value="Wednesday">Wednesday</option>
              <option value="Thursday">Thursday</option>
              <option value="Friday">Friday</option>
              <option value="Saturday">Saturday</option>
            </select>
          </div>
          <div class="form-group"><label>Period Time</label><input name="period_time" class="form-control" placeholder="e.g. 10:30 AM - 11:20 AM" required /></div>
          <div class="form-group"><label>Subject</label><input name="subject" class="form-control" placeholder="e.g. English" required /></div>
          <div class="form-group"><label>Teacher</label><select name="teacher_id" class="form-control">${teacherOptions}</select></div>
          <div class="form-group"><button type="submit" class="btn btn-primary btn-full">Add Slot</button></div>
        </form>
      </div>
      <div class="card">
        <div class="card-header"><h3>All Timetable Slots</h3></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Class</th><th>Day</th><th>Time</th><th>Subject</th><th>Teacher</th><th>Action</th></tr></thead>
            <tbody>${rows || '<tr><td colspan="6" class="empty-state">No slots added yet.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById('adminTimetableForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await apiFetch('/api/admin/timetable', {
          method: 'POST',
          body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())),
        });
        showFeedback('Timetable slot added');
        loadActiveTab();
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });

    container.querySelectorAll('.del-tt-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        openConfirmModal('Are you sure you want to remove this timetable slot?', async () => {
          try {
            await apiFetch(`/api/admin/timetable/${btn.dataset.id}`, { method: 'DELETE' });
            showFeedback('Timetable slot removed');
            loadActiveTab();
          } catch (err) {
            showFeedback(err.message, 'error');
          }
        });
      });
    });
    return;
  }

  if (state.activeTab === 'homework') {
    setHeader('Homework & Assignments', 'View, post, or remove class homework');
    const data = await apiFetch('/api/admin/homework');
    const cards = data.items
      .map(
        (h) => `
        <div class="homework-card">
          <div class="homework-top">
            <span class="badge badge-info">${escapeHtml(h.subject)} &bull; ${escapeHtml(h.class_section)}</span>
            <span class="badge badge-warning">Due: ${escapeHtml(h.due_date)}</span>
          </div>
          <h4>${escapeHtml(h.title)}</h4>
          <p>${escapeHtml(h.description || 'No description.')}</p>
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span class="announcement-footer">By ${escapeHtml(h.teacher_name || 'Staff')}</span>
            <button type="button" class="btn btn-danger btn-sm del-hw-btn" data-id="${h.id}">Delete</button>
          </div>
        </div>`
      )
      .join('');

    container.innerHTML = `
      <div class="card">
        <div class="card-header"><h3>Post Homework</h3></div>
        <form id="adminHomeworkForm" class="form-grid">
          <div class="form-group"><label>Class &amp; Section</label><input name="class_section" class="form-control" value="Class 10 - Section A" required /></div>
          <div class="form-group"><label>Subject</label><input name="subject" class="form-control" placeholder="e.g. Science" required /></div>
          <div class="form-group"><label>Title</label><input name="title" class="form-control" placeholder="Assignment title" required /></div>
          <div class="form-group"><label>Due Date</label><input name="due_date" type="date" class="form-control" required /></div>
          <div class="form-group" style="grid-column:1 / -1;"><label>Description</label><input name="description" class="form-control" placeholder="Instructions..." /></div>
          <div class="form-group"><button type="submit" class="btn btn-primary btn-full">Assign</button></div>
        </form>
      </div>
      <div class="card">
        <div class="card-header"><h3>All Homework</h3></div>
        ${cards ? `<div class="homework-grid">${cards}</div>` : '<div class="empty-state">No homework posted yet.</div>'}
      </div>
    `;

    document.getElementById('adminHomeworkForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await apiFetch('/api/admin/homework', {
          method: 'POST',
          body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())),
        });
        showFeedback('Homework posted');
        loadActiveTab();
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });

    container.querySelectorAll('.del-hw-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        openConfirmModal('Are you sure you want to delete this homework assignment?', async () => {
          try {
            await apiFetch(`/api/admin/homework/${btn.dataset.id}`, { method: 'DELETE' });
            showFeedback('Homework deleted');
            loadActiveTab();
          } catch (err) {
            showFeedback(err.message, 'error');
          }
        });
      });
    });
    return;
  }

  if (state.activeTab === 'fees') {
    setHeader('Fees & Payments', 'Assign school fees and update student payment status');
    const [studentsRes, feesRes] = await Promise.all([
      apiFetch('/api/admin/users?role=student'),
      apiFetch('/api/admin/fees'),
    ]);

    const studentOptions = studentsRes.users
      .map((s) => `<option value="${s.id}">${escapeHtml(s.name)} (${escapeHtml(s.roll_or_emp_id || s.id)})</option>`)
      .join('');

    const rows = feesRes.records
      .map((f) => {
        const badgeClass =
          f.status === 'paid' ? 'badge-success' : f.status === 'partial' ? 'badge-warning' : 'badge-danger';
        return `
          <tr data-fee-id="${f.id}" data-status="${escapeHtml(f.status)}">
            <td>${escapeHtml(f.student_name)}</td>
            <td>${escapeHtml(f.title)}</td>
            <td>${formatMoney(f.total_amount)}</td>
            <td><input type="number" class="form-control fee-paid-input" value="${f.paid_amount}" min="0" max="${f.total_amount}" style="max-width:130px" /></td>
            <td><span class="badge ${badgeClass}">${escapeHtml(f.status)}</span></td>
            <td><button type="button" class="btn btn-primary btn-sm update-fee-btn">Update Payment</button></td>
          </tr>`;
      })
      .join('');

    container.innerHTML = `
      <div class="card">
        <div class="card-header"><h3>Add School Fee Item</h3></div>
        <form id="adminFeeForm" class="form-grid">
          <div class="form-group"><label>Student</label><select name="student_id" class="form-control" required>${studentOptions}</select></div>
          <div class="form-group"><label>Fee Title</label><input name="title" class="form-control" placeholder="e.g. School Tuition Fee - Term 2" required /></div>
          <div class="form-group"><label>Total Amount (₹)</label><input name="total_amount" type="number" class="form-control" min="1" required /></div>
          <div class="form-group"><label>Initial Paid (₹)</label><input name="paid_amount" type="number" class="form-control" value="0" min="0" required /></div>
          <div class="form-group"><button type="submit" class="btn btn-primary btn-full">Assign Fee</button></div>
        </form>
      </div>
      <div class="card">
        <div class="card-header"><h3>All Fee Records</h3></div>
        <div class="toolbar">
          <input id="admFeeSearch" class="form-control search-input" placeholder="Search student or fee title..." />
          <select id="admFeeStatus" class="form-control filter-select">
            <option value="">All Statuses</option>
            <option value="paid">Paid</option>
            <option value="partial">Partial</option>
            <option value="pending">Pending</option>
          </select>
        </div>
        <div class="table-wrap">
          <table id="admFeeTable">
            <thead><tr><th>Student</th><th>Title</th><th>Total</th><th>Paid (₹)</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>${rows || '<tr><td colspan="6" class="empty-state">No fee records found.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;
    attachTableFilter('admFeeTable', 'admFeeSearch', [{ id: 'admFeeStatus', attr: 'status' }]);

    document.getElementById('adminFeeForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await apiFetch('/api/admin/fees', {
          method: 'POST',
          body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())),
        });
        showFeedback('Fee record created');
        loadActiveTab();
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });

    container.querySelectorAll('.update-fee-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const row = btn.closest('tr');
        const feeId = row.dataset.feeId;
        const paid_amount = Number(row.querySelector('.fee-paid-input').value);
        try {
          await apiFetch(`/api/admin/fees/${feeId}`, {
            method: 'PATCH',
            body: JSON.stringify({ paid_amount }),
          });
          showFeedback('Fee payment updated');
          loadActiveTab();
        } catch (err) {
          showFeedback(err.message, 'error');
        }
      });
    });
    return;
  }

  if (state.activeTab === 'exams') {
    setHeader('School Exams', 'View and schedule school-wide exams');
    const examsRes = await apiFetch('/api/admin/exams');
    const rows = examsRes.exams
      .map(
        (ex) => `
        <tr>
          <td>${escapeHtml(ex.exam_date)}</td>
          <td>${escapeHtml(ex.title)}</td>
          <td>${escapeHtml(ex.subject)}</td>
          <td>${escapeHtml(ex.max_marks)}</td>
          <td><span class="badge badge-info">${ex.appeared_count} appeared</span></td>
          <td>${escapeHtml(ex.created_by_name || '—')}</td>
        </tr>`
      )
      .join('');

    container.innerHTML = `
      <div class="card">
        <div class="card-header"><h3>Schedule School Exam</h3></div>
        <form id="adminExamForm" class="form-grid">
          <div class="form-group"><label>Title</label><input name="title" class="form-control" placeholder="e.g. Annual Exam" required /></div>
          <div class="form-group"><label>Subject</label><input name="subject" class="form-control" placeholder="e.g. Science" required /></div>
          <div class="form-group"><label>Date</label><input name="exam_date" type="date" class="form-control" required /></div>
          <div class="form-group"><label>Max Marks</label><input name="max_marks" type="number" class="form-control" value="100" min="1" required /></div>
          <div class="form-group"><button type="submit" class="btn btn-primary btn-full">Schedule</button></div>
        </form>
      </div>
      <div class="card">
        <div class="card-header"><h3>All Exams</h3></div>
        <div class="toolbar">
          <input id="admExamSearch" class="form-control search-input" placeholder="Search exam title or subject..." />
        </div>
        <div class="table-wrap">
          <table id="admExamTable">
            <thead><tr><th>Date</th><th>Title</th><th>Subject</th><th>Max Marks</th><th>Participation</th><th>Created By</th></tr></thead>
            <tbody>${rows || '<tr><td colspan="6" class="empty-state">No exams found.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;
    attachTableFilter('admExamTable', 'admExamSearch');

    document.getElementById('adminExamForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await apiFetch('/api/admin/exams', {
          method: 'POST',
          body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())),
        });
        showFeedback('Exam scheduled');
        loadActiveTab();
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });
    return;
  }

  if (state.activeTab === 'report') {
    setHeader('Student Report Cards', 'View and print any student report card');
    const studentsRes = await apiFetch('/api/admin/users?role=student');
    const students = studentsRes.users;
    if (!state.selectedReportStudentId && students.length > 0) {
      state.selectedReportStudentId = students[0].id;
    }

    const reportRes = state.selectedReportStudentId
      ? await apiFetch(`/api/admin/report-card/${state.selectedReportStudentId}`)
      : { report: null };

    const options = students
      .map(
        (s) =>
          `<option value="${s.id}" ${s.id === Number(state.selectedReportStudentId) ? 'selected' : ''}>${escapeHtml(s.name)} (${escapeHtml(s.roll_or_emp_id || s.id)})</option>`
      )
      .join('');

    container.innerHTML = `
      <div class="card no-print">
        <div class="card-header"><h3>Select Student</h3></div>
        <div class="form-group" style="max-width:380px;margin-bottom:0;">
          <select id="reportStudentSelect" class="form-control">${options}</select>
        </div>
      </div>
      ${reportCardHtml(reportRes.report)}
    `;

    const sel = document.getElementById('reportStudentSelect');
    if (sel) {
      sel.addEventListener('change', () => {
        state.selectedReportStudentId = Number(sel.value);
        loadActiveTab();
      });
    }
    return;
  }

  if (state.activeTab === 'announcements') {
    setHeader('School Announcements', 'Publish and manage school-wide notices');
    const data = await apiFetch('/api/admin/announcements');
    container.innerHTML = `
      <div class="card">
        <div class="card-header"><h3>Publish Announcement</h3></div>
        <form id="adminAnnForm" class="form-grid">
          <div class="form-group"><label>Title</label><input name="title" class="form-control" placeholder="Notice title" required /></div>
          <div class="form-group">
            <label>Audience</label>
            <select name="audience" class="form-control">
              <option value="all">Everyone</option>
              <option value="students">Students Only</option>
              <option value="teachers">Teachers Only</option>
            </select>
          </div>
          <div class="form-group" style="grid-column:1 / -1;"><label>Message</label><input name="message" class="form-control" placeholder="Announcement message..." required /></div>
          <div class="form-group"><button type="submit" class="btn btn-primary btn-full">Publish</button></div>
        </form>
      </div>
      <div class="card">
        <div class="card-header"><h3>Notice Board</h3></div>
        ${announcementsHtml(data.items, true)}
      </div>
    `;

    document.getElementById('adminAnnForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await apiFetch('/api/admin/announcements', {
          method: 'POST',
          body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())),
        });
        showFeedback('Announcement published');
        loadActiveTab();
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });

    container.querySelectorAll('.delete-ann-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        openConfirmModal('Are you sure you want to delete this announcement?', async () => {
          try {
            await apiFetch(`/api/admin/announcements/${btn.dataset.id}`, { method: 'DELETE' });
            showFeedback('Announcement deleted');
            loadActiveTab();
          } catch (err) {
            showFeedback(err.message, 'error');
          }
        });
      });
    });
  }
}

async function loadActiveTab() {
  try {
    if (state.user.role === 'student') await renderStudentTab();
    else if (state.user.role === 'teacher') await renderTeacherTab();
    else if (state.user.role === 'admin') await renderAdminTab();
    enhanceSelects(document.getElementById('viewContainer'));
  } catch (err) {
    showFeedback(err.message || 'Failed to load view', 'error');
  }
}

function enhanceSelects(root) {
  if (!root) return;
  const chevronSvg = '<svg class="custom-select-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"/></svg>';
  const checkSvg = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>';

  root.querySelectorAll('select.form-control').forEach((select) => {
    if (select.dataset.enhanced === '1') return;
    select.dataset.enhanced = '1';

    const wrapper = document.createElement('div');
    wrapper.className = select.classList.contains('filter-select')
      ? 'custom-select filter-select'
      : 'custom-select';
    select.parentNode.insertBefore(wrapper, select);
    wrapper.appendChild(select);
    select.classList.add('custom-select-native');

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'custom-select-trigger';

    const labelSpan = document.createElement('span');
    labelSpan.className = 'custom-select-label';
    trigger.appendChild(labelSpan);
    trigger.insertAdjacentHTML('beforeend', chevronSvg);

    const menu = document.createElement('div');
    menu.className = 'custom-select-menu';

    function syncOptions() {
      const selectedOpt = select.options[select.selectedIndex];
      labelSpan.textContent = selectedOpt ? selectedOpt.textContent : 'Select...';
      menu.innerHTML = '';

      Array.from(select.options).forEach((opt) => {
        const item = document.createElement('button');
        item.type = 'button';
        const isSelected = opt.value === select.value;
        item.className = `custom-select-option${isSelected ? ' selected' : ''}`;
        item.innerHTML = `<span>${escapeHtml(opt.textContent)}</span>${isSelected ? checkSvg : ''}`;
        item.addEventListener('click', (e) => {
          e.stopPropagation();
          select.value = opt.value;
          select.dispatchEvent(new Event('change', { bubbles: true }));
          syncOptions();
          wrapper.classList.remove('open');
        });
        menu.appendChild(item);
      });
    }

    syncOptions();
    wrapper.appendChild(trigger);
    wrapper.appendChild(menu);

    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const wasOpen = wrapper.classList.contains('open');
      document.querySelectorAll('.custom-select.open').forEach((el) => el.classList.remove('open'));
      if (!wasOpen) {
        const rect = trigger.getBoundingClientRect();
        const menuWidth = Math.min(Math.max(rect.width, 170), window.innerWidth - 24);
        const clampedLeft = Math.max(12, Math.min(rect.left, window.innerWidth - menuWidth - 12));
        menu.style.top = `${rect.bottom + 6}px`;
        menu.style.left = `${clampedLeft}px`;
        menu.style.width = `${menuWidth}px`;
        wrapper.classList.add('open');
      }
    });
  });
}

function closeAllSelects() {
  document.querySelectorAll('.custom-select.open').forEach((el) => el.classList.remove('open'));
}

document.addEventListener('click', closeAllSelects);
document.addEventListener('scroll', closeAllSelects, true);

document.addEventListener('DOMContentLoaded', async () => {
  try {
    const [meData, schoolData] = await Promise.all([
      apiFetch('/api/auth/me'),
      apiFetch('/api/school'),
    ]);
    state.user = meData.user;
    state.school = schoolData.school;
    applySchoolBranding();

    document.getElementById('userName').textContent = state.user.name;
    document.getElementById('userRoleBadge').textContent = state.user.role;
    document.getElementById('userAvatar').textContent = getInitials(state.user.name);
    const modeBadge = document.getElementById('modeBadge');
    if (modeBadge && meData.mode === 'demo') {
      modeBadge.style.display = 'inline-flex';
    }

    renderSidebar();
    await loadActiveTab();
  } catch {
    window.location.href = '/';
    return;
  }

  document.getElementById('logoutBtn').addEventListener('click', async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      window.location.href = '/';
    }
  });

  const mobileMenuBtn = document.getElementById('mobileMenuBtn');
  const sidebar = document.getElementById('sidebar');
  const backdrop = document.getElementById('sidebarBackdrop');

  if (mobileMenuBtn && sidebar && backdrop) {
    mobileMenuBtn.addEventListener('click', () => {
      sidebar.classList.toggle('open');
      backdrop.classList.toggle('show');
    });
    backdrop.addEventListener('click', () => {
      sidebar.classList.remove('open');
      backdrop.classList.remove('show');
    });
  }

  document.getElementById('closeAppModal')?.addEventListener('click', closeModal);
  document.getElementById('appModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'appModal') closeModal();
  });
});
