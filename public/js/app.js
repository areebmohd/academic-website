const state = {
  user: null,
  config: null,
  activeTab: 'overview',
  ttView: 'grid',
  feeSubTab: 'records',
};

function hasPerm(action) {
  return Boolean(state.user && Array.isArray(state.user.permissions) && state.user.permissions.includes(action));
}

function L(key, fallback) {
  return (state.config && state.config.labels && state.config.labels[key]) || fallback || key;
}

function getInitials(name) {
  return String(name || 'U')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');
}

function showFeedback(message, type = 'success') {
  const container = document.getElementById('toastContainer');
  if (!container) return;
  const toast = document.createElement('div');
  toast.className = `toast ${type === 'error' ? 'toast-error' : 'toast-success'}`;
  const icon = type === 'error'
    ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>'
    : '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#10b981" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>';
  toast.innerHTML = `${icon}<span>${escapeHtml(message)}</span>`;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 0.2s ease';
    setTimeout(() => toast.remove(), 220);
  }, 3400);
}

async function refreshNotifications() {
  const wrap = document.getElementById('notifWrap');
  const countEl = document.getElementById('notifCount');
  const popEl = document.getElementById('notifPopover');
  if (!wrap || !countEl || !popEl) return;

  if (!isModuleOn('notices') || !hasPerm('notices:read')) {
    wrap.style.display = 'none';
    return;
  }
  wrap.style.display = 'block';
  try {
    const res = await apiRequest('/api/notices?limit=5');
    const unread = Number(res.unreadCount || 0);
    countEl.textContent = unread > 99 ? '99+' : String(unread);
    countEl.classList.toggle('show', unread > 0);

    const items = res.items || [];
    popEl.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <strong style="font-size:13.5px;">Notices</strong>
        <button type="button" id="popViewAllNotices" class="btn btn-secondary btn-sm">View All</button>
      </div>
      ${
        items.length
          ? items
              .map(
                (n) => `
              <div style="padding:8px 10px;border-radius:8px;background:${n.is_read ? '#f8fafc' : '#eff6ff'};margin-bottom:6px;border:1px solid var(--border);">
                <div style="font-size:13px;font-weight:600;color:var(--text);">${escapeHtml(n.title)}</div>
                <div style="font-size:12px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(n.message)}</div>
              </div>`
              )
              .join('')
          : '<div style="font-size:13px;color:var(--muted);padding:10px 0;">No notices yet.</div>'
      }
    `;
    document.getElementById('popViewAllNotices')?.addEventListener('click', () => {
      popEl.classList.remove('show');
      state.activeTab = 'notices';
      renderSidebar();
      loadActiveTab();
    });
  } catch {
    // Ignore bell fetch failure
  }
}

function setHeader(title, subtitle) {
  document.getElementById('pageTitle').textContent = title;
  document.getElementById('pageSubtitle').textContent = subtitle;
}

function renderAvatarEl(el, user) {
  if (!el) return;
  if (user && user.avatar_path) {
    el.innerHTML = `<img src="${escapeHtml(user.avatar_path)}" alt="${escapeHtml(user.name || 'User')}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;display:block;" />`;
    el.style.overflow = 'hidden';
    el.style.background = 'transparent';
  } else {
    el.textContent = getInitials(user?.name || 'User');
    el.style.background = '';
  }
}

function avatarBadgeHtml(user, size = 30) {
  if (user && user.avatar_path) {
    return `<img src="${escapeHtml(user.avatar_path)}" alt="${escapeHtml(user.name || 'User')}" style="width:${size}px;height:${size}px;border-radius:50%;object-fit:cover;flex-shrink:0;border:1px solid var(--border);" />`;
  }
  return `<span style="width:${size}px;height:${size}px;border-radius:50%;background:linear-gradient(135deg,#2563eb,#1d4ed8);color:#fff;font-size:${Math.round(size * 0.38)}px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;">${escapeHtml(getInitials(user?.name || 'U'))}</span>`;
}

function applyBranding() {
  if (!state.config) return;
  const c = state.config;
  document.title = `${c.instituteName} | Dashboard`;
  const logoEl = document.getElementById('schoolBrandLogo');
  if (logoEl) {
    if (c.logoPath) {
      logoEl.innerHTML = `<img src="${escapeHtml(c.logoPath)}" alt="${escapeHtml(c.shortCode || 'Logo')}" style="width:100%;height:100%;object-fit:cover;border-radius:10px;display:block;" />`;
      logoEl.style.background = 'transparent';
      logoEl.style.overflow = 'hidden';
    } else {
      logoEl.textContent = c.shortCode || 'MI';
    }
  }
  document.getElementById('schoolBrandName').textContent = c.instituteName;
  document.getElementById('schoolBrandSession').textContent = `${L('session', 'Session')} ${c.academicSession}`;
  const instBadge = document.getElementById('instituteTypeBadge');
  if (instBadge) instBadge.textContent = c.instituteType;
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
  enhanceFileInputs(bodyEl);
  enhancePasswordInputs(bodyEl);
  enhanceDateInputs(bodyEl);
  modal.classList.add('show');
}

function closeModal() {
  if (window._quizTimer) {
    clearInterval(window._quizTimer);
    window._quizTimer = null;
  }
  document.getElementById('appModal')?.classList.remove('show');
}

function openInfoModal(title, fields) {
  const html = `
    <div class="profile-grid">
      ${fields
        .map(
          (f) => `
          <div class="profile-field">
            <span>${escapeHtml(f.label)}</span>
            <strong>${escapeHtml(f.value || 'N/A')}</strong>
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
      <button type="button" id="confirmActionBtn" class="btn btn-danger">Yes, Confirm</button>
    </div>
  `;
  openModal('Confirm Action', html);
  document.getElementById('confirmCancelBtn')?.addEventListener('click', closeModal);
  document.getElementById('confirmActionBtn')?.addEventListener('click', async () => {
    closeModal();
    await onConfirm();
  });
}

function enhanceTableSortAndPaging(table, pageSize = 15) {
  if (!table || table.dataset.tableEnhanced === '1') return;
  if (table.closest('#bulkAttList')) return;
  const tbody = table.querySelector('tbody');
  const headers = Array.from(table.querySelectorAll('thead th'));
  if (!tbody || headers.length === 0) return;
  table.dataset.tableEnhanced = '1';

  const wrap = table.closest('.table-wrap');
  let pagerEl = null;
  let currentPage = 1;
  let sortCol = -1;
  let sortDir = 1;

  const getRows = () => Array.from(tbody.querySelectorAll('tr')).filter((r) => !r.querySelector('.empty-state'));

  const renderPage = () => {
    const allRows = getRows();
    const visible = allRows.filter((r) => r.dataset.filteredOut !== '1');
    allRows.forEach((r) => {
      if (r.dataset.filteredOut === '1') r.style.display = 'none';
    });

    const totalPages = Math.max(1, Math.ceil(visible.length / pageSize));
    if (currentPage > totalPages) currentPage = totalPages;
    const start = (currentPage - 1) * pageSize;
    const end = start + pageSize;

    visible.forEach((r, idx) => {
      r.style.display = idx >= start && idx < end ? '' : 'none';
    });

    if (pagerEl) {
      pagerEl.remove();
      pagerEl = null;
    }

    if (visible.length > pageSize && wrap && wrap.parentNode) {
      pagerEl = document.createElement('div');
      pagerEl.className = 'table-pagination';
      pagerEl.innerHTML = `
        <span>Showing ${start + 1} to ${Math.min(end, visible.length)} of ${visible.length}</span>
        <div style="display:flex;gap:6px;align-items:center;">
          <button type="button" class="btn btn-secondary btn-sm" data-pg="-1" ${currentPage <= 1 ? 'disabled' : ''}>Prev</button>
          <span style="font-weight:600;color:var(--text);">Page ${currentPage} of ${totalPages}</span>
          <button type="button" class="btn btn-secondary btn-sm" data-pg="1" ${currentPage >= totalPages ? 'disabled' : ''}>Next</button>
        </div>
      `;
      pagerEl.querySelectorAll('[data-pg]').forEach((b) => {
        b.addEventListener('click', () => {
          currentPage += Number(b.dataset.pg);
          renderPage();
        });
      });
      wrap.parentNode.insertBefore(pagerEl, wrap.nextSibling);
    }
  };

  headers.forEach((th, colIdx) => {
    const label = th.textContent.trim().toLowerCase();
    if (!label || label === 'action' || label === 'actions') return;
    th.classList.add('sortable');
    th.addEventListener('click', () => {
      if (sortCol === colIdx) sortDir = -sortDir;
      else {
        sortCol = colIdx;
        sortDir = 1;
      }
      headers.forEach((h) => h.querySelector('.sort-ind')?.remove());
      th.insertAdjacentHTML('beforeend', `<span class="sort-ind">${sortDir === 1 ? '▲' : '▼'}</span>`);

      const rows = getRows();
      rows.sort((a, b) => {
        const av = (a.children[colIdx]?.textContent || '').trim();
        const bv = (b.children[colIdx]?.textContent || '').trim();
        const an = Number(av.replace(/[^0-9.-]/g, ''));
        const bn = Number(bv.replace(/[^0-9.-]/g, ''));
        if (av !== '' && bv !== '' && !Number.isNaN(an) && !Number.isNaN(bn) && /^\d/.test(av) && /^\d/.test(bv)) {
          return (an - bn) * sortDir;
        }
        return av.localeCompare(bv, undefined, { numeric: true, sensitivity: 'base' }) * sortDir;
      });
      rows.forEach((r) => tbody.appendChild(r));
      currentPage = 1;
      renderPage();
    });
  });

  table._refreshPaging = () => {
    currentPage = 1;
    renderPage();
  };
  renderPage();
}

function enhanceAllTables(root) {
  if (!root) return;
  root.querySelectorAll('table').forEach((t) => enhanceTableSortAndPaging(t));
}

function attachTableFilter(tableId, searchInputId, filterSelects = []) {
  const table = document.getElementById(tableId);
  const searchEl = document.getElementById(searchInputId);
  if (!table) return;
  enhanceTableSortAndPaging(table);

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
      const matchesDropdowns = activeFilters.every((f) => (row.dataset[f.attr] || '').toLowerCase() === f.value);
      row.dataset.filteredOut = matchesSearch && matchesDropdowns ? '0' : '1';
      row.style.display = matchesSearch && matchesDropdowns ? '' : 'none';
    });
    table._refreshPaging?.();
  }

  if (searchEl) searchEl.addEventListener('input', applyFilter);
  filterSelects.forEach((f) => {
    const el = document.getElementById(f.id);
    if (el) el.addEventListener('change', applyFilter);
  });
}

const ICONS = {
  overview: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
  users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  groups: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
  timetable: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
  attendance: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>',
  notices: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>',
  assignments: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/></svg>',
  quizzes: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="M9 14l2 2 4-4"/></svg>',
  results: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>',
  fees: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>',
  certificates: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="6"/><path d="M15.477 12.89L17 22l-5-3-5 3 1.523-9.11"/></svg>',
  documents: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><polyline points="13 2 13 9 20 9"/></svg>',
  reports: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>',
  account: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg>',
  settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.86 1 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
};

function isModuleOn(modKey) {
  return Boolean(state.config && state.config.modules && state.config.modules[modKey]);
}

function getSidebarTabs() {
  const tabs = [{ id: 'overview', label: 'Overview', icon: 'overview' }];

  if (hasPerm('groups:read')) {
    tabs.push({ id: 'groups', label: `${L('groupPlural', 'Groups')} & ${L('subjectPlural', 'Subjects')}`, icon: 'groups' });
  }
  if (hasPerm('users:read') || hasPerm('users:read_assigned')) {
    tabs.push({ id: 'students', label: 'Students', icon: 'users' });
  }
  if (hasPerm('users:manage')) {
    tabs.push({ id: 'users', label: 'Users & Staff', icon: 'users' });
  }
  if (hasPerm('timetable:read')) {
    tabs.push({ id: 'timetable', label: 'Timetable', icon: 'timetable' });
  }
  if (isModuleOn('attendance') && (hasPerm('attendance:mark') || hasPerm('attendance:read_all') || hasPerm('attendance:read_assigned') || hasPerm('attendance:read_own'))) {
    tabs.push({ id: 'attendance', label: 'Attendance', icon: 'attendance' });
  }
  if (isModuleOn('notices') && hasPerm('notices:read')) {
    tabs.push({ id: 'notices', label: 'Notices', icon: 'notices' });
  }
  if (isModuleOn('assignments') && (hasPerm('assignments:manage') || hasPerm('assignments:submit'))) {
    tabs.push({ id: 'assignments', label: 'Assignments', icon: 'assignments' });
  }
  if (isModuleOn('quizzes') && (hasPerm('quizzes:manage') || hasPerm('quizzes:attempt'))) {
    tabs.push({ id: 'quizzes', label: 'Quizzes', icon: 'quizzes' });
  }
  if (isModuleOn('results') && (hasPerm('results:manage') || hasPerm('results:manage_assigned') || hasPerm('results:read_own'))) {
    tabs.push({ id: 'results', label: 'Exams & Results', icon: 'results' });
  }
  if (isModuleOn('fees') && (hasPerm('fees:manage') || hasPerm('fees:read_all') || hasPerm('fees:read_own'))) {
    tabs.push({ id: 'fees', label: 'Fees & Receipts', icon: 'fees' });
  }
  if (isModuleOn('certificates') && (hasPerm('certificates:approve') || hasPerm('certificates:request') || hasPerm('certificates:read_own'))) {
    tabs.push({ id: 'certificates', label: 'Certificates', icon: 'certificates' });
  }
  if (isModuleOn('documents') && hasPerm('documents:read')) {
    tabs.push({ id: 'documents', label: 'Documents', icon: 'documents' });
  }
  if (hasPerm('reports:read')) {
    tabs.push({ id: 'reports', label: 'Reports & Audit', icon: 'reports' });
  }

  tabs.push({ id: 'account', label: 'My Account', icon: 'account' });
  if (hasPerm('settings:write')) {
    tabs.push({ id: 'settings', label: 'Institute Settings', icon: 'settings' });
  }
  return tabs;
}

function renderSidebar() {
  const navList = document.getElementById('navList');
  const tabs = getSidebarTabs();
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
      document.getElementById('sidebar')?.classList.remove('open');
      document.getElementById('sidebarBackdrop')?.classList.remove('show');
      renderSidebar();
      loadActiveTab();
    });
  });
}

async function donutSvg(pct, label) {
  const r = 38;
  const circ = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
  const offset = circ - (clamped / 100) * circ;
  return `
    <div class="donut-wrap">
      <svg width="96" height="96" viewBox="0 0 96 96">
        <circle cx="48" cy="48" r="${r}" fill="none" stroke="#e2e8f0" stroke-width="10"/>
        <circle cx="48" cy="48" r="${r}" fill="none" stroke="#2563eb" stroke-width="10" stroke-linecap="round"
          stroke-dasharray="${circ}" stroke-dashoffset="${offset}" transform="rotate(-90 48 48)"/>
        <text x="48" y="53" text-anchor="middle" font-size="16" font-weight="800" fill="#0f172a">${clamped}%</text>
      </svg>
      <div>
        <div style="font-size:12px;font-weight:700;text-transform:uppercase;color:var(--muted);">${escapeHtml(label)}</div>
        <div style="font-size:13.5px;color:var(--text-secondary);margin-top:4px;">Live average across records</div>
      </div>
    </div>
  `;
}

async function renderOverview() {
  const c = state.config;
  setHeader(
    `${c.instituteName} Overview`,
    `${L('session', 'Session')} ${c.academicSession} | Grading ${c.grading.toUpperCase()}`
  );

  const [dashRes, ttRes] = await Promise.all([
    apiRequest('/api/reports/dashboard').catch(() => ({ scope: 'user', metrics: {} })),
    hasPerm('timetable:read') ? apiRequest('/api/timetable').catch(() => ({ items: [] })) : Promise.resolve({ items: [] }),
  ]);
  const dash = dashRes;
  const m = dash.metrics || {};

  const quickButtons = [];
  if (isModuleOn('attendance') && hasPerm('attendance:mark')) quickButtons.push({ tab: 'attendance', label: '+ Mark Attendance', cls: 'btn-primary' });
  if (hasPerm('users:manage')) quickButtons.push({ tab: 'students', label: '+ Enroll Student', cls: 'btn-secondary' });
  if (isModuleOn('fees') && hasPerm('fees:manage')) quickButtons.push({ tab: 'fees', label: '+ Record Fee Payment', cls: 'btn-secondary' });
  if (isModuleOn('notices') && (hasPerm('notices:manage') || hasPerm('notices:create'))) quickButtons.push({ tab: 'notices', label: '+ Publish Notice', cls: 'btn-secondary' });
  if (hasPerm('timetable:read')) quickButtons.push({ tab: 'timetable', label: 'View Timetable', cls: 'btn-secondary' });

  const quickHtml = quickButtons.length
    ? `<div class="quick-actions">${quickButtons.map((b) => `<button type="button" class="btn btn-sm ${b.cls} quick-nav-btn" data-tab="${b.tab}">${escapeHtml(b.label)}</button>`).join('')}</div>`
    : '';

  let statsHtml = '';
  if (dash.scope === 'admin') {
    statsHtml = `
      <div class="stat-card"><div class="stat-top"><span class="stat-label">Total Students</span></div><div class="stat-value">${m.totalStudents ?? 0}</div><div class="stat-sub"><div>Teachers ${m.totalTeachers ?? 0}</div><div>${escapeHtml(L('groupPlural', 'Groups'))} ${m.totalGroups ?? 0}</div></div></div>
      <div class="stat-card"><div class="stat-top"><span class="stat-label">Attendance Average</span></div><div class="stat-value">${m.attendanceAverage ?? 0}%</div><div class="stat-sub">Alert threshold ${c.lowAttendanceThreshold}%</div></div>
      <div class="stat-card"><div class="stat-top"><span class="stat-label">Fees Collected</span></div><div class="stat-value">INR ${(m.feesCollected ?? 0).toLocaleString('en-IN')}</div><div class="stat-sub">Due INR ${(m.feesDue ?? 0).toLocaleString('en-IN')}</div></div>
      <div class="stat-card"><div class="stat-top"><span class="stat-label">Certificates Issued</span></div><div class="stat-value">${m.totalCertificates ?? 0}</div><div class="stat-sub">Approved &amp; verifiable</div></div>
    `;
  } else if (dash.scope === 'teacher') {
    statsHtml = `
      <div class="stat-card"><div class="stat-top"><span class="stat-label">Assigned ${escapeHtml(L('groupPlural', 'Groups'))}</span></div><div class="stat-value">${m.assignedGroups ?? 0}</div></div>
      <div class="stat-card"><div class="stat-top"><span class="stat-label">Assigned Students</span></div><div class="stat-value">${m.assignedStudents ?? 0}</div></div>
      <div class="stat-card"><div class="stat-top"><span class="stat-label">Attendance Average</span></div><div class="stat-value">${m.attendanceAverage ?? 0}%</div></div>
    `;
  } else {
    statsHtml = `
      <div class="stat-card"><div class="stat-top"><span class="stat-label">My Attendance</span></div><div class="stat-value">${m.attendanceAverage ?? 0}%</div></div>
      <div class="stat-card"><div class="stat-top"><span class="stat-label">Fees Paid</span></div><div class="stat-value">INR ${(m.feesPaid ?? 0).toLocaleString('en-IN')}</div><div class="stat-sub">Due INR ${(m.feesDue ?? 0).toLocaleString('en-IN')}</div></div>
    `;
  }

  const todayName = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][new Date().getDay()];
  const todaySlots = (ttRes.items || []).filter((s) => s.day_of_week === todayName);
  const feeTotal = (m.feesCollected ?? m.feesPaid ?? 0) + (m.feesDue ?? 0);
  const feePct = feeTotal > 0 ? Math.round(((m.feesCollected ?? m.feesPaid ?? 0) / feeTotal) * 100) : 100;

  document.getElementById('viewContainer').innerHTML = `
    ${quickHtml}
    <div class="stats-grid">${statsHtml}</div>

    <div class="viz-grid">
      <div class="card">
        <div class="card-header"><h3>Attendance Health</h3></div>
        ${donutSvg(m.attendanceAverage ?? 0, 'Overall Attendance')}
      </div>
      <div class="card">
        <div class="card-header"><h3>${dash.scope === 'student' ? 'My Fee Progress' : 'Fee Collection Progress'}</h3></div>
        <div style="font-size:24px;font-weight:800;color:var(--text);margin-bottom:6px;">${feePct}% Collected</div>
        <div style="font-size:13px;color:var(--muted);">Pending balance INR ${(m.feesDue ?? 0).toLocaleString('en-IN')}</div>
        <div class="progress-track"><div class="progress-fill" style="width:${feePct}%"></div></div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h3>Today's Schedule (${escapeHtml(todayName)})</h3>
        <button type="button" class="btn btn-secondary btn-sm quick-nav-btn" data-tab="timetable">Full Timetable</button>
      </div>
      ${
        todaySlots.length
          ? `<div class="homework-grid">${todaySlots
              .map(
                (s) => `
              <div class="tt-slot-card">
                <strong>${escapeHtml(s.subject?.name || 'Subject')}</strong>
                <div style="color:var(--primary);font-weight:600;">${escapeHtml(s.period_time)}</div>
                <div style="color:var(--muted);font-size:12.5px;">
                  <div>${escapeHtml(s.group?.name || '')}</div>
                  ${s.teacher?.name ? `<div>${escapeHtml(s.teacher.name)}</div>` : ''}
                </div>
              </div>`
              )
              .join('')}</div>`
          : `<div class="empty-state">No classes scheduled for ${escapeHtml(todayName)}.</div>`
      }
    </div>
  `;

  document.querySelectorAll('.quick-nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeTab = btn.dataset.tab;
      renderSidebar();
      loadActiveTab();
    });
  });
}

async function renderGroupsTab() {
  const gLabel = L('group', 'Group');
  const gPlural = L('groupPlural', 'Groups');
  const sLabel = L('subject', 'Subject');
  const sPlural = L('subjectPlural', 'Subjects');
  const secLabel = L('section', 'Section');
  const canManage = hasPerm('groups:manage');

  setHeader(`${gPlural} & ${sPlural}`, `Manage ${gPlural.toLowerCase()}, ${sPlural.toLowerCase()}, and teacher assignments`);

  const [groupsRes, subjectsRes, usersRes] = await Promise.all([
    apiRequest('/api/groups?limit=100'),
    apiRequest('/api/subjects?limit=100'),
    hasPerm('users:read') ? apiRequest('/api/users?role=teacher&limit=100') : Promise.resolve({ items: [] }),
  ]);

  const groups = groupsRes.items || [];
  const subjects = subjectsRes.items || [];
  const teachers = usersRes.items || [];

  const groupRows = groups
    .map((g) => {
      const subNames = (g.subjects || []).map((s) => s.name).join(', ') || 'N/A';
      const assignNames = (g.teacherAssignments || [])
        .map((a) => `${a.teacher?.name || '?'} (${a.subject?.name || '?'})`)
        .join(', ') || 'N/A';
      return `
        <tr>
          <td><strong>${escapeHtml(g.name)}</strong></td>
          <td>${escapeHtml(g.section || 'N/A')}</td>
          <td>${escapeHtml(g.academic_session)}</td>
          <td>${escapeHtml(subNames)}</td>
          <td>
            <div style="display:flex;gap:6px;">
              <button type="button" class="btn btn-secondary btn-sm grp-info-btn" data-id="${g.id}">Info</button>
              ${canManage ? `<button type="button" class="btn btn-secondary btn-sm grp-archive-btn" data-id="${g.id}">Archive</button>` : ''}
            </div>
          </td>
        </tr>`;
    })
    .join('');

  const subjectRows = subjects
    .map(
      (s) => `
      <tr>
        <td><strong>${escapeHtml(s.name)}</strong></td>
        <td>${escapeHtml(s.code || 'N/A')}</td>
        ${canManage ? `<td><button type="button" class="btn btn-danger btn-sm del-sub-btn" data-id="${s.id}">Delete</button></td>` : ''}
      </tr>`
    )
    .join('');

  const groupOpts = groups.map((g) => `<option value="${g.id}">${escapeHtml(g.name)} ${g.section ? `(${escapeHtml(g.section)})` : ''}</option>`).join('');
  const subOpts = subjects.map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('');
  const tchOpts = teachers.map((t) => `<option value="${t.id}">${escapeHtml(t.name)}</option>`).join('');

  const adminForms = canManage
    ? `
      <div class="card">
        <div class="card-header"><h3>Create ${escapeHtml(gLabel)}</h3></div>
        <form id="createGroupForm" class="form-grid">
          <div class="form-group"><label>${escapeHtml(gLabel)} Name</label><input name="name" class="form-control" placeholder="e.g. ${escapeHtml(gLabel)} 1" required /></div>
          <div class="form-group"><label>${escapeHtml(secLabel)}</label><input name="section" class="form-control" placeholder="e.g. A" /></div>
          <div class="form-group"><label>${escapeHtml(L('session', 'Session'))}</label><input name="academic_session" class="form-control" value="${escapeHtml(state.config.academicSession)}" required /></div>
          <div class="form-group"><button type="submit" class="btn btn-primary btn-full">Create ${escapeHtml(gLabel)}</button></div>
        </form>
      </div>

      <div class="card">
        <div class="card-header"><h3>Create ${escapeHtml(sLabel)} &amp; Assign Teacher</h3></div>
        <form id="createSubjectForm" class="form-grid" style="margin-bottom:18px;">
          <div class="form-group"><label>${escapeHtml(sLabel)} Name</label><input name="name" class="form-control" placeholder="e.g. Mathematics" required /></div>
          <div class="form-group"><label>Code</label><input name="code" class="form-control" placeholder="e.g. MATH-101" /></div>
          <div class="form-group"><button type="submit" class="btn btn-primary btn-full">Add ${escapeHtml(sLabel)}</button></div>
        </form>
        <form id="assignTeacherForm" class="form-grid">
          <div class="form-group"><label>${escapeHtml(gLabel)}</label><select name="group_id" class="form-control" required>${groupOpts}</select></div>
          <div class="form-group"><label>${escapeHtml(sLabel)}</label><select name="subject_id" class="form-control" required>${subOpts}</select></div>
          <div class="form-group"><label>Teacher</label><select name="teacher_id" class="form-control" required>${tchOpts}</select></div>
          <div class="form-group"><button type="submit" class="btn btn-secondary btn-full">Assign Teacher</button></div>
        </form>
      </div>
    `
    : '';

  document.getElementById('viewContainer').innerHTML = `
    ${adminForms}
    <div class="card">
      <div class="card-header"><h3>Active ${escapeHtml(gPlural)}</h3></div>
      <div class="toolbar">
        <input id="grpSearch" class="form-control search-input" placeholder="Search ${escapeHtml(gLabel.toLowerCase())}, ${escapeHtml(secLabel.toLowerCase())}, ${escapeHtml(sLabel.toLowerCase())}..." />
      </div>
      <div class="table-wrap">
        <table id="grpTable">
          <thead><tr><th>${escapeHtml(gLabel)}</th><th>${escapeHtml(secLabel)}</th><th>${escapeHtml(L('session', 'Session'))}</th><th>${escapeHtml(sPlural)}</th><th>Action</th></tr></thead>
          <tbody>${groupRows || `<tr><td colspan="5" class="empty-state">No ${escapeHtml(gPlural.toLowerCase())} created yet.</td></tr>`}</tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <div class="card-header"><h3>All ${escapeHtml(sPlural)}</h3></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Name</th><th>Code</th>${canManage ? '<th>Action</th>' : ''}</tr></thead>
          <tbody>${subjectRows || `<tr><td colspan="${canManage ? 3 : 2}" class="empty-state">No ${escapeHtml(sPlural.toLowerCase())} created yet.</td></tr>`}</tbody>
        </table>
      </div>
    </div>
  `;

  attachTableFilter('grpTable', 'grpSearch');

  document.querySelectorAll('.grp-info-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const g = groups.find((x) => x.id === Number(btn.dataset.id));
      if (!g) return;
      const assigns = (g.teacherAssignments || []).map((a) => `${a.subject?.name} (${a.teacher?.name})`).join(', ');
      openInfoModal(`${gLabel} Details`, [
        { label: gLabel, value: g.name },
        { label: secLabel, value: g.section },
        { label: L('session', 'Session'), value: g.academic_session },
        { label: sPlural, value: (g.subjects || []).map((s) => s.name).join(', ') },
        { label: 'Teacher Assignments', value: assigns },
      ]);
    });
  });

  if (canManage) {
    document.getElementById('createGroupForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await apiRequest('/api/groups', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
        showFeedback(`${gLabel} created`);
        loadActiveTab();
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });

    document.getElementById('createSubjectForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await apiRequest('/api/subjects', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
        showFeedback(`${sLabel} created`);
        loadActiveTab();
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });

    document.getElementById('assignTeacherForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const fd = Object.fromEntries(new FormData(e.target).entries());
        await apiRequest(`/api/groups/${fd.group_id}/assign-teacher`, {
          method: 'POST',
          body: JSON.stringify({ teacher_id: fd.teacher_id, subject_id: fd.subject_id }),
        });
        showFeedback('Teacher assigned successfully');
        loadActiveTab();
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });

    document.querySelectorAll('.grp-archive-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        openConfirmModal(`Archive this ${gLabel.toLowerCase()}?`, async () => {
          try {
            await apiRequest(`/api/groups/${btn.dataset.id}`, { method: 'PUT', body: JSON.stringify({ is_archived: true }) });
            showFeedback(`${gLabel} archived`);
            loadActiveTab();
          } catch (err) {
            showFeedback(err.message, 'error');
          }
        });
      });
    });

    document.querySelectorAll('.del-sub-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        openConfirmModal(`Delete this ${sLabel.toLowerCase()}?`, async () => {
          try {
            await apiRequest(`/api/subjects/${btn.dataset.id}`, { method: 'DELETE' });
            showFeedback(`${sLabel} deleted`);
            loadActiveTab();
          } catch (err) {
            showFeedback(err.message, 'error');
          }
        });
      });
    });
  }
}

async function renderStudentsTab() {
  const gLabel = L('group', 'Group');
  const rollLabel = L('rollLabel', 'Roll Number');
  const guardLabel = L('guardianLabel', 'Guardian');
  const showParent = state.config.parentContact;
  const canManage = hasPerm('users:manage');

  setHeader('Students', canManage ? `Enroll, import, promote, or transfer students` : `Students enrolled in your assigned ${L('groupPlural', 'groups').toLowerCase()}`);

  const [studentsRes, groupsRes] = await Promise.all([
    apiRequest('/api/users/students?limit=100'),
    apiRequest('/api/groups?limit=100'),
  ]);

  const students = studentsRes.items || [];
  const groups = groupsRes.items || [];
  const groupOpts = groups.map((g) => `<option value="${g.id}">${escapeHtml(g.name)} ${g.section ? `(${escapeHtml(g.section)})` : ''}</option>`).join('');

  const rows = students
    .map((s) => {
      const activeEnr = (s.enrollments || [])[0];
      const grpText = activeEnr?.group ? `${activeEnr.group.name}${activeEnr.group.section ? ` - ${activeEnr.group.section}` : ''}` : 'Unassigned';
      return `
        <tr data-group="${escapeHtml(activeEnr?.group_id || '')}">
          <td><div style="display:flex;align-items:center;gap:10px;">${avatarBadgeHtml(s.user)}<strong>${escapeHtml(s.user?.name)}</strong></div></td>
          <td>${escapeHtml(s.roll_number)}</td>
          <td>${escapeHtml(grpText)}</td>
          <td><span class="badge ${s.user?.is_active ? 'badge-success' : 'badge-danger'}">${s.user?.is_active ? 'Active' : 'Disabled'}</span></td>
          <td>
            <div style="display:flex;gap:6px;">
              <button type="button" class="btn btn-secondary btn-sm stu-info-btn" data-id="${s.id}">Info</button>
              ${canManage ? `<button type="button" class="btn btn-secondary btn-sm stu-photo-btn" data-uid="${s.user?.id}" data-name="${escapeHtml(s.user?.name)}">Photo</button>` : ''}
              ${canManage ? `<button type="button" class="btn btn-secondary btn-sm stu-move-btn" data-id="${s.id}">Promote / Transfer</button>` : ''}
            </div>
          </td>
        </tr>`;
    })
    .join('');

  const adminCards = canManage
    ? `
      <div class="card">
        <div class="card-header">
          <h3>Enroll New Student</h3>
          <button type="button" id="openCsvImportBtn" class="btn btn-secondary btn-sm">Bulk CSV Import</button>
        </div>
        <form id="enrollStudentForm" class="form-grid">
          <div class="form-group"><label>Full Name</label><input name="name" class="form-control" required /></div>
          <div class="form-group"><label>Email</label><input name="email" type="email" class="form-control" required /></div>
          <div class="form-group"><label>Phone</label><input name="phone" class="form-control" /></div>
          <div class="form-group"><label>Password</label><input name="password" type="password" class="form-control" minlength="6" required /></div>
          <div class="form-group"><label>${escapeHtml(rollLabel)}</label><input name="roll_number" class="form-control" required /></div>
          <div class="form-group"><label>${escapeHtml(gLabel)}</label><select name="group_id" class="form-control"><option value="">Select ${escapeHtml(gLabel)}</option>${groupOpts}</select></div>
          ${showParent ? `<div class="form-group"><label>${escapeHtml(guardLabel)} Name</label><input name="guardian_name" class="form-control" /></div>` : ''}
          ${showParent ? `<div class="form-group"><label>${escapeHtml(guardLabel)} Phone</label><input name="guardian_phone" class="form-control" /></div>` : ''}
          <div class="form-group"><button type="submit" class="btn btn-primary btn-full">Enroll Student</button></div>
        </form>
      </div>
    `
    : '';

  document.getElementById('viewContainer').innerHTML = `
    ${adminCards}
    <div class="card">
      <div class="card-header"><h3>Enrolled Students</h3></div>
      <div class="toolbar">
        <input id="stuSearch" class="form-control search-input" placeholder="Search name or ${escapeHtml(rollLabel.toLowerCase())}..." />
        <select id="stuGroupFilter" class="form-control filter-select">
          <option value="">All ${escapeHtml(L('groupPlural', 'Groups'))}</option>
          ${groupOpts}
        </select>
      </div>
      <div class="table-wrap">
        <table id="stuTable">
          <thead><tr><th>Name</th><th>${escapeHtml(rollLabel)}</th><th>${escapeHtml(gLabel)}</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>${rows || '<tr><td colspan="5" class="empty-state">No students found.</td></tr>'}</tbody>
        </table>
      </div>
    </div>
  `;

  attachTableFilter('stuTable', 'stuSearch', [{ id: 'stuGroupFilter', attr: 'group' }]);

  document.querySelectorAll('.stu-photo-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const uid = btn.dataset.uid;
      const stuName = btn.dataset.name || 'Student';
      const sObj = students.find((x) => String(x.user?.id) === String(uid));
      openModal(
        `Photo | ${stuName}`,
        `
        <form id="stuPhotoForm" style="display:flex;flex-direction:column;gap:14px;">
          <div style="display:flex;align-items:center;gap:14px;">
            ${avatarBadgeHtml(sObj?.user, 56)}
            <div style="flex:1;">
              <input name="avatar" type="file" accept="image/png,image/jpeg,image/webp" class="form-control" required />
            </div>
          </div>
          <div class="modal-actions">
            <button type="button" id="cancelStuPhoto" class="btn btn-secondary">Cancel</button>
            <button type="submit" class="btn btn-primary">Upload Photo</button>
          </div>
        </form>
      `
      );
      document.getElementById('cancelStuPhoto')?.addEventListener('click', closeModal);
      document.getElementById('stuPhotoForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          const resAv = await apiRequest(`/api/users/${uid}/avatar`, { method: 'POST', body: new FormData(e.target) });
          closeModal();
          showFeedback(resAv.message);
          loadActiveTab();
        } catch (err) {
          showFeedback(err.message, 'error');
        }
      });
    });
  });

  document.querySelectorAll('.stu-info-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const s = students.find((x) => x.id === Number(btn.dataset.id));
      if (!s) return;
      const activeEnr = (s.enrollments || [])[0];
      openInfoModal('Student Info', [
        { label: 'Full Name', value: s.user?.name },
        { label: rollLabel, value: s.roll_number },
        { label: gLabel, value: activeEnr?.group ? `${activeEnr.group.name} ${activeEnr.group.section || ''}` : 'Unassigned' },
        { label: 'Email', value: s.user?.email },
        { label: 'Phone', value: s.user?.phone },
        { label: 'DOB', value: s.dob },
        { label: 'Address', value: s.address },
        ...(showParent
          ? [
              { label: `${guardLabel} Name`, value: s.guardian_name },
              { label: `${guardLabel} Phone`, value: s.guardian_phone },
            ]
          : []),
      ]);
    });
  });

  if (canManage) {
    document.getElementById('enrollStudentForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const payload = Object.fromEntries(new FormData(e.target).entries());
        payload.roles = ['student'];
        if (!payload.group_id) delete payload.group_id;
        await apiRequest('/api/users', { method: 'POST', body: JSON.stringify(payload) });
        showFeedback('Student enrolled');
        loadActiveTab();
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });

    document.getElementById('openCsvImportBtn')?.addEventListener('click', () => {
      const csvModalHtml = `
        <p style="font-size:13px;color:var(--muted);margin-bottom:12px;">
          Paste CSV with header: <code>name,email,phone,roll_number,group_id,guardian_name,guardian_phone,password</code>
        </p>
        <form id="csvImportForm">
          <div class="form-group">
            <label>Default ${escapeHtml(gLabel)} (optional)</label>
            <select name="default_group_id" class="form-control"><option value="">None</option>${groupOpts}</select>
          </div>
          <div class="form-group">
            <label>CSV Data</label>
            <textarea name="csv" class="form-control" rows="6" placeholder="name,email,phone,roll_number,group_id,guardian_name,guardian_phone,password" required></textarea>
          </div>
          <div class="modal-actions">
            <button type="button" id="cancelCsvBtn" class="btn btn-secondary">Cancel</button>
            <button type="submit" class="btn btn-primary">Import Students</button>
          </div>
        </form>
      `;
      openModal('Bulk CSV Student Import', csvModalHtml, { wide: true });
      document.getElementById('cancelCsvBtn')?.addEventListener('click', closeModal);
      document.getElementById('csvImportForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          const fd = Object.fromEntries(new FormData(e.target).entries());
          if (!fd.default_group_id) delete fd.default_group_id;
          const res = await apiRequest('/api/users/students/import-csv', { method: 'POST', body: JSON.stringify(fd) });
          closeModal();
          showFeedback(res.message);
          loadActiveTab();
        } catch (err) {
          showFeedback(err.message, 'error');
        }
      });
    });

    document.querySelectorAll('.stu-move-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const s = students.find((x) => x.id === Number(btn.dataset.id));
        if (!s) return;
        const moveHtml = `
          <form id="moveStudentForm" class="form-grid">
            <div class="form-group">
              <label>Action</label>
              <select name="action" class="form-control">
                <option value="promote">Promote to Next ${escapeHtml(gLabel)}</option>
                <option value="transfer">Transfer to Another ${escapeHtml(gLabel)}</option>
              </select>
            </div>
            <div class="form-group">
              <label>Target ${escapeHtml(gLabel)}</label>
              <select name="target_group_id" class="form-control" required>${groupOpts}</select>
            </div>
            <div class="form-group">
              <label>${escapeHtml(L('session', 'Session'))}</label>
              <input name="academic_session" class="form-control" value="${escapeHtml(state.config.academicSession)}" />
            </div>
            <div class="form-group" style="grid-column:1 / -1;">
              <div class="modal-actions">
                <button type="button" id="cancelMoveBtn" class="btn btn-secondary">Cancel</button>
                <button type="submit" class="btn btn-primary">Confirm Move</button>
              </div>
            </div>
          </form>
        `;
        openModal('Promote / Transfer Student', moveHtml);
        document.getElementById('cancelMoveBtn')?.addEventListener('click', closeModal);
        document.getElementById('moveStudentForm')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          try {
            const fd = Object.fromEntries(new FormData(e.target).entries());
            const res = await apiRequest(`/api/users/students/${s.id}/${fd.action}`, {
              method: 'POST',
              body: JSON.stringify({ target_group_id: fd.target_group_id, academic_session: fd.academic_session }),
            });
            closeModal();
            showFeedback(res.message);
            loadActiveTab();
          } catch (err) {
            showFeedback(err.message, 'error');
          }
        });
      });
    });
  }
}

async function renderUsersTab() {
  setHeader('Users & Staff', 'Manage admins, teachers, multi-role accounts, and soft-deleted recovery');
  const res = await apiRequest('/api/users?limit=100&includeDeleted=true');
  const users = res.items || [];

  const rows = users
    .map((u) => {
      const isDeleted = Boolean(u.deleted_at);
      return `
        <tr data-role="${escapeHtml(u.roles.join(','))}">
          <td><div style="display:flex;align-items:center;gap:10px;">${avatarBadgeHtml(u)}<strong>${escapeHtml(u.name)}</strong></div></td>
          <td><span class="role-badge">${escapeHtml(u.roles.join(' + '))}</span></td>
          <td>${escapeHtml(u.email)}</td>
          <td>
            ${
              isDeleted
                ? '<span class="badge badge-danger">Deleted</span>'
                : `<span class="badge ${u.is_active ? 'badge-success' : 'badge-warning'}">${u.is_active ? 'Active' : 'Disabled'}</span>`
            }
          </td>
          <td>
            <div style="display:flex;gap:6px;">
              <button type="button" class="btn btn-secondary btn-sm usr-info-btn" data-id="${u.id}">Info</button>
              ${
                isDeleted
                  ? `<button type="button" class="btn btn-primary btn-sm usr-restore-btn" data-id="${u.id}">Restore</button>`
                  : `<button type="button" class="btn btn-secondary btn-sm usr-edit-btn" data-id="${u.id}">Edit</button>
                     ${u.id !== state.user.id ? `<button type="button" class="btn btn-danger btn-sm usr-del-btn" data-id="${u.id}">Delete</button>` : ''}`
              }
            </div>
          </td>
        </tr>`;
    })
    .join('');

  document.getElementById('viewContainer').innerHTML = `
    <div class="card">
      <div class="card-header"><h3>Create Staff / Multi-Role User</h3></div>
      <form id="createStaffForm" class="form-grid">
        <div class="form-group"><label>Full Name</label><input name="name" class="form-control" required /></div>
        <div class="form-group"><label>Email</label><input name="email" type="email" class="form-control" required /></div>
        <div class="form-group"><label>Phone</label><input name="phone" class="form-control" /></div>
        <div class="form-group"><label>Password</label><input name="password" type="password" class="form-control" minlength="6" required /></div>
        <div class="form-group" style="grid-column:1 / -1;">
          <label>Assign Roles (multi-role supported)</label>
          <div style="display:flex;gap:16px;flex-wrap:wrap;padding:6px 0;">
            <label style="display:flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" class="new-role-cb" value="teacher" checked /> Teacher</label>
            <label style="display:flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" class="new-role-cb" value="admin" /> Admin</label>
          </div>
        </div>
        <div class="form-group"><button type="submit" class="btn btn-primary btn-full">Create Account</button></div>
      </form>
    </div>

    <div class="card">
      <div class="card-header"><h3>All Accounts</h3></div>
      <div class="toolbar">
        <input id="usrSearch" class="form-control search-input" placeholder="Search name, email, role..." />
      </div>
      <div class="table-wrap">
        <table id="usrTable">
          <thead><tr><th>Name</th><th>Roles</th><th>Email</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>${rows || '<tr><td colspan="5" class="empty-state">No users found.</td></tr>'}</tbody>
        </table>
      </div>
    </div>
  `;

  attachTableFilter('usrTable', 'usrSearch');

  document.getElementById('createStaffForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const roles = Array.from(document.querySelectorAll('.new-role-cb:checked')).map((cb) => cb.value);
      if (roles.length === 0) return showFeedback('Select at least one role', 'error');
      const fd = Object.fromEntries(new FormData(e.target).entries());
      fd.roles = roles;
      await apiRequest('/api/users', { method: 'POST', body: JSON.stringify(fd) });
      showFeedback('Account created');
      loadActiveTab();
    } catch (err) {
      showFeedback(err.message, 'error');
    }
  });

  document.querySelectorAll('.usr-info-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const u = users.find((x) => x.id === Number(btn.dataset.id));
      if (!u) return;
      openInfoModal('Account Info', [
        { label: 'Full Name', value: u.name },
        { label: 'Email', value: u.email },
        { label: 'Phone', value: u.phone },
        { label: 'Roles', value: u.roles.join(', ') },
        { label: 'Status', value: u.deleted_at ? 'Soft Deleted' : u.is_active ? 'Active' : 'Disabled' },
      ]);
    });
  });

  document.querySelectorAll('.usr-edit-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const u = users.find((x) => x.id === Number(btn.dataset.id));
      if (!u) return;
      const isStudentAccount = u.roles.includes('student');
      const roleEditorHtml = isStudentAccount
        ? `<div class="form-group" style="grid-column:1 / -1;">
             <label>Role</label>
             <div><span class="badge badge-info">Student</span> <span style="font-size:12px;color:var(--muted);margin-left:6px;">Student accounts cannot be switched to Teacher or Admin</span></div>
           </div>`
        : `<div class="form-group" style="grid-column:1 / -1;">
             <label>Roles (Teacher / Admin)</label>
             <div style="display:flex;gap:16px;flex-wrap:wrap;">
               <label><input type="checkbox" class="edit-role-cb" value="admin" ${u.roles.includes('admin') ? 'checked' : ''} /> Admin</label>
               <label><input type="checkbox" class="edit-role-cb" value="teacher" ${u.roles.includes('teacher') ? 'checked' : ''} /> Teacher</label>
             </div>
           </div>`;
      const html = `
        <form id="editUserAvatarForm" style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;padding:12px;border-radius:12px;background:#f8fafc;border:1px solid var(--border);margin-bottom:16px;">
          ${avatarBadgeHtml(u, 48)}
          <div style="flex:0 1 280px;min-width:190px;">
            <input name="avatar" type="file" accept="image/png,image/jpeg,image/webp" class="form-control" required />
          </div>
          <button type="submit" class="btn btn-secondary btn-sm">Upload Photo</button>
        </form>
        <form id="editUsrForm" class="form-grid">
          <div class="form-group"><label>Name</label><input name="name" class="form-control" value="${escapeHtml(u.name)}" required /></div>
          <div class="form-group"><label>Email</label><input name="email" type="email" class="form-control" value="${escapeHtml(u.email)}" required /></div>
          <div class="form-group"><label>Phone</label><input name="phone" class="form-control" value="${escapeHtml(u.phone || '')}" /></div>
          <div class="form-group">
            <label>Account Status</label>
            <select name="is_active" class="form-control">
              <option value="true" ${u.is_active ? 'selected' : ''}>Active</option>
              <option value="false" ${!u.is_active ? 'selected' : ''}>Disabled</option>
            </select>
          </div>
          ${roleEditorHtml}
          <div class="form-group" style="grid-column:1 / -1;">
            <div class="modal-actions">
              <button type="button" id="cancelEditUsr" class="btn btn-secondary">Cancel</button>
              <button type="submit" class="btn btn-primary">Save</button>
            </div>
          </div>
        </form>
      `;
      openModal('Edit User', html, { wide: true });
      document.getElementById('editUserAvatarForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          const resUp = await apiRequest(`/api/users/${u.id}/avatar`, { method: 'POST', body: new FormData(e.target) });
          if (state.user && state.user.id === u.id) {
            state.user.avatar_path = resUp.avatar_path;
            renderAvatarEl(document.getElementById('userAvatar'), state.user);
          }
          closeModal();
          showFeedback(resUp.message);
          loadActiveTab();
        } catch (err) {
          showFeedback(err.message, 'error');
        }
      });
      document.getElementById('cancelEditUsr')?.addEventListener('click', closeModal);
      document.getElementById('editUsrForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          const roles = isStudentAccount
            ? ['student']
            : Array.from(document.querySelectorAll('.edit-role-cb:checked')).map((cb) => cb.value);
          if (roles.length === 0) return showFeedback('Select at least one role', 'error');
          const fd = Object.fromEntries(new FormData(e.target).entries());
          fd.is_active = fd.is_active === 'true';
          fd.roles = roles;
          await apiRequest(`/api/users/${u.id}`, { method: 'PUT', body: JSON.stringify(fd) });
          closeModal();
          showFeedback('User updated');
          loadActiveTab();
        } catch (err) {
          showFeedback(err.message, 'error');
        }
      });
    });
  });

  document.querySelectorAll('.usr-del-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      openConfirmModal('Soft-delete this account? (You can restore it later.)', async () => {
        try {
          await apiRequest(`/api/users/${btn.dataset.id}`, { method: 'DELETE' });
          showFeedback('Account soft-deleted');
          loadActiveTab();
        } catch (err) {
          showFeedback(err.message, 'error');
        }
      });
    });
  });

  document.querySelectorAll('.usr-restore-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await apiRequest(`/api/users/${btn.dataset.id}/restore`, { method: 'POST' });
        showFeedback('Account restored');
        loadActiveTab();
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });
  });
}

function parseTimePartToMinutes(timeStr) {
  const m = String(timeStr || '').trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) return 9999;
  let hr = Number(m[1]) % 12;
  const min = Number(m[2]);
  if (m[3].toUpperCase() === 'PM') hr += 12;
  return hr * 60 + min;
}

function toMinutes24(hr12, min, ampm) {
  let hr = Number(hr12) % 12;
  if (ampm === 'PM') hr += 12;
  return hr * 60 + Number(min);
}

async function renderTimetableTab() {
  const gLabel = L('group', 'Group');
  const sLabel = L('subject', 'Subject');
  const canManage = hasPerm('timetable:manage');
  setHeader('Timetable', `Weekly schedule for ${L('groupPlural', 'groups').toLowerCase()}`);

  const [ttRes, groupsRes, subjectsRes, usersRes] = await Promise.all([
    apiRequest('/api/timetable'),
    hasPerm('groups:read') ? apiRequest('/api/groups?limit=100') : Promise.resolve({ items: [] }),
    hasPerm('subjects:read') ? apiRequest('/api/subjects?limit=100') : Promise.resolve({ items: [] }),
    hasPerm('users:read') ? apiRequest('/api/users?role=teacher&limit=100') : Promise.resolve({ items: [] }),
  ]);

  const dayOrder = { Monday: 1, Tuesday: 2, Wednesday: 3, Thursday: 4, Friday: 5, Saturday: 6, Sunday: 7 };
  const slots = [...(ttRes.items || [])].sort((a, b) => {
    const dDiff = (dayOrder[a.day_of_week] || 9) - (dayOrder[b.day_of_week] || 9);
    if (dDiff !== 0) return dDiff;
    const aStart = String(a.period_time || '').split('-')[0];
    const bStart = String(b.period_time || '').split('-')[0];
    return parseTimePartToMinutes(aStart) - parseTimePartToMinutes(bStart);
  });

  const rows = slots
    .map((s) => {
      const parts = String(s.period_time || '').split(/\s*-\s*/);
      const startDisp = parts[0] || s.period_time || 'N/A';
      const endDisp = parts[1] || 'N/A';
      return `
      <tr data-day="${escapeHtml(s.day_of_week)}">
        <td>${escapeHtml(s.group?.name || 'N/A')} ${escapeHtml(s.group?.section || '')}</td>
        <td><strong>${escapeHtml(s.day_of_week)}</strong></td>
        <td><span class="badge badge-info">${escapeHtml(startDisp)}</span></td>
        <td><span class="badge badge-info">${escapeHtml(endDisp)}</span></td>
        <td>${escapeHtml(s.subject?.name || 'N/A')}</td>
        <td>${escapeHtml(s.teacher?.name || 'N/A')}</td>
        <td>${escapeHtml(s.room || 'N/A')}</td>
        ${canManage ? `<td><button type="button" class="btn btn-danger btn-sm del-tt-btn" data-id="${s.id}">Delete</button></td>` : ''}
      </tr>`;
    })
    .join('');

  const gOpts = (groupsRes.items || []).map((g) => `<option value="${g.id}">${escapeHtml(g.name)} ${g.section ? `(${escapeHtml(g.section)})` : ''}</option>`).join('');
  const sOpts = (subjectsRes.items || []).map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('');
  const tOpts = (usersRes.items || []).map((t) => `<option value="${t.id}">${escapeHtml(t.name)}</option>`).join('');

  const hourOpts = (sel) =>
    Array.from({ length: 12 }, (_, i) => {
      const v = String(i + 1).padStart(2, '0');
      return `<option value="${v}" ${v === sel ? 'selected' : ''}>${v}</option>`;
    }).join('');

  const minOpts = (sel) =>
    ['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55']
      .map((v) => `<option value="${v}" ${v === sel ? 'selected' : ''}>${v}</option>`)
      .join('');

  const addForm = canManage
    ? `
      <div class="card">
        <div class="card-header"><h3>Add Timetable Slot</h3></div>
        <form id="addTtForm" class="form-grid">
          <div class="form-group"><label>${escapeHtml(gLabel)}</label><select name="group_id" class="form-control" required>${gOpts}</select></div>
          <div class="form-group"><label>${escapeHtml(sLabel)}</label><select name="subject_id" class="form-control" required>${sOpts}</select></div>
          <div class="form-group"><label>Teacher</label><select name="teacher_id" class="form-control"><option value="">Optional</option>${tOpts}</select></div>
          <div class="form-group">
            <label>Day</label>
            <select name="day_of_week" class="form-control" required>
              <option value="Monday">Monday</option><option value="Tuesday">Tuesday</option>
              <option value="Wednesday">Wednesday</option><option value="Thursday">Thursday</option>
              <option value="Friday">Friday</option><option value="Saturday">Saturday</option>
            </select>
          </div>
          <div class="form-group">
            <label>Start Time</label>
            <div class="time-picker-row">
              <select id="ttStartHr" class="form-control">${hourOpts('09')}</select>
              <select id="ttStartMin" class="form-control">${minOpts('00')}</select>
              <select id="ttStartAmPm" class="form-control"><option value="AM" selected>AM</option><option value="PM">PM</option></select>
            </div>
          </div>
          <div class="form-group">
            <label>End Time</label>
            <div class="time-picker-row">
              <select id="ttEndHr" class="form-control">${hourOpts('09')}</select>
              <select id="ttEndMin" class="form-control">${minOpts('50')}</select>
              <select id="ttEndAmPm" class="form-control"><option value="AM" selected>AM</option><option value="PM">PM</option></select>
            </div>
          </div>
          <div class="form-group"><label>Room</label><input name="room" class="form-control" placeholder="Room 101" /></div>
          <div class="form-group"><button type="submit" class="btn btn-primary btn-full">Add Slot</button></div>
        </form>
      </div>
    `
    : '';

  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const gridHtml = `
    <div class="tt-grid">
      ${days
        .map((day) => {
          const daySlots = slots.filter((s) => s.day_of_week === day);
          const cards = daySlots.length
            ? daySlots
                .map((s) => {
                  const parts = String(s.period_time || '').split(/\s*-\s*/);
                  const timeStr = parts.length === 2 ? `${parts[0]} to ${parts[1]}` : s.period_time || 'N/A';
                  return `
                  <div class="tt-slot-card">
                    <div class="tt-slot-time">${escapeHtml(timeStr)}</div>
                    <div class="tt-slot-subj">${escapeHtml(s.subject?.name || 'N/A')}</div>
                    <div class="tt-slot-meta">
                      <div>${escapeHtml(s.group?.name || 'N/A')}${s.group?.section ? ` (${escapeHtml(s.group.section)})` : ''}</div>
                      <div>${escapeHtml(s.teacher?.name || 'No teacher')}</div>
                      ${s.room ? `<div>${escapeHtml(s.room)}</div>` : ''}
                    </div>
                    ${canManage ? `<button type="button" class="btn btn-danger btn-sm del-tt-btn" style="margin-top:6px;width:100%;" data-id="${s.id}">Delete</button>` : ''}
                  </div>`;
                })
                .join('')
            : '<div class="empty-state" style="padding:18px 8px;">No classes</div>';
          return `
            <div class="tt-day-col">
              <h4>${day}</h4>
              ${cards}
            </div>`;
        })
        .join('')}
    </div>
  `;

  const isGrid = state.ttView !== 'table';

  document.getElementById('viewContainer').innerHTML = `
    ${addForm}
    <div class="card">
      <div class="card-header">
        <h3>Timetable Schedule</h3>
        <div class="sub-tabs" style="margin-bottom:0;">
          <button type="button" class="sub-tab-btn ${isGrid ? 'active' : ''}" data-tt-view="grid">Weekly Grid</button>
          <button type="button" class="sub-tab-btn ${!isGrid ? 'active' : ''}" data-tt-view="table">Table View</button>
        </div>
      </div>
      <div id="ttGridWrap" style="display:${isGrid ? 'block' : 'none'};">${gridHtml}</div>
      <div id="ttTableWrap" style="display:${!isGrid ? 'block' : 'none'};">
        <div class="toolbar">
          <input id="ttSearch" class="form-control search-input" placeholder="Search ${escapeHtml(sLabel.toLowerCase())}, teacher, room..." />
          <select id="ttDay" class="form-control filter-select">
            <option value="">All Days</option>
            <option value="Monday">Monday</option><option value="Tuesday">Tuesday</option>
            <option value="Wednesday">Wednesday</option><option value="Thursday">Thursday</option>
            <option value="Friday">Friday</option><option value="Saturday">Saturday</option>
          </select>
        </div>
        <div class="table-wrap">
          <table id="ttTable">
            <thead><tr><th>${escapeHtml(gLabel)}</th><th>Day</th><th>Start Time</th><th>End Time</th><th>${escapeHtml(sLabel)}</th><th>Teacher</th><th>Room</th>${canManage ? '<th>Action</th>' : ''}</tr></thead>
            <tbody>${rows || `<tr><td colspan="${canManage ? 8 : 7}" class="empty-state">No timetable slots found.</td></tr>`}</tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  document.querySelectorAll('[data-tt-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.ttView = btn.dataset.ttView;
      document.querySelectorAll('[data-tt-view]').forEach((b) => b.classList.toggle('active', b === btn));
      const gWrap = document.getElementById('ttGridWrap');
      const tWrap = document.getElementById('ttTableWrap');
      if (gWrap) gWrap.style.display = state.ttView === 'grid' ? 'block' : 'none';
      if (tWrap) tWrap.style.display = state.ttView === 'table' ? 'block' : 'none';
    });
  });

  attachTableFilter('ttTable', 'ttSearch', [{ id: 'ttDay', attr: 'day' }]);

  if (canManage) {
    document.getElementById('addTtForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const sHr = document.getElementById('ttStartHr').value;
        const sMin = document.getElementById('ttStartMin').value;
        const sAp = document.getElementById('ttStartAmPm').value;
        const eHr = document.getElementById('ttEndHr').value;
        const eMin = document.getElementById('ttEndMin').value;
        const eAp = document.getElementById('ttEndAmPm').value;

        if (toMinutes24(eHr, eMin, eAp) <= toMinutes24(sHr, sMin, sAp)) {
          return showFeedback('End time must be after start time', 'error');
        }

        const fd = Object.fromEntries(new FormData(e.target).entries());
        fd.period_time = `${sHr}:${sMin} ${sAp} - ${eHr}:${eMin} ${eAp}`;
        if (!fd.teacher_id) delete fd.teacher_id;

        await apiRequest('/api/timetable', { method: 'POST', body: JSON.stringify(fd) });
        showFeedback('Timetable slot added');
        loadActiveTab();
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });

    document.querySelectorAll('.del-tt-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        openConfirmModal('Delete this timetable slot?', async () => {
          try {
            await apiRequest(`/api/timetable/${btn.dataset.id}`, { method: 'DELETE' });
            showFeedback('Timetable slot deleted');
            loadActiveTab();
          } catch (err) {
            showFeedback(err.message, 'error');
          }
        });
      });
    });
  }
}

async function renderAccount() {
  const res = await apiRequest('/api/profile');
  const p = res.profile;
  const stu = p.studentProfile;
  const isAdmin = hasPerm('users:manage');
  const docs = p.documents || [];

  setHeader('My Account & Profile', 'Manage your profile, documents, password, and active sessions');

  const docRows = docs
    .map(
      (d) => `
      <tr>
        <td><strong>${escapeHtml(d.title)}</strong></td>
        <td><span class="badge badge-info">${escapeHtml(d.doc_type)}</span></td>
        <td>
          <div style="display:flex;gap:6px;">
            <a class="btn btn-secondary btn-sm" href="${escapeHtml(d.file_path)}" target="_blank">View</a>
            <button type="button" class="btn btn-danger btn-sm del-doc-btn" data-id="${d.id}">Delete</button>
          </div>
        </td>
      </tr>`
    )
    .join('');

  document.getElementById('viewContainer').innerHTML = `
    <div class="card">
      <div class="card-header">
        <h3>Personal Profile</h3>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <span class="badge badge-info" style="text-transform:capitalize;">${escapeHtml(state.config.instituteType || 'Institute')}</span>
          <span class="badge badge-success" style="text-transform:capitalize;">${escapeHtml((state.user.roles || []).join(' + '))}</span>
        </div>
      </div>
      <form id="avatarUploadForm" style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;padding:14px;border-radius:12px;background:#f8fafc;border:1px solid var(--border);margin-bottom:18px;">
        ${avatarBadgeHtml(p, 56)}
        <div style="flex:0 1 320px;min-width:220px;">
          <label style="display:block;font-size:12.5px;font-weight:700;color:var(--text-secondary);margin-bottom:6px;">Account Profile Photo</label>
          <input name="avatar" type="file" accept="image/png,image/jpeg,image/webp" class="form-control" required />
        </div>
        <button type="submit" class="btn btn-secondary btn-sm" style="margin-top:20px;">Update Photo</button>
      </form>
      <form id="profileForm" class="form-grid">
        <div class="form-group"><label>Full Name</label><input name="name" class="form-control" value="${escapeHtml(p.name)}" required /></div>
        <div class="form-group"><label>Phone</label><input name="phone" class="form-control" value="${escapeHtml(p.phone || '')}" /></div>
        ${
          stu
            ? `
          <div class="form-group"><label>${escapeHtml(L('rollLabel', 'Roll Number'))}</label><input name="roll_number" class="form-control" value="${escapeHtml(stu.roll_number)}" ${isAdmin ? '' : 'disabled'} /></div>
          <div class="form-group"><label>Date of Birth</label><input name="dob" type="date" class="form-control" value="${escapeHtml(stu.dob || '')}" /></div>
          <div class="form-group"><label>Address</label><input name="address" class="form-control" value="${escapeHtml(stu.address || '')}" /></div>
          ${
            state.config.parentContact
              ? `
            <div class="form-group"><label>${escapeHtml(L('guardianLabel', 'Guardian'))} Name</label><input name="guardian_name" class="form-control" value="${escapeHtml(stu.guardian_name || '')}" /></div>
            <div class="form-group"><label>${escapeHtml(L('guardianLabel', 'Guardian'))} Phone</label><input name="guardian_phone" class="form-control" value="${escapeHtml(stu.guardian_phone || '')}" /></div>
          `
              : ''
          }
        `
            : ''
        }
        <div class="form-group"><button type="submit" class="btn btn-primary btn-full">Save Profile</button></div>
      </form>
    </div>

    <div class="card">
      <div class="card-header"><h3>Personal Documents (ID, Marksheet, Receipts)</h3></div>
      <form id="uploadDocForm" class="form-grid" style="margin-bottom:16px;">
        <div class="form-group"><label>Title</label><input name="title" class="form-control" placeholder="e.g. Student ID Card" required /></div>
        <div class="form-group">
          <label>Type</label>
          <select name="doc_type" class="form-control">
            <option value="id_proof">ID Proof</option>
            <option value="marksheet">Marksheet</option>
            <option value="receipt">Receipt</option>
            <option value="other">Other</option>
          </select>
        </div>
        <div class="form-group"><label>File (PDF/Image, max 5MB)</label><input name="document" type="file" accept=".pdf,image/*" class="form-control" required /></div>
        <div class="form-group"><button type="submit" class="btn btn-secondary btn-full">Upload</button></div>
      </form>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Title</th><th>Type</th><th>Action</th></tr></thead>
          <tbody>${docRows || '<tr><td colspan="3" class="empty-state">No documents uploaded yet.</td></tr>'}</tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <div class="card-header"><h3>Change Password &amp; Session Security</h3></div>
      <form id="changePasswordForm" class="form-grid" style="margin-bottom:16px;">
        <div class="form-group"><label>Current Password</label><input name="current_password" type="password" class="form-control" required /></div>
        <div class="form-group"><label>New Password (min 6 chars)</label><input name="new_password" type="password" class="form-control" minlength="6" required /></div>
        <div class="form-group"><button type="submit" class="btn btn-primary btn-full">Update Password</button></div>
      </form>
      <button type="button" id="logoutAllBtn" class="btn btn-danger">Log Out From All Sessions</button>
    </div>
  `;

  document.getElementById('avatarUploadForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const resAv = await apiRequest('/api/profile/avatar', { method: 'POST', body: new FormData(e.target) });
      state.user.avatar_path = resAv.avatar_path;
      renderAvatarEl(document.getElementById('userAvatar'), state.user);
      showFeedback(resAv.message);
      loadActiveTab();
    } catch (err) {
      showFeedback(err.message, 'error');
    }
  });

  document.getElementById('profileForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const payload = Object.fromEntries(new FormData(e.target).entries());
      if (!isAdmin) delete payload.roll_number;
      await apiRequest('/api/profile', { method: 'PUT', body: JSON.stringify(payload) });
      showFeedback('Profile updated');
      loadActiveTab();
    } catch (err) {
      showFeedback(err.message, 'error');
    }
  });

  document.getElementById('uploadDocForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/api/profile/documents', { method: 'POST', body: new FormData(e.target) });
      showFeedback('Document uploaded');
      loadActiveTab();
    } catch (err) {
      showFeedback(err.message, 'error');
    }
  });

  document.querySelectorAll('.del-doc-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      openConfirmModal('Delete this document?', async () => {
        try {
          await apiRequest(`/api/profile/documents/${btn.dataset.id}`, { method: 'DELETE' });
          showFeedback('Document deleted');
          loadActiveTab();
        } catch (err) {
          showFeedback(err.message, 'error');
        }
      });
    });
  });

  document.getElementById('changePasswordForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())),
      });
      e.target.reset();
      showFeedback('Password updated successfully');
    } catch (err) {
      showFeedback(err.message, 'error');
    }
  });

  document.getElementById('logoutAllBtn').addEventListener('click', async () => {
    try {
      await apiRequest('/api/auth/logout-all', { method: 'POST' });
      window.location.href = '/';
    } catch (err) {
      showFeedback(err.message, 'error');
    }
  });
}

function renderSettings() {
  const c = state.config;
  setHeader('Institute Settings', 'Manage labels, grading, academic session, and module feature flags');

  const moduleLabels = {
    attendance: 'Attendance Tracking',
    fees: 'Fees & PDF Receipts',
    results: 'Exams & Results',
    certificates: 'Certificates & QR Verify',
    notices: 'Notice Board',
    assignments: 'Assignments',
    quizzes: 'Quizzes',
    documents: 'Study Documents',
  };

  const modulesHtml = Object.entries(moduleLabels)
    .map(([key, label]) => {
      const checked = c.modules[key] ? 'checked' : '';
      return `
        <label class="toggle-row" for="modToggle_${key}">
          <strong>${escapeHtml(label)}</strong>
          <span class="toggle-switch">
            <input id="modToggle_${key}" type="checkbox" class="settings-mod-cb" data-mod="${key}" ${checked} />
            <span class="toggle-slider"></span>
          </span>
        </label>`;
    })
    .join('');

  document.getElementById('viewContainer').innerHTML = `
    <form id="settingsForm">
      <div class="card">
        <div class="card-header">
          <h3>Institute Details</h3>
          <span class="badge badge-info" style="text-transform:capitalize;">${escapeHtml(c.instituteType || 'Institute')}</span>
        </div>
        <div class="form-grid">
          <div class="form-group"><label>Institute Name</label><input name="instituteName" class="form-control" value="${escapeHtml(c.instituteName)}" required /></div>
          <div class="form-group"><label>Short Code</label><input name="shortCode" class="form-control" maxlength="8" value="${escapeHtml(c.shortCode)}" required /></div>
          <div class="form-group"><label>Academic Session</label><input name="academicSession" class="form-control" value="${escapeHtml(c.academicSession)}" required /></div>
          <div class="form-group">
            <label>Grading System</label>
            <select name="grading" class="form-control">
              <option value="percentage" ${c.grading === 'percentage' ? 'selected' : ''}>Percentage</option>
              <option value="letter" ${c.grading === 'letter' ? 'selected' : ''}>Letter Grade</option>
              <option value="cgpa" ${c.grading === 'cgpa' ? 'selected' : ''}>CGPA</option>
            </select>
          </div>
          <div class="form-group"><label>Low Attendance Threshold (%)</label><input name="lowAttendanceThreshold" type="number" class="form-control" value="${c.lowAttendanceThreshold}" min="1" max="100" required /></div>
          <div class="form-group"><label>Phone</label><input name="phone" class="form-control" value="${escapeHtml(c.phone || '')}" /></div>
          <div class="form-group"><label>Email</label><input name="email" type="email" class="form-control" value="${escapeHtml(c.email || '')}" /></div>
          <div class="form-group" style="grid-column:1 / -1;"><label>Address</label><input name="address" class="form-control" value="${escapeHtml(c.address || '')}" /></div>
          ${
            c.logoPath || c.signaturePath
              ? `<div class="form-group" style="grid-column:1 / -1;display:flex;gap:18px;flex-wrap:wrap;align-items:center;">
                  ${c.logoPath ? `<div><label>Institute Logo</label><img src="${escapeHtml(c.logoPath)}" alt="Institute Logo" style="height:56px;max-width:160px;object-fit:contain;border:1px solid var(--border);border-radius:10px;padding:4px;background:#fff;" /></div>` : ''}
                  ${c.signaturePath ? `<div><label>Authorized Signature</label><img src="${escapeHtml(c.signaturePath)}" alt="Signature" style="height:56px;max-width:180px;object-fit:contain;border:1px solid var(--border);border-radius:10px;padding:4px;background:#fff;" /></div>` : ''}
                </div>`
              : ''
          }
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h3>Custom UI Labels</h3></div>
        <div class="form-grid">
          <div class="form-group"><label>Group (Singular)</label><input id="setLblGroup" class="form-control" value="${escapeHtml(c.labels.group)}" required /></div>
          <div class="form-group"><label>Group (Plural)</label><input id="setLblGroupPlural" class="form-control" value="${escapeHtml(c.labels.groupPlural)}" required /></div>
          <div class="form-group"><label>Section Label</label><input id="setLblSection" class="form-control" value="${escapeHtml(c.labels.section)}" required /></div>
          <div class="form-group"><label>Subject / Course Label</label><input id="setLblSubject" class="form-control" value="${escapeHtml(c.labels.subject)}" required /></div>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h3>Working Days &amp; Holidays</h3></div>
        <div class="form-group">
          <label>Working Days</label>
          <div class="day-pills">
            ${['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
              .map((day) => {
                const on = (c.workingDays || []).includes(day) ? 'checked' : '';
                return `<label class="day-pill"><input type="checkbox" class="settings-day-cb" value="${day}" ${on} /><span>${day.slice(0, 3)}</span></label>`;
              })
              .join('')}
          </div>
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label>Holidays (comma separated YYYY-MM-DD)</label>
            <input id="setHolidays" class="form-control" value="${escapeHtml((c.holidays || []).join(', '))}" placeholder="2026-01-26, 2026-08-15" />
          </div>
          <div class="form-group">
            <label>Guardian Contact Fields</label>
            <label class="toggle-row" for="setParentContact">
              <span>Show Parent / Guardian fields</span>
              <span class="toggle-switch">
                <input id="setParentContact" type="checkbox" ${c.parentContact ? 'checked' : ''} />
                <span class="toggle-slider"></span>
              </span>
            </label>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h3>Enabled Modules (Feature Flags)</h3></div>
        <div class="profile-grid">${modulesHtml}</div>
      </div>

      <button type="submit" class="btn btn-primary">Save Settings</button>
    </form>
  `;

  document.getElementById('settingsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const fd = new FormData(e.target);
      const payload = Object.fromEntries(fd.entries());
      payload.labels = {
        ...state.config.labels,
        group: document.getElementById('setLblGroup').value.trim(),
        groupPlural: document.getElementById('setLblGroupPlural').value.trim(),
        section: document.getElementById('setLblSection').value.trim(),
        subject: document.getElementById('setLblSubject').value.trim(),
      };
      payload.modules = {};
      document.querySelectorAll('.settings-mod-cb').forEach((cb) => {
        payload.modules[cb.dataset.mod] = cb.checked;
      });
      payload.workingDays = Array.from(document.querySelectorAll('.settings-day-cb:checked')).map((cb) => cb.value);
      payload.holidays = (document.getElementById('setHolidays')?.value || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      payload.parentContact = Boolean(document.getElementById('setParentContact')?.checked);

      const res = await apiRequest('/api/settings', { method: 'PUT', body: JSON.stringify(payload) });
      state.config = res.config;
      applyBranding();
      renderSidebar();
      showFeedback('Institute settings saved');
      loadActiveTab();
    } catch (err) {
      showFeedback(err.message, 'error');
    }
  });
}

async function renderAttendanceTab() {
  const gLabel = L('group', 'Group');
  const sLabel = L('subject', 'Subject');
  const canMark = hasPerm('attendance:mark');
  const today = new Date().toISOString().slice(0, 10);

  setHeader('Attendance', `Track daily or ${sLabel.toLowerCase()}-wise attendance and low-attendance alerts`);

  const [attRes, reportRes, groupsRes, subjectsRes] = await Promise.all([
    apiRequest('/api/attendance?limit=100'),
    apiRequest('/api/attendance/report'),
    canMark ? apiRequest('/api/groups?limit=100') : Promise.resolve({ items: [] }),
    canMark ? apiRequest('/api/subjects?limit=100') : Promise.resolve({ items: [] }),
  ]);

  const groups = groupsRes.items || [];
  const subjects = subjectsRes.items || [];
  const groupOpts = groups.map((g) => `<option value="${g.id}">${escapeHtml(g.name)} ${g.section ? `(${escapeHtml(g.section)})` : ''}</option>`).join('');
  const subjectOpts = subjects.map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('');

  const markCard = canMark
    ? `
      <div class="card">
        <div class="card-header">
          <h3>Bulk Mark Attendance</h3>
          <span class="badge badge-info">Present / Absent / Late / Leave</span>
        </div>
        <div class="form-grid">
          <div class="form-group"><label>${escapeHtml(gLabel)}</label><select id="attGroupSelect" class="form-control">${groupOpts}</select></div>
          <div class="form-group"><label>${escapeHtml(sLabel)} (optional for daily)</label><select id="attSubjectSelect" class="form-control"><option value="">Daily (All)</option>${subjectOpts}</select></div>
          <div class="form-group"><label>Date</label><input id="attDateInput" type="date" class="form-control" value="${today}" /></div>
          <div class="form-group">
            <label>Email Alert</label>
            <label class="toggle-row" for="attNotifyAbsent">
              <span>Notify absent via email</span>
              <span class="toggle-switch">
                <input id="attNotifyAbsent" type="checkbox" />
                <span class="toggle-slider"></span>
              </span>
            </label>
          </div>
        </div>
        <div class="bulk-bar">
          <div class="bulk-bar-actions">
            <button type="button" id="bulkAllPresent" class="btn btn-secondary btn-sm">All Present</button>
            <button type="button" id="bulkAllAbsent" class="btn btn-secondary btn-sm">All Absent</button>
          </div>
          <button type="button" id="saveBulkAttBtn" class="btn btn-primary btn-sm">Save All Attendance</button>
        </div>
        <div id="bulkAttList" class="table-wrap"></div>
      </div>
    `
    : '';

  const reportRows = (reportRes.items || [])
    .map(
      (r) => `
      <tr>
        <td><strong>${escapeHtml(r.student_name)}</strong></td>
        <td>${escapeHtml(r.roll_number)}</td>
        <td>${escapeHtml(r.group_name || 'N/A')}</td>
        <td>${r.present} / ${r.total} (Late ${r.late}, Leave ${r.leave})</td>
        <td>
          <span class="badge ${r.lowAttendance ? 'badge-danger' : 'badge-success'}">
            ${r.percentage}% ${r.lowAttendance ? '(Low)' : ''}
          </span>
        </td>
      </tr>`
    )
    .join('');

  const logRows = (attRes.items || [])
    .map((r) => {
      const badgeCls =
        r.status === 'present' ? 'badge-success' : r.status === 'absent' ? 'badge-danger' : 'badge-warning';
      return `
        <tr data-status="${escapeHtml(r.status)}">
          <td>${escapeHtml(r.date)}</td>
          <td><strong>${escapeHtml(r.student?.user?.name || 'N/A')}</strong></td>
          <td>${escapeHtml(r.group?.name || 'N/A')}</td>
          <td>${escapeHtml(r.subject?.name || 'Daily')}</td>
          <td><span class="badge ${badgeCls}">${escapeHtml(r.status)}</span></td>
        </tr>`;
    })
    .join('');

  document.getElementById('viewContainer').innerHTML = `
    ${markCard}
    <div class="card">
      <div class="card-header">
        <h3>Attendance Summary Report</h3>
        <span class="badge badge-info">Alert below ${reportRes.threshold}%</span>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Student</th><th>${escapeHtml(L('rollLabel', 'Roll No'))}</th><th>${escapeHtml(gLabel)}</th><th>Breakdown</th><th>Percentage</th></tr></thead>
          <tbody>${reportRows || '<tr><td colspan="5" class="empty-state">No attendance records yet.</td></tr>'}</tbody>
        </table>
      </div>
    </div>
    <div class="card">
      <div class="card-header"><h3>Attendance Log</h3></div>
      <div class="toolbar">
        <input id="attLogSearch" class="form-control search-input" placeholder="Search student, date, ${escapeHtml(sLabel.toLowerCase())}..." />
        <select id="attLogStatus" class="form-control filter-select">
          <option value="">All Statuses</option>
          <option value="present">Present</option>
          <option value="absent">Absent</option>
          <option value="late">Late</option>
          <option value="leave">Leave</option>
        </select>
      </div>
      <div class="table-wrap">
        <table id="attLogTable">
          <thead><tr><th>Date</th><th>Student</th><th>${escapeHtml(gLabel)}</th><th>${escapeHtml(sLabel)}</th><th>Status</th></tr></thead>
          <tbody>${logRows || '<tr><td colspan="5" class="empty-state">No logs yet.</td></tr>'}</tbody>
        </table>
      </div>
    </div>
  `;

  attachTableFilter('attLogTable', 'attLogSearch', [{ id: 'attLogStatus', attr: 'status' }]);

  if (canMark) {
    const groupSel = document.getElementById('attGroupSelect');
    const listWrap = document.getElementById('bulkAttList');

    async function loadGroupStudents() {
      const gid = groupSel?.value;
      if (!gid) {
        listWrap.innerHTML = `<div class="empty-state">Create a ${escapeHtml(gLabel.toLowerCase())} and enroll students first.</div>`;
        return;
      }
      const stuRes = await apiRequest(`/api/users/students?group_id=${gid}&limit=100`);
      const students = stuRes.items || [];
      if (students.length === 0) {
        listWrap.innerHTML = `<div class="empty-state">No students enrolled in this ${escapeHtml(gLabel.toLowerCase())}.</div>`;
        return;
      }

      const statusChoices = [
        { val: 'present', label: 'Present' },
        { val: 'absent', label: 'Absent' },
        { val: 'late', label: 'Late' },
        { val: 'leave', label: 'Leave' },
      ];
      const checkIco = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><polyline points="20 6 9 17 4 12"/></svg>';

      listWrap.innerHTML = `
        <table>
          <thead><tr><th>Student</th><th>${escapeHtml(L('rollLabel', 'Roll No'))}</th><th>Status</th></tr></thead>
          <tbody>
            ${students
              .map(
                (s) => `
              <tr data-student-id="${s.id}" data-status="present">
                <td><div style="display:flex;align-items:center;gap:10px;">${avatarBadgeHtml(s.user)}<strong>${escapeHtml(s.user?.name)}</strong></div></td>
                <td>${escapeHtml(s.roll_number)}</td>
                <td>
                  <div class="att-status-group">
                    ${statusChoices
                      .map(
                        (opt) => `
                      <button type="button" class="att-opt-btn${opt.val === 'present' ? ' active' : ''}" data-val="${opt.val}">
                        ${opt.val === 'present' ? checkIco : ''}${opt.label}
                      </button>`
                      )
                      .join('')}
                  </div>
                </td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      `;

      const setRowStatus = (tr, val) => {
        tr.dataset.status = val;
        tr.querySelectorAll('.att-opt-btn').forEach((btn) => {
          const isAct = btn.dataset.val === val;
          btn.classList.toggle('active', isAct);
          const lbl = statusChoices.find((c) => c.val === btn.dataset.val)?.label || btn.dataset.val;
          btn.innerHTML = `${isAct ? checkIco : ''}${lbl}`;
        });
      };

      listWrap.querySelectorAll('.att-opt-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const tr = btn.closest('tr[data-student-id]');
          if (tr) setRowStatus(tr, btn.dataset.val);
        });
      });

      listWrap._setAllStatus = (val) => {
        listWrap.querySelectorAll('tr[data-student-id]').forEach((tr) => setRowStatus(tr, val));
      };
    }

    await loadGroupStudents();
    groupSel?.addEventListener('change', loadGroupStudents);

    document.getElementById('bulkAllPresent')?.addEventListener('click', () => {
      listWrap._setAllStatus?.('present');
    });

    document.getElementById('bulkAllAbsent')?.addEventListener('click', () => {
      listWrap._setAllStatus?.('absent');
    });

    document.getElementById('saveBulkAttBtn')?.addEventListener('click', async () => {
      const gid = Number(groupSel.value);
      const subVal = document.getElementById('attSubjectSelect').value;
      const dateVal = document.getElementById('attDateInput').value;
      const notifyAbsent = document.getElementById('attNotifyAbsent').checked;

      const entries = Array.from(listWrap.querySelectorAll('tr[data-student-id]')).map((tr) => ({
        student_id: Number(tr.dataset.studentId),
        status: tr.dataset.status || 'present',
      }));

      if (entries.length === 0) return showFeedback('No students to mark', 'error');

      try {
        const res = await apiRequest('/api/attendance/bulk', {
          method: 'POST',
          body: JSON.stringify({
            group_id: gid,
            subject_id: subVal ? Number(subVal) : null,
            date: dateVal,
            notify_absent: notifyAbsent,
            entries,
          }),
        });
        showFeedback(res.message);
        loadActiveTab();
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });
  }
}

async function renderNoticesTab() {
  const gLabel = L('group', 'Group');
  const canCreate = hasPerm('notices:manage') || hasPerm('notices:create');
  const canDelete = hasPerm('notices:manage');

  setHeader('Notices & Announcements', 'Targeted notice board with read/unread tracking & attachments');

  const [noticesRes, groupsRes] = await Promise.all([
    apiRequest('/api/notices?limit=50'),
    canCreate && hasPerm('groups:read') ? apiRequest('/api/groups?limit=100') : Promise.resolve({ items: [] }),
  ]);

  const notices = noticesRes.items || [];
  const groupOpts = (groupsRes.items || [])
    .map((g) => `<option value="${g.id}">${escapeHtml(g.name)} ${g.section ? `(${escapeHtml(g.section)})` : ''}</option>`)
    .join('');

  const createCard = canCreate
    ? `
      <div class="card">
        <div class="card-header"><h3>Publish Notice</h3></div>
        <form id="noticeForm" class="form-grid">
          <div class="form-group"><label>Title</label><input name="title" class="form-control" required /></div>
          <div class="form-group">
            <label>Target Audience</label>
            <select id="noticeTargetType" name="target_type" class="form-control">
              <option value="all">Everyone</option>
              <option value="group">Specific ${escapeHtml(gLabel)}</option>
            </select>
          </div>
          <div id="noticeGroupWrap" class="form-group" style="display:none;">
            <label>Select ${escapeHtml(gLabel)}</label>
            <select name="target_group_id" class="form-control">${groupOpts}</select>
          </div>
          <div class="form-group"><label>Attachment (PDF/Image, optional)</label><input name="attachment" type="file" accept=".pdf,image/*" class="form-control" /></div>
          <div class="form-group" style="grid-column:1 / -1;"><label>Message</label><textarea name="message" class="form-control" rows="3" required></textarea></div>
          <div class="form-group"><button type="submit" class="btn btn-primary btn-full">Publish Notice</button></div>
        </form>
      </div>
    `
    : '';

  const listHtml = notices.length
    ? `<div class="announcement-list">
        ${notices
          .map(
            (n) => `
          <div class="announcement-card">
            <div class="announcement-meta">
              <h4>${escapeHtml(n.title)} ${!n.is_read ? '<span class="badge badge-warning">Unread</span>' : ''}</h4>
              <div style="display:flex;gap:8px;align-items:center;">
                <span class="badge badge-info">${escapeHtml(n.targetGroup ? n.targetGroup.name : n.target_type)}</span>
                ${!n.is_read ? `<button type="button" class="btn btn-secondary btn-sm mark-read-btn" data-id="${n.id}">Mark Read</button>` : ''}
                ${canDelete ? `<button type="button" class="btn btn-danger btn-sm del-notice-btn" data-id="${n.id}">Delete</button>` : ''}
              </div>
            </div>
            <p>${escapeHtml(n.message)}</p>
            <div class="announcement-footer">
              <div>By ${escapeHtml(n.author?.name || 'Staff')}</div>
              <div>${escapeHtml(String(n.created_at || '').slice(0, 10))}</div>
              ${n.attachment_path ? `<div><a href="${escapeHtml(n.attachment_path)}" target="_blank">View Attachment</a></div>` : ''}
            </div>
          </div>`
          )
          .join('')}
      </div>`
    : '<div class="empty-state">No notices available.</div>';

  document.getElementById('viewContainer').innerHTML = `
    ${createCard}
    <div class="card">
      <div class="card-header">
        <h3>Notice Board</h3>
        <span class="badge badge-info">Unread ${noticesRes.unreadCount || 0}</span>
      </div>
      ${listHtml}
    </div>
  `;

  if (canCreate) {
    const targetSel = document.getElementById('noticeTargetType');
    const groupWrap = document.getElementById('noticeGroupWrap');
    targetSel?.addEventListener('change', () => {
      groupWrap.style.display = targetSel.value === 'group' ? 'block' : 'none';
    });

    document.getElementById('noticeForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await apiRequest('/api/notices', { method: 'POST', body: new FormData(e.target) });
        showFeedback('Notice published');
        refreshNotifications();
        loadActiveTab();
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });
  }

  document.querySelectorAll('.mark-read-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await apiRequest(`/api/notices/${btn.dataset.id}/read`, { method: 'POST' });
        refreshNotifications();
        loadActiveTab();
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });
  });

  document.querySelectorAll('.del-notice-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      openConfirmModal('Delete this notice?', async () => {
        try {
          await apiRequest(`/api/notices/${btn.dataset.id}`, { method: 'DELETE' });
          showFeedback('Notice deleted');
          refreshNotifications();
          loadActiveTab();
        } catch (err) {
          showFeedback(err.message, 'error');
        }
      });
    });
  });
}

async function renderAssignmentsTab() {
  const gLabel = L('group', 'Group');
  const sLabel = L('subject', 'Subject');
  const canManage = hasPerm('assignments:manage');
  setHeader('Assignments', canManage ? 'Create assignments and grade student submissions' : 'View and submit your assignments');

  const [listRes, groupsRes, subjectsRes] = await Promise.all([
    apiRequest('/api/assignments?limit=100'),
    canManage ? apiRequest('/api/groups?limit=100') : Promise.resolve({ items: [] }),
    canManage ? apiRequest('/api/subjects?limit=100') : Promise.resolve({ items: [] }),
  ]);

  const items = listRes.items || [];
  const gOpts = (groupsRes.items || []).map((g) => `<option value="${g.id}">${escapeHtml(g.name)} ${g.section ? `(${escapeHtml(g.section)})` : ''}</option>`).join('');
  const sOpts = (subjectsRes.items || []).map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('');

  const createCard = canManage
    ? `
      <div class="card">
        <div class="card-header"><h3>Create Assignment</h3></div>
        <form id="createAssignForm" class="form-grid">
          <div class="form-group"><label>${escapeHtml(gLabel)}</label><select name="group_id" class="form-control" required>${gOpts}</select></div>
          <div class="form-group"><label>${escapeHtml(sLabel)}</label><select name="subject_id" class="form-control" required>${sOpts}</select></div>
          <div class="form-group"><label>Title</label><input name="title" class="form-control" required /></div>
          <div class="form-group"><label>Deadline</label><input name="deadline" type="date" class="form-control" required /></div>
          <div class="form-group"><label>Max Marks</label><input name="max_marks" type="number" class="form-control" value="100" min="1" required /></div>
          <div class="form-group" style="grid-column:1 / -1;"><label>Description</label><input name="description" class="form-control" /></div>
          <div class="form-group"><button type="submit" class="btn btn-primary btn-full">Create Assignment</button></div>
        </form>
      </div>
    `
    : '';

  const cardsHtml = items.length
    ? `<div class="homework-grid">
        ${items
          .map(
            (a) => `
          <div class="homework-card">
            <div class="homework-top">
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <span class="badge badge-info">${escapeHtml(a.subject?.name || '')}</span>
                <span class="badge badge-info">${escapeHtml(a.group?.name || '')}</span>
              </div>
              <span class="badge badge-warning">Due ${escapeHtml(a.deadline)}</span>
            </div>
            <h4>${escapeHtml(a.title)}</h4>
            <p>${escapeHtml(a.description || 'No description.')}</p>
            <div style="display:flex;gap:8px;justify-content:flex-end;">
              ${
                canManage
                  ? `<button type="button" class="btn btn-secondary btn-sm view-subs-btn" data-id="${a.id}">Submissions</button>`
                  : `<button type="button" class="btn btn-primary btn-sm submit-assign-btn" data-id="${a.id}">Submit</button>`
              }
            </div>
          </div>`
          )
          .join('')}
      </div>`
    : '<div class="empty-state">No assignments available.</div>';

  document.getElementById('viewContainer').innerHTML = `
    ${createCard}
    <div class="card">
      <div class="card-header"><h3>All Assignments</h3></div>
      ${cardsHtml}
    </div>
  `;

  if (canManage) {
    document.getElementById('createAssignForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await apiRequest('/api/assignments', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
        showFeedback('Assignment created');
        loadActiveTab();
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });

    document.querySelectorAll('.view-subs-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const res = await apiRequest(`/api/assignments/${btn.dataset.id}/submissions`);
        const rows = (res.items || [])
          .map(
            (s) => `
          <tr data-sub-id="${s.id}">
            <td><strong>${escapeHtml(s.student?.user?.name || '')}</strong></td>
            <td>${escapeHtml(s.content_text || 'N/A')} ${s.file_path ? `<a href="${escapeHtml(s.file_path)}" target="_blank">[File]</a>` : ''}</td>
            <td><input type="number" class="form-control sub-marks" value="${s.marks_obtained ?? ''}" style="min-width:90px;max-width:110px;" /></td>
            <td><input type="text" class="form-control sub-feedback" value="${escapeHtml(s.feedback || '')}" placeholder="Feedback" /></td>
            <td><button type="button" class="btn btn-primary btn-sm grade-sub-btn">Grade</button></td>
          </tr>`
          )
          .join('');
        openModal(
          'Student Submissions',
          `<div class="table-wrap"><table><thead><tr><th>Student</th><th>Submission</th><th>Marks</th><th>Feedback</th><th>Action</th></tr></thead><tbody>${rows || '<tr><td colspan="5" class="empty-state">No submissions yet.</td></tr>'}</tbody></table></div>`,
          { wide: true }
        );
        document.getElementById('appModalBody').querySelectorAll('.grade-sub-btn').forEach((gBtn) => {
          gBtn.addEventListener('click', async () => {
            const tr = gBtn.closest('tr');
            try {
              await apiRequest(`/api/assignments/submissions/${tr.dataset.subId}/grade`, {
                method: 'PUT',
                body: JSON.stringify({
                  marks_obtained: tr.querySelector('.sub-marks').value,
                  feedback: tr.querySelector('.sub-feedback').value,
                }),
              });
              showFeedback('Submission graded');
            } catch (err) {
              showFeedback(err.message, 'error');
            }
          });
        });
      });
    });
  } else {
    document.querySelectorAll('.submit-assign-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const html = `
          <form id="subAssignForm">
            <div class="form-group"><label>Answer / Notes</label><textarea name="content_text" class="form-control" rows="4"></textarea></div>
            <div class="form-group"><label>Upload File (PDF/Image, optional)</label><input name="file" type="file" accept=".pdf,image/*" class="form-control" /></div>
            <div class="modal-actions">
              <button type="button" id="cancelSubBtn" class="btn btn-secondary">Cancel</button>
              <button type="submit" class="btn btn-primary">Submit</button>
            </div>
          </form>
        `;
        openModal('Submit Assignment', html);
        document.getElementById('cancelSubBtn')?.addEventListener('click', closeModal);
        document.getElementById('subAssignForm')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          try {
            await apiRequest(`/api/assignments/${btn.dataset.id}/submit`, { method: 'POST', body: new FormData(e.target) });
            closeModal();
            showFeedback('Assignment submitted');
          } catch (err) {
            showFeedback(err.message, 'error');
          }
        });
      });
    });
  }
}

async function renderQuizzesTab() {
  const gLabel = L('group', 'Group');
  const sLabel = L('subject', 'Subject');
  const canManage = hasPerm('quizzes:manage');
  setHeader('Quizzes', canManage ? 'Create MCQ & short-answer quizzes' : 'Attempt quizzes and view scores');

  const [quizRes, groupsRes, subjectsRes] = await Promise.all([
    apiRequest('/api/quizzes'),
    canManage ? apiRequest('/api/groups?limit=100') : Promise.resolve({ items: [] }),
    canManage ? apiRequest('/api/subjects?limit=100') : Promise.resolve({ items: [] }),
  ]);

  const quizzes = quizRes.items || [];
  const gOpts = (groupsRes.items || []).map((g) => `<option value="${g.id}">${escapeHtml(g.name)} ${g.section ? `(${escapeHtml(g.section)})` : ''}</option>`).join('');
  const sOpts = (subjectsRes.items || []).map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('');

  const createCard = canManage
    ? `
      <div class="card">
        <div class="card-header">
          <h3>Quiz Builder (MCQ)</h3>
          <span class="badge badge-info">Click A/B/C/D to mark correct answer</span>
        </div>
        <form id="createQuizForm">
          <div class="form-grid" style="margin-bottom:16px;">
            <div class="form-group"><label>${escapeHtml(gLabel)}</label><select name="group_id" class="form-control" required>${gOpts}</select></div>
            <div class="form-group"><label>${escapeHtml(sLabel)}</label><select name="subject_id" class="form-control" required>${sOpts}</select></div>
            <div class="form-group"><label>Quiz Title</label><input name="title" class="form-control" placeholder="e.g. Algebra Practice Quiz" required /></div>
            <div class="form-group"><label>Time Limit (mins)</label><input name="time_limit_minutes" type="number" class="form-control" value="15" min="1" required /></div>
            <div class="form-group"><label>Closes On (optional)</label><input name="closes_at" type="date" class="form-control" /></div>
            <div class="form-group">
              <label>Result Visibility</label>
              <label class="toggle-row" for="quizHideResults">
                <span>Show results after close</span>
                <span class="toggle-switch">
                  <input id="quizHideResults" name="show_results_after_close" type="checkbox" />
                  <span class="toggle-slider"></span>
                </span>
              </label>
            </div>
          </div>
          <div id="quizQuestionsWrap"></div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:space-between;align-items:center;margin-top:14px;">
            <button type="button" id="addQuizQBtn" class="btn btn-secondary btn-sm">+ Add Another Question</button>
            <button type="submit" class="btn btn-primary">Create Quiz</button>
          </div>
        </form>
      </div>
    `
    : '';

  const rows = quizzes
    .map(
      (q) => `
      <tr>
        <td><strong>${escapeHtml(q.title)}</strong></td>
        <td>${escapeHtml(q.group?.name || 'N/A')}</td>
        <td>${escapeHtml(q.subject?.name || 'N/A')}</td>
        <td>${q.time_limit_minutes} mins (${(q.questions || []).length} Qs)</td>
        <td>
          ${
            canManage
              ? `<span class="badge badge-info">Active</span>`
              : `<button type="button" class="btn btn-primary btn-sm attempt-quiz-btn" data-id="${q.id}">Attempt</button>`
          }
        </td>
      </tr>`
    )
    .join('');

  document.getElementById('viewContainer').innerHTML = `
    ${createCard}
    <div class="card">
      <div class="card-header"><h3>Available Quizzes</h3></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Title</th><th>${escapeHtml(gLabel)}</th><th>${escapeHtml(sLabel)}</th><th>Duration</th><th>Action</th></tr></thead>
          <tbody>${rows || '<tr><td colspan="5" class="empty-state">No quizzes available.</td></tr>'}</tbody>
        </table>
      </div>
    </div>
  `;

  if (canManage) {
    const qWrap = document.getElementById('quizQuestionsWrap');

    const renumberQuestions = () => {
      qWrap.querySelectorAll('.quiz-q-card').forEach((card, idx) => {
        const titleEl = card.querySelector('.quiz-q-num');
        if (titleEl) titleEl.textContent = `Question ${idx + 1}`;
        const remBtn = card.querySelector('.remove-quiz-q');
        if (remBtn) remBtn.style.display = qWrap.querySelectorAll('.quiz-q-card').length > 1 ? 'inline-flex' : 'none';
      });
    };

    const addQuestionCard = () => {
      const card = document.createElement('div');
      card.className = 'quiz-q-card';
      card.dataset.correctIdx = '0';
      card.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
          <strong class="quiz-q-num" style="font-size:13.5px;color:var(--primary);">Question</strong>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <select class="form-control quiz-q-type" style="width:138px;">
              <option value="mcq" selected>MCQ</option>
              <option value="short">Short Answer</option>
            </select>
            <label style="font-size:12px;color:var(--muted);font-weight:600;">Marks</label>
            <input type="number" class="form-control quiz-q-marks" value="1" min="1" style="width:74px;padding:6px 8px;" />
            <button type="button" class="btn btn-danger btn-sm remove-quiz-q">Remove</button>
          </div>
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <input type="text" class="form-control quiz-q-prompt" placeholder="Enter question (text or numbers)" required />
        </div>
        <div class="quiz-opt-grid">
          ${['A', 'B', 'C', 'D']
            .map(
              (ltr, idx) => `
            <div class="quiz-opt-row">
              <button type="button" class="quiz-opt-pick${idx === 0 ? ' active' : ''}" data-idx="${idx}" title="Mark option ${ltr} as correct">${ltr}</button>
              <input type="text" class="form-control quiz-q-opt" data-idx="${idx}" placeholder="Option ${ltr} (text or number)" required />
            </div>`
            )
            .join('')}
        </div>
        <div class="quiz-short-wrap" style="display:none;margin-top:10px;">
          <input type="text" class="form-control quiz-q-short-ans" placeholder="Expected answer (optional)" />
        </div>
      `;

      const typeSel = card.querySelector('.quiz-q-type');
      const optGrid = card.querySelector('.quiz-opt-grid');
      const shortWrap = card.querySelector('.quiz-short-wrap');
      typeSel?.addEventListener('change', () => {
        const isShort = typeSel.value === 'short';
        if (optGrid) optGrid.style.display = isShort ? 'none' : 'grid';
        if (shortWrap) shortWrap.style.display = isShort ? 'block' : 'none';
        card.querySelectorAll('.quiz-q-opt').forEach((inp) => {
          if (isShort) inp.removeAttribute('required');
          else inp.setAttribute('required', '');
        });
      });

      card.querySelectorAll('.quiz-opt-pick').forEach((pickBtn) => {
        pickBtn.addEventListener('click', () => {
          card.dataset.correctIdx = pickBtn.dataset.idx;
          card.querySelectorAll('.quiz-opt-pick').forEach((b) => b.classList.toggle('active', b === pickBtn));
        });
      });

      card.querySelector('.remove-quiz-q')?.addEventListener('click', () => {
        card.remove();
        renumberQuestions();
      });

      qWrap.appendChild(card);
      enhanceSelects(card);
      renumberQuestions();
    };

    if (qWrap) addQuestionCard();
    document.getElementById('addQuizQBtn')?.addEventListener('click', addQuestionCard);

    document.getElementById('createQuizForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const fd = Object.fromEntries(new FormData(e.target).entries());
        const showAfterClose = Boolean(document.getElementById('quizHideResults')?.checked);
        const questions = Array.from(qWrap.querySelectorAll('.quiz-q-card')).map((card) => {
          const qType = card.querySelector('.quiz-q-type')?.value || 'mcq';
          const prompt = card.querySelector('.quiz-q-prompt').value.trim();
          const marks = Number(card.querySelector('.quiz-q-marks').value || 1);
          if (qType === 'short') {
            return {
              question_type: 'short',
              prompt,
              options: [],
              correct_option: card.querySelector('.quiz-q-short-ans')?.value.trim() || '',
              marks,
            };
          }
          const opts = Array.from(card.querySelectorAll('.quiz-q-opt')).map((inp) => inp.value.trim());
          const correctIdx = Number(card.dataset.correctIdx || 0);
          const correct_option = opts[correctIdx] || opts[0];
          return {
            question_type: 'mcq',
            prompt,
            options: opts,
            correct_option,
            marks,
          };
        });

        await apiRequest('/api/quizzes', {
          method: 'POST',
          body: JSON.stringify({
            group_id: fd.group_id,
            subject_id: fd.subject_id,
            title: fd.title,
            time_limit_minutes: fd.time_limit_minutes,
            closes_at: fd.closes_at ? `${fd.closes_at}T23:59:59` : null,
            show_results_after_close: showAfterClose,
            questions,
          }),
        });
        showFeedback('Quiz created');
        loadActiveTab();
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });
  } else {
    document.querySelectorAll('.attempt-quiz-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const q = quizzes.find((x) => x.id === Number(btn.dataset.id));
        if (!q) return;
        const attemptRes = await apiRequest(`/api/quizzes/${q.id}/my-attempt`);
        if (attemptRes.attempt) {
          const a = attemptRes.attempt;
          openModal(
            'Quiz Result',
            a.resultsHiddenUntil
              ? `<p>Submitted. Results will be visible after ${escapeHtml(a.resultsHiddenUntil)}.</p>`
              : `<p style="font-size:16px;font-weight:700;">Score ${a.score} / ${a.max_score}</p>`
          );
          return;
        }

        const startQuizModal = () => {
          const qHtml = (q.questions || [])
            .map((ques, idx) => {
              let opts = [];
              try { opts = JSON.parse(ques.options_json || '[]'); } catch {}
              const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
              return `
                <div class="quiz-q-card" data-qid="${ques.id}" data-selected="">
                  <div style="font-size:14px;font-weight:700;color:var(--text);margin-bottom:8px;">
                    ${idx + 1}. ${escapeHtml(ques.prompt)} <span style="color:var(--muted);font-weight:600;font-size:12.5px;">(${ques.marks} marks)</span>
                  </div>
                  ${
                    opts.length
                      ? `<div class="quiz-attempt-opts">
                          ${opts
                            .map(
                              (o, oi) => `
                            <button type="button" class="quiz-attempt-opt" data-qid="${ques.id}" data-val="${escapeHtml(o)}">
                              <span class="quiz-attempt-ltr">${letters[oi] || oi + 1}</span>
                              <span>${escapeHtml(o)}</span>
                            </button>`
                            )
                            .join('')}
                        </div>`
                      : `<input class="form-control quiz-short-ans" data-qid="${ques.id}" placeholder="Type your answer" />`
                  }
                </div>`;
            })
            .join('');

          openModal(
            q.title,
            `<div id="quizTimerBar" class="quiz-timer-bar">
               <span>Time Remaining</span>
               <span id="quizTimerVal">${q.time_limit_minutes}m 00s</span>
             </div>
             <form id="quizAttemptForm">
               ${qHtml}
               <div class="modal-actions">
                 <button type="submit" class="btn btn-primary">Submit Quiz</button>
               </div>
             </form>`,
            { wide: true }
          );

          document.querySelectorAll('.quiz-attempt-opt').forEach((optBtn) => {
            optBtn.addEventListener('click', () => {
              const card = optBtn.closest('.quiz-q-card');
              if (!card) return;
              card.dataset.selected = optBtn.dataset.val;
              card.querySelectorAll('.quiz-attempt-opt').forEach((b) => b.classList.toggle('selected', b === optBtn));
            });
          });

          const submitQuiz = async () => {
            if (window._quizTimer) {
              clearInterval(window._quizTimer);
              window._quizTimer = null;
            }
            const answers = {};
            document.querySelectorAll('.quiz-q-card[data-qid]').forEach((card) => {
              const shortEl = card.querySelector('.quiz-short-ans');
              answers[card.dataset.qid] = shortEl ? shortEl.value : card.dataset.selected || '';
            });
            try {
              const res = await apiRequest(`/api/quizzes/${q.id}/attempt`, { method: 'POST', body: JSON.stringify({ answers }) });
              closeModal();
              showFeedback(res.message);
            } catch (err) {
              showFeedback(err.message, 'error');
            }
          };

          let secsLeft = Math.max(1, Number(q.time_limit_minutes || 15)) * 60;
          const timerEl = document.getElementById('quizTimerVal');
          const timerBar = document.getElementById('quizTimerBar');
          window._quizTimer = setInterval(() => {
            secsLeft -= 1;
            const mins = Math.floor(Math.max(0, secsLeft) / 60);
            const secs = Math.max(0, secsLeft) % 60;
            if (timerEl) timerEl.textContent = `${mins}m ${String(secs).padStart(2, '0')}s`;
            if (timerBar && secsLeft <= 60) timerBar.classList.add('urgent');
            if (secsLeft <= 0) submitQuiz();
          }, 1000);

          document.getElementById('quizAttemptForm')?.addEventListener('submit', (e) => {
            e.preventDefault();
            submitQuiz();
          });
        };

        openConfirmModal(
          `Start "${q.title}" now? Time limit is ${q.time_limit_minutes} mins (${(q.questions || []).length} questions).`,
          startQuizModal
        );
      });
    });
  }
}

async function renderResultsTab() {
  const gLabel = L('group', 'Group');
  const sLabel = L('subject', 'Subject');
  const canManage = hasPerm('results:manage') || hasPerm('results:manage_assigned');
  setHeader('Exams & Results', `Grading (${state.config.grading.toUpperCase()}), rank lists & PDF result cards`);

  const [examsRes, groupsRes, subjectsRes, studentsRes] = await Promise.all([
    apiRequest('/api/results/exams'),
    canManage ? apiRequest('/api/groups?limit=100') : Promise.resolve({ items: [] }),
    canManage ? apiRequest('/api/subjects?limit=100') : Promise.resolve({ items: [] }),
    canManage ? apiRequest('/api/users/students?limit=100') : apiRequest('/api/profile'),
  ]);

  const exams = examsRes.items || [];
  const gOpts = (groupsRes.items || []).map((g) => `<option value="${g.id}">${escapeHtml(g.name)} ${g.section ? `(${escapeHtml(g.section)})` : ''}</option>`).join('');
  const sOpts = (subjectsRes.items || []).map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('');

  const studentIdForCard = canManage
    ? (studentsRes.items?.[0]?.id || null)
    : (studentsRes.profile?.studentProfile?.id || null);

  const createCard = canManage
    ? `
      <div class="card">
        <div class="card-header"><h3>Schedule Exam</h3></div>
        <form id="createExamForm" class="form-grid">
          <div class="form-group"><label>${escapeHtml(gLabel)}</label><select name="group_id" class="form-control" required>${gOpts}</select></div>
          <div class="form-group"><label>${escapeHtml(sLabel)}</label><select name="subject_id" class="form-control" required>${sOpts}</select></div>
          <div class="form-group"><label>Title</label><input name="title" class="form-control" required /></div>
          <div class="form-group">
            <label>Exam Type</label>
            <select name="exam_type" class="form-control">
              <option value="unit_test">Unit Test</option>
              <option value="mid_term">Mid-Term</option>
              <option value="final">Final</option>
              <option value="custom">Custom</option>
            </select>
          </div>
          <div class="form-group"><label>Date</label><input name="exam_date" type="date" class="form-control" required /></div>
          <div class="form-group"><label>Max Marks</label><input name="max_marks" type="number" class="form-control" value="100" min="1" required /></div>
          <div class="form-group"><button type="submit" class="btn btn-primary btn-full">Schedule Exam</button></div>
        </form>
      </div>
    `
    : '';

  const examRows = exams
    .map(
      (ex) => `
      <tr>
        <td>${escapeHtml(ex.exam_date)}</td>
        <td><strong>${escapeHtml(ex.title)}</strong></td>
        <td>${escapeHtml(ex.group?.name || 'N/A')}</td>
        <td>${escapeHtml(ex.subject?.name || 'N/A')}</td>
        <td>${ex.max_marks}</td>
        ${
          canManage
            ? `<td>
                 <button type="button" class="btn btn-secondary btn-sm enter-marks-btn" data-id="${ex.id}" data-gid="${ex.group_id}">Marks</button>
                 <button type="button" class="btn btn-secondary btn-sm view-rank-btn" data-gid="${ex.group_id}">Rank List</button>
               </td>`
            : ''
        }
      </tr>`
    )
    .join('');

  document.getElementById('viewContainer').innerHTML = `
    ${createCard}
    <div class="card">
      <div class="card-header">
        <h3>Exams</h3>
        ${
          studentIdForCard
            ? `<a class="btn btn-primary btn-sm" href="/api/results/report-card/${studentIdForCard}/pdf" target="_blank">Download Result Card PDF</a>`
            : ''
        }
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Date</th><th>Title</th><th>${escapeHtml(gLabel)}</th><th>${escapeHtml(sLabel)}</th><th>Max Marks</th>${canManage ? '<th>Action</th>' : ''}</tr></thead>
          <tbody>${examRows || `<tr><td colspan="${canManage ? 6 : 5}" class="empty-state">No exams scheduled.</td></tr>`}</tbody>
        </table>
      </div>
    </div>
  `;

  if (canManage) {
    document.getElementById('createExamForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await apiRequest('/api/results/exams', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
        showFeedback('Exam scheduled');
        loadActiveTab();
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });

    document.querySelectorAll('.enter-marks-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const examId = Number(btn.dataset.id);
        const stuRes = await apiRequest(`/api/users/students?group_id=${btn.dataset.gid}&limit=100`);
        const stus = stuRes.items || [];
        const rows = stus
          .map(
            (s) => `
          <tr data-sid="${s.id}">
            <td><strong>${escapeHtml(s.user?.name)}</strong> (${escapeHtml(s.roll_number)})</td>
            <td><input type="number" class="form-control mk-val" placeholder="Marks" style="min-width:95px;max-width:120px;" /></td>
            <td><button type="button" class="btn btn-primary btn-sm save-mk-btn">Save</button></td>
          </tr>`
          )
          .join('');
        openModal('Enter Marks', `<div class="table-wrap"><table><thead><tr><th>Student</th><th>Marks</th><th>Action</th></tr></thead><tbody>${rows}</tbody></table></div>`, { wide: true });
        document.getElementById('appModalBody').querySelectorAll('.save-mk-btn').forEach((sBtn) => {
          sBtn.addEventListener('click', async () => {
            const tr = sBtn.closest('tr');
            try {
              await apiRequest('/api/results/marks', {
                method: 'POST',
                body: JSON.stringify({ exam_id: examId, student_id: tr.dataset.sid, appeared: true, marks_obtained: tr.querySelector('.mk-val').value }),
              });
              showFeedback('Marks saved');
            } catch (err) {
              showFeedback(err.message, 'error');
            }
          });
        });
      });
    });

    document.querySelectorAll('.view-rank-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const res = await apiRequest(`/api/results/rank-list/${btn.dataset.gid}`);
        const rows = (res.items || [])
          .map((r) => `<tr><td><strong>#${r.rank}</strong></td><td>${escapeHtml(r.student_name)}</td><td>${escapeHtml(r.roll_number)}</td><td>${r.totalObtained} / ${r.totalMax}</td><td>${escapeHtml(r.display)}</td></tr>`)
          .join('');
        openModal('Group Rank List', `<div class="table-wrap"><table><thead><tr><th>Rank</th><th>Student</th><th>Roll No</th><th>Total</th><th>Result</th></tr></thead><tbody>${rows}</tbody></table></div>`, { wide: true });
      });
    });
  }
}

async function renderFeesTab() {
  const gLabel = L('group', 'Group');
  const canManage = hasPerm('fees:manage');
  setHeader('Fees & Receipts', canManage ? 'Manage fee structures, discounts, payments & PDF receipts' : 'View your fee dues and download receipts');

  const [assignRes, defaultersRes, groupsRes, structRes] = await Promise.all([
    apiRequest('/api/fees/assignments?limit=100'),
    canManage ? apiRequest('/api/fees/defaulters') : Promise.resolve({ items: [] }),
    canManage ? apiRequest('/api/groups?limit=100') : Promise.resolve({ items: [] }),
    canManage ? apiRequest('/api/fees/structures') : Promise.resolve({ items: [] }),
  ]);

  const assignments = assignRes.items || [];
  const defaulters = defaultersRes.items || [];
  const structures = structRes.items || [];
  const gOpts = (groupsRes.items || []).map((g) => `<option value="${g.id}">${escapeHtml(g.name)} ${g.section ? `(${escapeHtml(g.section)})` : ''}</option>`).join('');

  const assignCard = canManage
    ? `
      <div class="card">
        <div class="card-header">
          <h3>Assign Fee to ${escapeHtml(gLabel)}</h3>
          <button type="button" id="sendFeeRemindBtn" class="btn btn-secondary btn-sm">Send Defaulter Reminders (${defaulters.length})</button>
        </div>
        <form id="assignFeeForm" class="form-grid">
          <div class="form-group"><label>${escapeHtml(gLabel)}</label><select name="group_id" class="form-control" required>${gOpts}</select></div>
          <div class="form-group"><label>Fee Title</label><input name="title" class="form-control" placeholder="e.g. Tuition Fee" required /></div>
          <div class="form-group"><label>Amount (INR)</label><input name="total_amount" type="number" class="form-control" min="1" required /></div>
          <div class="form-group"><label>Discount (INR)</label><input name="discount_amount" type="number" class="form-control" value="0" min="0" /></div>
          <div class="form-group"><label>Due Date</label><input name="due_date" type="date" class="form-control" /></div>
          <div class="form-group"><button type="submit" class="btn btn-primary btn-full">Assign Fee</button></div>
        </form>
      </div>
    `
    : '';

  const rows = assignments
    .map((f) => {
      const pending = Math.max(0, f.net_amount - f.paid_amount);
      const badgeCls = f.status === 'paid' ? 'badge-success' : f.status === 'partial' ? 'badge-warning' : 'badge-danger';
      const latestPayment = (f.payments || [])[f.payments.length - 1];
      const receiptId = latestPayment?.receipt?.id;
      return `
        <tr data-status="${escapeHtml(f.status)}">
          <td><strong>${escapeHtml(f.student?.user?.name || '')}</strong></td>
          <td>${escapeHtml(f.title)}</td>
          <td>${f.net_amount} (Disc ${f.discount_amount})</td>
          <td>${f.paid_amount}</td>
          <td>${pending}</td>
          <td><span class="badge ${badgeCls}">${escapeHtml(f.status)}</span></td>
          <td>
            <div style="display:flex;gap:6px;">
              ${canManage && pending > 0 ? `<button type="button" class="btn btn-primary btn-sm record-pay-btn" data-id="${f.id}" data-pending="${pending}">Pay</button>` : ''}
              ${receiptId ? `<a class="btn btn-secondary btn-sm" href="/api/fees/receipts/${receiptId}/pdf" target="_blank">Receipt PDF</a>` : ''}
            </div>
          </td>
        </tr>`;
    })
    .join('');

  const defaulterRows = defaulters
    .map((d) => {
      const pending = Math.max(0, (d.net_amount || 0) - (d.paid_amount || 0));
      return `
        <tr>
          <td><strong>${escapeHtml(d.student?.user?.name || 'N/A')}</strong></td>
          <td>${escapeHtml(d.title || 'N/A')}</td>
          <td>${d.net_amount ?? 0}</td>
          <td>${d.paid_amount ?? 0}</td>
          <td><span class="badge badge-danger">${pending}</span></td>
          <td>${d.due_date ? escapeHtml(String(d.due_date).slice(0, 10)) : 'N/A'}</td>
          <td><button type="button" class="btn btn-primary btn-sm record-pay-btn" data-id="${d.id}" data-pending="${pending}">Pay</button></td>
        </tr>`;
    })
    .join('');

  const structRows = structures
    .map(
      (st) => `
      <tr>
        <td><strong>${escapeHtml(st.title)}</strong></td>
        <td>${escapeHtml(st.group ? `${st.group.name} ${st.group.section || ''}` : `All ${L('groupPlural', 'Groups')}`)}</td>
        <td><span class="badge badge-info" style="text-transform:capitalize;">${escapeHtml(st.period)}</span></td>
        <td>INR ${st.amount}</td>
        <td>${st.due_date ? escapeHtml(String(st.due_date).slice(0, 10)) : 'N/A'}</td>
        <td><button type="button" class="btn btn-secondary btn-sm use-fee-struct-btn" data-gid="${st.group_id || ''}" data-title="${escapeHtml(st.title)}" data-amount="${st.amount}" data-due="${escapeHtml(st.due_date || '')}">Use in Assign</button></td>
      </tr>`
    )
    .join('');

  const subTab = canManage ? state.feeSubTab || 'records' : 'records';
  const subTabsBar = canManage
    ? `
      <div class="sub-tabs">
        <button type="button" class="sub-tab-btn ${subTab === 'records' ? 'active' : ''}" data-fee-tab="records">Fee Records (${assignments.length})</button>
        <button type="button" class="sub-tab-btn ${subTab === 'assign' ? 'active' : ''}" data-fee-tab="assign">Assign Fee</button>
        <button type="button" class="sub-tab-btn ${subTab === 'structures' ? 'active' : ''}" data-fee-tab="structures">Fee Structures (${structures.length})</button>
        <button type="button" class="sub-tab-btn ${subTab === 'defaulters' ? 'active' : ''}" data-fee-tab="defaulters">Defaulters (${defaulters.length})</button>
      </div>`
    : '';

  document.getElementById('viewContainer').innerHTML = `
    ${subTabsBar}
    ${canManage ? `<div id="feeAssignPane" style="display:${subTab === 'assign' ? 'block' : 'none'};">${assignCard}</div>` : ''}
    ${
      canManage
        ? `<div id="feeStructuresPane" style="display:${subTab === 'structures' ? 'block' : 'none'};">
             <div class="card">
               <div class="card-header"><h3>Create Fee Structure</h3></div>
               <form id="createFeeStructForm" class="form-grid">
                 <div class="form-group"><label>${escapeHtml(gLabel)} (optional)</label><select name="group_id" class="form-control"><option value="">All ${escapeHtml(L('groupPlural', 'Groups'))}</option>${gOpts}</select></div>
                 <div class="form-group"><label>Title</label><input name="title" class="form-control" placeholder="e.g. Monthly Tuition" required /></div>
                 <div class="form-group">
                   <label>Period</label>
                   <select name="period" class="form-control">
                     <option value="monthly">Monthly</option>
                     <option value="quarterly">Quarterly</option>
                     <option value="semester">Semester</option>
                     <option value="session">Session</option>
                   </select>
                 </div>
                 <div class="form-group"><label>Amount (INR)</label><input name="amount" type="number" class="form-control" min="1" required /></div>
                 <div class="form-group"><label>Due Date</label><input name="due_date" type="date" class="form-control" /></div>
                 <div class="form-group"><button type="submit" class="btn btn-primary btn-full">Save Structure</button></div>
               </form>
             </div>
             <div class="card">
               <div class="card-header"><h3>Saved Fee Structures</h3></div>
               <div class="table-wrap">
                 <table>
                   <thead><tr><th>Title</th><th>${escapeHtml(gLabel)}</th><th>Period</th><th>Amount</th><th>Due Date</th><th>Action</th></tr></thead>
                   <tbody>${structRows || '<tr><td colspan="6" class="empty-state">No fee structures saved yet.</td></tr>'}</tbody>
                 </table>
               </div>
             </div>
           </div>`
        : ''
    }
    ${
      canManage
        ? `<div id="feeDefaultersPane" class="card" style="display:${subTab === 'defaulters' ? 'block' : 'none'};">
             <div class="card-header">
               <h3>Fee Defaulters</h3>
               <button type="button" class="btn btn-secondary btn-sm" onclick="document.getElementById('sendFeeRemindBtn')?.click()">Send Reminders (${defaulters.length})</button>
             </div>
             <div class="table-wrap">
               <table>
                 <thead><tr><th>Student</th><th>Title</th><th>Net Fee</th><th>Paid</th><th>Pending</th><th>Due Date</th><th>Action</th></tr></thead>
                 <tbody>${defaulterRows || '<tr><td colspan="7" class="empty-state">No fee defaulters found.</td></tr>'}</tbody>
               </table>
             </div>
           </div>`
        : ''
    }
    <div id="feeRecordsPane" class="card" style="display:${subTab === 'records' ? 'block' : 'none'};">
      <div class="card-header"><h3>Fee Records</h3></div>
      <div class="toolbar">
        <input id="feeSearch" class="form-control search-input" placeholder="Search student or fee title..." />
        <select id="feeStatusFilter" class="form-control filter-select">
          <option value="">All Statuses</option>
          <option value="paid">Paid</option>
          <option value="partial">Partial</option>
          <option value="pending">Pending</option>
        </select>
      </div>
      <div class="table-wrap">
        <table id="feeTable">
          <thead><tr><th>Student</th><th>Title</th><th>Net Fee</th><th>Paid</th><th>Pending</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>${rows || '<tr><td colspan="7" class="empty-state">No fee records found.</td></tr>'}</tbody>
        </table>
      </div>
    </div>
  `;

  document.querySelectorAll('[data-fee-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.feeSubTab = btn.dataset.feeTab;
      document.querySelectorAll('[data-fee-tab]').forEach((b) => b.classList.toggle('active', b === btn));
      const pRec = document.getElementById('feeRecordsPane');
      const pAsg = document.getElementById('feeAssignPane');
      const pStr = document.getElementById('feeStructuresPane');
      const pDef = document.getElementById('feeDefaultersPane');
      if (pRec) pRec.style.display = state.feeSubTab === 'records' ? 'block' : 'none';
      if (pAsg) pAsg.style.display = state.feeSubTab === 'assign' ? 'block' : 'none';
      if (pStr) pStr.style.display = state.feeSubTab === 'structures' ? 'block' : 'none';
      if (pDef) pDef.style.display = state.feeSubTab === 'defaulters' ? 'block' : 'none';
    });
  });

  attachTableFilter('feeTable', 'feeSearch', [{ id: 'feeStatusFilter', attr: 'status' }]);

  if (canManage) {
    document.getElementById('createFeeStructForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const fd = Object.fromEntries(new FormData(e.target).entries());
        if (!fd.group_id) delete fd.group_id;
        const res = await apiRequest('/api/fees/structures', { method: 'POST', body: JSON.stringify(fd) });
        showFeedback(res.message);
        loadActiveTab();
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });

    document.querySelectorAll('.use-fee-struct-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const form = document.getElementById('assignFeeForm');
        if (form) {
          if (btn.dataset.gid) {
            const gSel = form.querySelector('[name="group_id"]');
            if (gSel) { gSel.value = btn.dataset.gid; gSel._syncCustom?.(); }
          }
          form.querySelector('[name="title"]').value = btn.dataset.title || '';
          form.querySelector('[name="total_amount"]').value = btn.dataset.amount || '';
          if (btn.dataset.due) {
            const dEl = form.querySelector('[name="due_date"]');
            if (dEl) { dEl.value = btn.dataset.due; dEl.dispatchEvent(new Event('change')); }
          }
        }
        document.querySelector('[data-fee-tab="assign"]')?.click();
      });
    });
    document.getElementById('assignFeeForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await apiRequest('/api/fees/assignments', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
        showFeedback(res.message);
        loadActiveTab();
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });

    document.getElementById('sendFeeRemindBtn')?.addEventListener('click', async () => {
      try {
        const res = await apiRequest('/api/fees/defaulters/remind', { method: 'POST' });
        showFeedback(res.message);
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });

    document.querySelectorAll('.record-pay-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const html = `
          <form id="payFeeForm" class="form-grid">
            <div class="form-group"><label>Amount (Max ${btn.dataset.pending})</label><input name="amount" type="number" class="form-control" max="${btn.dataset.pending}" min="1" value="${btn.dataset.pending}" required /></div>
            <div class="form-group">
              <label>Method</label>
              <select name="method" class="form-control">
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="online">Online</option>
              </select>
            </div>
            <div class="form-group"><label>Reference No (optional)</label><input name="reference_no" class="form-control" /></div>
            <div class="form-group" style="grid-column:1 / -1;">
              <div class="modal-actions">
                <button type="button" id="cancelPayBtn" class="btn btn-secondary">Cancel</button>
                <button type="submit" class="btn btn-primary">Record Payment</button>
              </div>
            </div>
          </form>
        `;
        openModal('Record Fee Payment', html);
        document.getElementById('cancelPayBtn')?.addEventListener('click', closeModal);
        document.getElementById('payFeeForm')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          try {
            const fd = Object.fromEntries(new FormData(e.target).entries());
            fd.fee_assignment_id = btn.dataset.id;
            const res = await apiRequest('/api/fees/payments', { method: 'POST', body: JSON.stringify(fd) });
            closeModal();
            showFeedback(res.message);
            loadActiveTab();
          } catch (err) {
            showFeedback(err.message, 'error');
          }
        });
      });
    });
  }
}

async function renderCertificatesTab() {
  const canTemplate = hasPerm('certificates:template_manage');
  const canApprove = hasPerm('certificates:approve');
  const canRequest = hasPerm('certificates:request');
  const today = new Date().toISOString().slice(0, 10);

  setHeader('Certificates & QR Verification', 'Design coordinate templates, issue single/bulk PDF certificates & verify via QR');

  const [tplRes, certRes, stuRes] = await Promise.all([
    apiRequest('/api/certificates/templates'),
    apiRequest('/api/certificates'),
    canApprove || canRequest ? apiRequest('/api/users/students?limit=100') : Promise.resolve({ items: [] }),
  ]);

  const templates = tplRes.items || [];
  const certs = certRes.items || [];
  const students = stuRes.items || [];
  const defPos = tplRes.defaultPositions;

  const tplOpts = templates.map((t) => `<option value="${t.id}">${escapeHtml(t.name)}</option>`).join('');
  const stuOpts = students.map((s) => `<option value="${s.id}">${escapeHtml(s.user?.name)} (${escapeHtml(s.roll_number)})</option>`).join('');

  const tplCard = canTemplate
    ? `
      <div class="card">
        <div class="card-header"><h3>Create Certificate Template (With Exact Coordinates)</h3></div>
        <form id="createTplForm" class="form-grid">
          <div class="form-group"><label>Template Name</label><input name="name" class="form-control" placeholder="e.g. Course Completion" required /></div>
          <div class="form-group"><label>Background Image (PNG/JPG)</label><input name="background_image" type="file" accept="image/png,image/jpeg" class="form-control" /></div>
          <div class="form-group"><label>Signature Image (PNG/JPG)</label><input name="signature" type="file" accept="image/png,image/jpeg" class="form-control" /></div>
          <div class="form-group"><label>Min Attendance %</label><input name="min_attendance_pct" type="number" class="form-control" value="75" min="0" max="100" /></div>
          <div class="form-group"><label>Min Marks %</label><input name="min_marks_pct" type="number" class="form-control" value="40" min="0" max="100" /></div>
          <div class="form-group" style="grid-column:1 / -1;"><label>Body Text (Placeholders: {{student_name}}, {{course_title}}, {{issue_date}}, {{cert_id}})</label><input name="body_text" class="form-control" value="This is to certify that {{student_name}} has successfully completed {{course_title}}." /></div>
          <div class="form-group"><label>Title (X, Y)</label><div style="display:flex;gap:6px;"><input id="posTitleX" type="number" class="form-control" value="${defPos.title.x}" /><input id="posTitleY" type="number" class="form-control" value="${defPos.title.y}" /></div></div>
          <div class="form-group"><label>Student Name (X, Y)</label><div style="display:flex;gap:6px;"><input id="posNameX" type="number" class="form-control" value="${defPos.studentName.x}" /><input id="posNameY" type="number" class="form-control" value="${defPos.studentName.y}" /></div></div>
          <div class="form-group"><label>Date (X, Y)</label><div style="display:flex;gap:6px;"><input id="posDateX" type="number" class="form-control" value="${defPos.issueDate.x}" /><input id="posDateY" type="number" class="form-control" value="${defPos.issueDate.y}" /></div></div>
          <div class="form-group"><label>Signature (X, Y)</label><div style="display:flex;gap:6px;"><input id="posSigX" type="number" class="form-control" value="${defPos.signature.x}" /><input id="posSigY" type="number" class="form-control" value="${defPos.signature.y}" /></div></div>
          <div class="form-group" style="grid-column:1 / -1;">
            <label>Visual Placement Preview (842 &times; 595) &mdash; Select a field, then click on the canvas to place it</label>
            <div class="sub-tabs" style="margin-bottom:8px;">
              <button type="button" class="sub-tab-btn active" data-cert-field="title">Title</button>
              <button type="button" class="sub-tab-btn" data-cert-field="studentName">Student Name</button>
              <button type="button" class="sub-tab-btn" data-cert-field="issueDate">Date</button>
              <button type="button" class="sub-tab-btn" data-cert-field="signature">Signature</button>
            </div>
            <div id="certPreviewBox" class="cert-preview-box">
              <div id="certMarker_title" class="cert-marker">Title</div>
              <div id="certMarker_studentName" class="cert-marker">Student Name</div>
              <div id="certMarker_issueDate" class="cert-marker">Date</div>
              <div id="certMarker_signature" class="cert-marker">Signature</div>
            </div>
          </div>
          <div class="form-group"><button type="submit" class="btn btn-primary btn-full">Save Template</button></div>
        </form>
      </div>
    `
    : '';

  const issueCard = canApprove || canRequest
    ? `
      <div class="card">
        <div class="card-header">
          <h3>${canApprove ? 'Issue Certificate' : 'Request Certificate'}</h3>
          ${canApprove ? `<button type="button" id="openBulkCertBtn" class="btn btn-secondary btn-sm">Bulk Generate (100+)</button>` : ''}
        </div>
        <form id="issueCertForm" class="form-grid">
          <div class="form-group"><label>Template</label><select name="template_id" class="form-control" required>${tplOpts}</select></div>
          <div class="form-group"><label>Student (optional if custom name)</label><select name="student_id" class="form-control"><option value="">Custom Name</option>${stuOpts}</select></div>
          <div class="form-group"><label>Recipient Name (if custom)</label><input name="student_name" class="form-control" placeholder="e.g. Aashutosh Kumar" /></div>
          <div class="form-group"><label>Certification Title / Course</label><input name="course_title" class="form-control" placeholder="e.g. Node.js Bootcamp" required /></div>
          <div class="form-group"><label>Issue Date</label><input name="issue_date" type="date" class="form-control" value="${today}" required /></div>
          ${canApprove ? `<div class="form-group"><label class="toggle-row" for="overrideEligToggle" style="margin-top:20px;"><span>Override eligibility</span><span class="toggle-switch"><input id="overrideEligToggle" name="override_eligibility" type="checkbox" /><span class="toggle-slider"></span></span></label></div>` : ''}
          <div class="form-group"><button type="submit" class="btn btn-primary btn-full">${canApprove ? 'Issue & Approve' : 'Submit Request'}</button></div>
        </form>
      </div>
    `
    : '';

  const rows = certs
    .map((c) => {
      const badgeCls = c.status === 'approved' ? 'badge-success' : c.status === 'requested' ? 'badge-warning' : 'badge-danger';
      return `
        <tr>
          <td><strong>${escapeHtml(c.cert_id)}</strong></td>
          <td>${escapeHtml(c.student_name)}</td>
          <td>${escapeHtml(c.course_title)}</td>
          <td>${escapeHtml(c.issue_date)}</td>
          <td><span class="badge ${badgeCls}">${escapeHtml(c.status)}</span></td>
          <td>
            <div style="display:flex;gap:6px;">
              ${c.status === 'approved' ? `<a class="btn btn-primary btn-sm" href="/api/certificates/${c.id}/pdf" target="_blank">PDF</a>` : ''}
              ${c.status === 'approved' ? `<button type="button" class="btn btn-secondary btn-sm print-cert-btn" data-url="/api/certificates/${c.id}/pdf">Print</button>` : ''}
              ${c.status === 'approved' ? `<a class="btn btn-secondary btn-sm" href="/verify/${encodeURIComponent(c.cert_id)}" target="_blank">Verify</a>` : ''}
              ${canApprove && c.status === 'requested' ? `<button type="button" class="btn btn-primary btn-sm approve-cert-btn" data-id="${c.id}">Approve</button>` : ''}
              ${canApprove && c.status === 'approved' ? `<button type="button" class="btn btn-secondary btn-sm reissue-cert-btn" data-id="${c.id}">Re-issue (${c.reissue_count})</button>` : ''}
            </div>
          </td>
        </tr>`;
    })
    .join('');

  document.getElementById('viewContainer').innerHTML = `
    ${tplCard}
    ${issueCard}
    <div class="card">
      <div class="card-header"><h3>Issued &amp; Requested Certificates</h3></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Cert ID</th><th>Recipient</th><th>Course / Title</th><th>Date</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>${rows || '<tr><td colspan="6" class="empty-state">No certificates yet.</td></tr>'}</tbody>
        </table>
      </div>
    </div>
  `;

  if (canTemplate) {
    let activeCertField = 'title';
    const fieldMap = {
      title: { x: 'posTitleX', y: 'posTitleY', marker: 'certMarker_title' },
      studentName: { x: 'posNameX', y: 'posNameY', marker: 'certMarker_studentName' },
      issueDate: { x: 'posDateX', y: 'posDateY', marker: 'certMarker_issueDate' },
      signature: { x: 'posSigX', y: 'posSigY', marker: 'certMarker_signature' },
    };

    const syncCertMarkers = () => {
      Object.entries(fieldMap).forEach(([key, cfg]) => {
        const marker = document.getElementById(cfg.marker);
        const xv = Number(document.getElementById(cfg.x)?.value || 0);
        const yv = Number(document.getElementById(cfg.y)?.value || 0);
        if (marker) {
          marker.style.left = `${Math.min(98, Math.max(2, (xv / 842) * 100))}%`;
          marker.style.top = `${Math.min(96, Math.max(4, (yv / 595) * 100))}%`;
          marker.classList.toggle('active', key === activeCertField);
        }
      });
    };

    syncCertMarkers();

    document.querySelectorAll('[data-cert-field]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeCertField = btn.dataset.certField;
        document.querySelectorAll('[data-cert-field]').forEach((b) => b.classList.toggle('active', b === btn));
        syncCertMarkers();
      });
    });

    Object.values(fieldMap).forEach((cfg) => {
      document.getElementById(cfg.x)?.addEventListener('input', syncCertMarkers);
      document.getElementById(cfg.y)?.addEventListener('input', syncCertMarkers);
    });

    document.getElementById('certPreviewBox')?.addEventListener('click', (e) => {
      const box = e.currentTarget;
      const rect = box.getBoundingClientRect();
      const x = Math.round(((e.clientX - rect.left) / rect.width) * 842);
      const y = Math.round(((e.clientY - rect.top) / rect.height) * 595);
      const cfg = fieldMap[activeCertField];
      if (cfg) {
        document.getElementById(cfg.x).value = Math.max(0, Math.min(842, x));
        document.getElementById(cfg.y).value = Math.max(0, Math.min(595, y));
        syncCertMarkers();
      }
    });

    document.querySelector('#createTplForm input[name="background_image"]')?.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      const box = document.getElementById('certPreviewBox');
      if (file && box) {
        const url = URL.createObjectURL(file);
        box.style.backgroundImage = `url("${url}")`;
        box.style.backgroundSize = 'cover';
        box.style.backgroundPosition = 'center';
      } else if (box) {
        box.style.backgroundImage = '';
      }
    });

    document.querySelector('#createTplForm input[name="signature"]')?.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      const marker = document.getElementById('certMarker_signature');
      if (file && marker) {
        const url = URL.createObjectURL(file);
        marker.innerHTML = `<img src="${url}" alt="Signature" style="max-height:36px;max-width:110px;display:block;object-fit:contain;" />`;
      } else if (marker) {
        marker.textContent = 'Signature';
      }
    });

    document.getElementById('createTplForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const fd = new FormData(e.target);
        const positions = {
          ...defPos,
          title: { ...defPos.title, x: Number(document.getElementById('posTitleX').value), y: Number(document.getElementById('posTitleY').value) },
          studentName: { ...defPos.studentName, x: Number(document.getElementById('posNameX').value), y: Number(document.getElementById('posNameY').value) },
          issueDate: { ...defPos.issueDate, x: Number(document.getElementById('posDateX').value), y: Number(document.getElementById('posDateY').value) },
          signature: { ...defPos.signature, x: Number(document.getElementById('posSigX').value), y: Number(document.getElementById('posSigY').value) },
        };
        fd.set('positions', JSON.stringify(positions));
        await apiRequest('/api/certificates/templates', { method: 'POST', body: fd });
        showFeedback('Certificate template saved');
        loadActiveTab();
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });
  }

  document.getElementById('issueCertForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const fd = new FormData(e.target);
      const payload = {
        template_id: fd.get('template_id'),
        student_id: fd.get('student_id') ? Number(fd.get('student_id')) : null,
        student_name: fd.get('student_name') || undefined,
        course_title: fd.get('course_title'),
        issue_date: fd.get('issue_date'),
        override_eligibility: Boolean(e.target.querySelector('[name="override_eligibility"]')?.checked),
      };
      const res = await apiRequest('/api/certificates/request', { method: 'POST', body: JSON.stringify(payload) });
      showFeedback(res.message);
      loadActiveTab();
    } catch (err) {
      showFeedback(err.message, 'error');
    }
  });

  document.getElementById('openBulkCertBtn')?.addEventListener('click', () => {
    const html = `
      <form id="bulkCertForm">
        <div class="form-group"><label>Template</label><select name="template_id" class="form-control" required>${tplOpts}</select></div>
        <div class="form-group"><label>Certification Title / Course</label><input name="course_title" class="form-control" required /></div>
        <div class="form-group"><label>Issue Date</label><input name="issue_date" type="date" class="form-control" value="${today}" required /></div>
        <div class="form-group"><label>Recipient Names (one per line)</label><textarea name="names" class="form-control" rows="6" placeholder="Aashutosh Kumar\nPriya Patel\nRohan Verma" required></textarea></div>
        <div class="modal-actions">
          <button type="button" id="cancelBulkCert" class="btn btn-secondary">Cancel</button>
          <button type="submit" class="btn btn-primary">Generate Batch</button>
        </div>
      </form>
    `;
    openModal('Bulk Certificate Generation', html);
    document.getElementById('cancelBulkCert')?.addEventListener('click', closeModal);
    document.getElementById('bulkCertForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const fd = Object.fromEntries(new FormData(e.target).entries());
        const entries = fd.names.split(/\r?\n/).map((n) => n.trim()).filter(Boolean).map((student_name) => ({ student_name }));
        const res = await apiRequest('/api/certificates/bulk-issue', {
          method: 'POST',
          body: JSON.stringify({ template_id: fd.template_id, course_title: fd.course_title, issue_date: fd.issue_date, entries }),
        });
        closeModal();
        showFeedback(res.message);
        loadActiveTab();
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });
  });

  document.querySelectorAll('.print-cert-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const win = window.open(btn.dataset.url, '_blank');
      if (win) {
        win.addEventListener('load', () => {
          try { win.print(); } catch {}
        });
      }
    });
  });

  document.querySelectorAll('.approve-cert-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        const res = await apiRequest(`/api/certificates/${btn.dataset.id}/approve`, { method: 'POST' });
        showFeedback(res.message);
        loadActiveTab();
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });
  });

  document.querySelectorAll('.reissue-cert-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        const res = await apiRequest(`/api/certificates/${btn.dataset.id}/reissue`, { method: 'POST' });
        showFeedback(res.message);
        loadActiveTab();
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });
  });
}

async function renderDocumentsTab() {
  const gLabel = L('group', 'Group');
  const sLabel = L('subject', 'Subject');
  const canManage = hasPerm('documents:manage');

  setHeader('Study Documents', 'Notes, syllabus, and question papers with group access control');

  const [docsRes, groupsRes, subjectsRes] = await Promise.all([
    apiRequest('/api/documents'),
    canManage ? apiRequest('/api/groups?limit=100') : Promise.resolve({ items: [] }),
    canManage ? apiRequest('/api/subjects?limit=100') : Promise.resolve({ items: [] }),
  ]);

  const gOpts = (groupsRes.items || []).map((g) => `<option value="${g.id}">${escapeHtml(g.name)} ${g.section ? `(${escapeHtml(g.section)})` : ''}</option>`).join('');
  const sOpts = (subjectsRes.items || []).map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('');

  const uploadCard = canManage
    ? `
      <div class="card">
        <div class="card-header"><h3>Upload Study Material</h3></div>
        <form id="uploadStudyDocForm" class="form-grid">
          <div class="form-group"><label>Title</label><input name="title" class="form-control" required /></div>
          <div class="form-group">
            <label>Category</label>
            <select name="doc_type" class="form-control">
              <option value="notes">Notes</option>
              <option value="syllabus">Syllabus</option>
              <option value="question_paper">Question Paper</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div class="form-group"><label>${escapeHtml(gLabel)} (optional)</label><select name="group_id" class="form-control"><option value="">All ${escapeHtml(L('groupPlural', 'Groups'))}</option>${gOpts}</select></div>
          <div class="form-group"><label>${escapeHtml(sLabel)} (optional)</label><select name="subject_id" class="form-control"><option value="">Any</option>${sOpts}</select></div>
          <div class="form-group"><label>File (PDF/Image)</label><input name="file" type="file" accept=".pdf,image/*" class="form-control" required /></div>
          <div class="form-group"><button type="submit" class="btn btn-primary btn-full">Upload</button></div>
        </form>
      </div>
    `
    : '';

  const rows = (docsRes.items || [])
    .map(
      (d) => `
      <tr>
        <td><strong>${escapeHtml(d.title)}</strong></td>
        <td><span class="badge badge-info">${escapeHtml(d.doc_type)}</span></td>
        <td>${escapeHtml(d.group?.name || 'All')}</td>
        <td>${escapeHtml(d.subject?.name || 'N/A')}</td>
        <td>
          <div style="display:flex;gap:6px;">
            <a class="btn btn-secondary btn-sm" href="${escapeHtml(d.file_path)}" target="_blank">Download</a>
            ${canManage ? `<button type="button" class="btn btn-danger btn-sm del-sdoc-btn" data-id="${d.id}">Delete</button>` : ''}
          </div>
        </td>
      </tr>`
    )
    .join('');

  document.getElementById('viewContainer').innerHTML = `
    ${uploadCard}
    <div class="card">
      <div class="card-header"><h3>Shared Documents</h3></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Title</th><th>Category</th><th>${escapeHtml(gLabel)}</th><th>${escapeHtml(sLabel)}</th><th>Action</th></tr></thead>
          <tbody>${rows || '<tr><td colspan="5" class="empty-state">No study documents shared yet.</td></tr>'}</tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('uploadStudyDocForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/api/documents', { method: 'POST', body: new FormData(e.target) });
      showFeedback('Document uploaded');
      loadActiveTab();
    } catch (err) {
      showFeedback(err.message, 'error');
    }
  });

  document.querySelectorAll('.del-sdoc-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      openConfirmModal('Delete this document?', async () => {
        try {
          await apiRequest(`/api/documents/${btn.dataset.id}`, { method: 'DELETE' });
          showFeedback('Document deleted');
          loadActiveTab();
        } catch (err) {
          showFeedback(err.message, 'error');
        }
      });
    });
  });
}

async function renderReportsTab() {
  setHeader('Reports, Exports & Activity Log', 'Export CSV/PDF reports, download full backups, and audit changes');

  const logsRes = hasPerm('activity:read')
    ? await apiRequest('/api/reports/activity-logs?limit=50')
    : { items: [] };

  const fmtLogTime = (raw) => {
    if (!raw) return 'N/A';
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return 'N/A';
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const dd = String(d.getDate()).padStart(2, '0');
    const mon = months[d.getMonth()];
    const yyyy = d.getFullYear();
    const h24 = d.getHours();
    const hh = String(h24 % 12 || 12).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const ap = h24 >= 12 ? 'PM' : 'AM';
    return `${dd} ${mon} ${yyyy}, ${hh}.${mm} ${ap}`;
  };

  const fmtLogDetails = (raw) => {
    if (!raw) return 'N/A';
    try {
      const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (obj && typeof obj === 'object') {
        const parts = Object.entries(obj).map(([k, v]) => `${k} (${Array.isArray(v) ? v.join(', ') : v})`);
        return parts.join(', ') || 'N/A';
      }
      return String(raw);
    } catch {
      return String(raw);
    }
  };

  const logRows = (logsRes.items || [])
    .map(
      (l) => `
      <tr>
        <td>${escapeHtml(fmtLogTime(l.createdAt || l.created_at))}</td>
        <td><strong>${escapeHtml(l.actor?.name || 'System')}</strong></td>
        <td><span class="badge badge-info">${escapeHtml(l.action)}</span></td>
        <td>${escapeHtml(l.entity_type)} ${l.entity_id ? `#${escapeHtml(l.entity_id)}` : ''}</td>
        <td>${escapeHtml(fmtLogDetails(l.details_json))}</td>
      </tr>`
    )
    .join('');

  document.getElementById('viewContainer').innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h3>Exports &amp; Full Backup</h3>
          <p style="font-size:13px;color:var(--muted);margin-top:2px;">Download spreadsheet CSVs, printable summary PDFs, or a full JSON backup of your institute data.</p>
        </div>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:10px;">
        <a class="btn btn-secondary" href="/api/reports/export/csv?type=students">Export Students CSV</a>
        <a class="btn btn-secondary" href="/api/reports/export/csv?type=attendance">Export Attendance CSV</a>
        <a class="btn btn-secondary" href="/api/reports/export/csv?type=fees">Export Fees CSV</a>
        <a class="btn btn-secondary" href="/api/reports/export/pdf" target="_blank">Summary PDF</a>
        ${hasPerm('backup:export') ? `<a class="btn btn-primary" href="/api/reports/backup">Download Full JSON Backup</a>` : ''}
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h3>Activity Audit Log</h3>
          <p style="font-size:13px;color:var(--muted);margin-top:2px;">Tracks important admin and staff actions such as creating, updating, or deleting users, marks, fees, and certificates.</p>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Timestamp</th><th>User</th><th>Action</th><th>Target</th><th>Details</th></tr></thead>
          <tbody>${logRows || '<tr><td colspan="5" class="empty-state">No activity recorded yet.</td></tr>'}</tbody>
        </table>
      </div>
    </div>
  `;
}

async function loadActiveTab() {
  try {
    if (state.activeTab === 'overview') await renderOverview();
    else if (state.activeTab === 'groups') await renderGroupsTab();
    else if (state.activeTab === 'students') await renderStudentsTab();
    else if (state.activeTab === 'users') await renderUsersTab();
    else if (state.activeTab === 'timetable') await renderTimetableTab();
    else if (state.activeTab === 'attendance') await renderAttendanceTab();
    else if (state.activeTab === 'notices') await renderNoticesTab();
    else if (state.activeTab === 'assignments') await renderAssignmentsTab();
    else if (state.activeTab === 'quizzes') await renderQuizzesTab();
    else if (state.activeTab === 'results') await renderResultsTab();
    else if (state.activeTab === 'fees') await renderFeesTab();
    else if (state.activeTab === 'certificates') await renderCertificatesTab();
    else if (state.activeTab === 'documents') await renderDocumentsTab();
    else if (state.activeTab === 'reports') await renderReportsTab();
    else if (state.activeTab === 'account') await renderAccount();
    else if (state.activeTab === 'settings') await renderSettings();
    const container = document.getElementById('viewContainer');
    enhanceSelects(container);
    enhanceFileInputs(container);
    enhancePasswordInputs(container);
    enhanceDateInputs(container);
    enhanceAllTables(container);
  } catch (err) {
    showFeedback(err.message || 'Failed to load view', 'error');
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  try {
    const data = await apiRequest('/api/auth/me');
    state.user = data.user;
    state.config = data.config;

    applyBranding();
    document.getElementById('userName').textContent = state.user.name;
    const roleBadge = document.getElementById('userRoleBadge');
    if (roleBadge) roleBadge.textContent = state.user.roles.join(' + ');
    renderAvatarEl(document.getElementById('userAvatar'), state.user);

    renderSidebar();
    await loadActiveTab();
    refreshNotifications();
  } catch {
    window.location.href = '/';
    return;
  }

  document.getElementById('notifBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const pop = document.getElementById('notifPopover');
    if (pop) pop.classList.toggle('show');
  });

  document.addEventListener('click', (e) => {
    const wrap = document.getElementById('notifWrap');
    const pop = document.getElementById('notifPopover');
    if (wrap && pop && !wrap.contains(e.target)) {
      pop.classList.remove('show');
    }
  });

  document.getElementById('logoutBtn').addEventListener('click', () => {
    openConfirmModal('Are you sure you want to log out?', async () => {
      try {
        await apiRequest('/api/auth/logout', { method: 'POST' });
      } finally {
        window.location.href = '/';
      }
    });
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
