const state = {
  user: null,
  config: null,
  activeTab: 'overview',
  ttView: 'matrix',
  feeSubTab: 'records',
  attSubTab: 'mark',
};

function hasPerm(action) {
  return Boolean(state.user && Array.isArray(state.user.permissions) && state.user.permissions.includes(action));
}

function L(key, fallback) {
  return (state.config && state.config.labels && state.config.labels[key]) || fallback || key;
}

function getInitials(name) {
  const parts = String(name || 'User')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  const single = (parts[0] || 'US').replace(/[^a-zA-Z0-9]/g, '') || 'US';
  return single.slice(0, 2).padEnd(2, single[0] || 'S').toUpperCase();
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
      <div class="notif-pop-header">
        <strong>Notices</strong>
        <button type="button" id="popViewAllNotices" class="card-text-link primary">View All</button>
      </div>
      <div class="notif-pop-list">
        ${
          items.length
            ? items
                .map(
                  (n) => `
                <button type="button" class="notif-pop-item ${n.is_read ? '' : 'unread'}" data-nid="${n.id}">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:3px;">
                    <span style="font-size:13px;font-weight:600;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(n.title)}</span>
                    <span style="font-size:11px;color:var(--muted);flex-shrink:0;">${escapeHtml(String(n.createdAt || n.created_at || '').slice(0, 10))}</span>
                  </div>
                  <div style="font-size:12px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(n.message)}</div>
                </button>`
                )
                .join('')
            : '<div style="font-size:13px;color:var(--muted);padding:12px 4px;text-align:center;">No notices yet.</div>'
        }
      </div>
    `;
    document.getElementById('popViewAllNotices')?.addEventListener('click', () => {
      popEl.classList.remove('show');
      navigateToTab('notices');
    });
    popEl.querySelectorAll('.notif-pop-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        const n = items.find((x) => String(x.id) === String(btn.dataset.nid));
        if (!n) return;
        popEl.classList.remove('show');
        openInfoModal('Notice Details', [
          { label: 'Title', value: n.title },
          { label: 'Audience', value: n.targetGroup ? n.targetGroup.name : n.target_type },
          { label: 'Author', value: n.author?.name || 'Staff' },
          { label: 'Date', value: String(n.createdAt || n.created_at || '').slice(0, 10) },
          { label: 'Message', value: n.message },
        ]);
      });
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
  return `<span style="width:${size}px;height:${size}px;border-radius:50%;background:var(--primary-soft);color:var(--primary);font-size:${Math.round(size * 0.38)}px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;">${escapeHtml(getInitials(user?.name || 'U'))}</span>`;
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
      logoEl.textContent = getInitials(c.shortCode || c.instituteName || 'MI');
    }
  }
  const nameWords = String(c.instituteName || 'My Institute').trim().split(/\s+/).filter(Boolean);
  const firstWord = nameWords[0] || 'Institute';
  const restWords = nameWords.slice(1).join(' ');
  const brandNameEl = document.getElementById('schoolBrandName');
  if (brandNameEl) brandNameEl.textContent = firstWord;
  const brandSessionEl = document.getElementById('schoolBrandSession');
  if (brandSessionEl) {
    brandSessionEl.textContent = restWords;
    brandSessionEl.style.display = restWords ? 'block' : 'none';
  }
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
  const list = Array.isArray(fields) ? [...fields] : [];
  if (list.length > 1) {
    let maxIdx = 0;
    let maxLen = -1;
    list.forEach((f, idx) => {
      const len = String(f.value || 'N/A').length;
      if (len > maxLen) {
        maxLen = len;
        maxIdx = idx;
      }
    });
    if (maxIdx !== list.length - 1) {
      const [longest] = list.splice(maxIdx, 1);
      list.push(longest);
    }
  }
  const hasSingleLast = list.length % 2 === 1;
  const html = `
    <div class="profile-grid">
      ${list
        .map(
          (f, idx) => `
          <div class="profile-field"${hasSingleLast && idx === list.length - 1 ? ' style="grid-column:1 / -1;"' : ''}>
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
      <button type="button" id="confirmCancelBtn" class="btn btn-accent">Cancel</button>
      <button type="button" id="confirmActionBtn" class="btn btn-primary">Yes, Confirm</button>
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

  const getRows = () => Array.from(tbody.querySelectorAll('tr')).filter((r) => !r.querySelector('.empty-state'));

  if (!table.classList.contains('tt-matrix-table')) {
    const headerTexts = headers.map((h) => h.textContent.trim());
    getRows().forEach((tr) => {
      Array.from(tr.children).forEach((td, idx) => {
        if (td.tagName === 'TD' && !td.dataset.label) {
          td.dataset.label = headerTexts[idx] || '';
        }
      });
    });
  }

  const normalizeEmptyCells = () => {
    const dataRows = getRows();
    if (!dataRows.length) return;
    const isCellEmpty = (td) => {
      if (!td) return false;
      if (td.querySelector('input, select, textarea, button, a, img, svg')) return false;
      const txt = td.textContent.trim();
      return txt === '' || txt === '-' || txt === '—';
    };
    const colCount = headers.length;
    const colHasValue = new Array(colCount).fill(false);
    dataRows.forEach((tr) => {
      for (let c = 0; c < colCount; c++) {
        const td = tr.children[c];
        if (td && !isCellEmpty(td) && td.textContent.trim().toLowerCase() !== 'n/a') {
          colHasValue[c] = true;
        }
      }
    });
    dataRows.forEach((tr) => {
      for (let c = 0; c < colCount; c++) {
        const td = tr.children[c];
        if (isCellEmpty(td)) {
          td.innerHTML = colHasValue[c]
            ? '<span class="muted">N/A</span>'
            : '<span class="muted">No data</span>';
        }
      }
    });
  };
  normalizeEmptyCells();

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
          <button type="button" class="cal-top-arrow" data-pg="-1" aria-label="Previous page" ${currentPage <= 1 ? 'disabled' : ''}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg></button>
          <span style="font-weight:600;color:var(--text);">Page ${currentPage} of ${totalPages}</span>
          <button type="button" class="cal-top-arrow" data-pg="1" aria-label="Next page" ${currentPage >= totalPages ? 'disabled' : ''}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg></button>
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

  table._refreshPaging = () => {
    currentPage = 1;
    renderPage();
  };
  renderPage();
}

function enhanceAllTables(root) {
  if (!root) return;
  root.querySelectorAll('.row-action-wrap').forEach((wrap) => {
    const menu = wrap.querySelector('.row-action-menu');
    if (!menu) return;
    const items = Array.from(menu.children).filter((el) => el.classList?.contains('row-action-item'));
    if (!items.length && wrap.closest('#feeRecordsPane')) wrap.remove();
    if (items.length === 1) {
      const only = items[0];
      only.classList.remove('row-action-item');
      only.classList.add('card-text-link');
      if (only.classList.contains('danger')) {
        only.classList.remove('danger');
        only.style.color = 'var(--danger-text)';
      } else {
        only.classList.add('primary');
      }
      only.style.display = 'inline-block';
      wrap.replaceWith(only);
    }
  });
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
  syllabus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>',
  ptm: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
  calendar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
  attendance: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>',
  notices: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>',
  assignments: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/></svg>',
  quizzes: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="M9 14l2 2 4-4"/></svg>',
  results: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg>',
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

function navigateToTab(tabId) {
  const map = {
    students: ['people', 'peopleSubTab', 'students'],
    users: ['people', 'peopleSubTab', 'teachers'],
    teachers: ['people', 'peopleSubTab', 'teachers'],
    admins: ['people', 'peopleSubTab', 'admins'],
    groups: ['academics', 'academicsSubTab', 'groups'],
    subjects: ['academics', 'academicsSubTab', 'subjects'],
    timetable: ['academics', 'academicsSubTab', 'timetable'],
    syllabus: ['academics', 'academicsSubTab', 'syllabus'],
    ptm: ['slots', 'slotsSubTab', 'ptm'],
    doubt: ['slots', 'slotsSubTab', 'doubt'],
    assignments: ['tasks', 'tasksSubTab', 'assignments'],
    quizzes: ['tasks', 'tasksSubTab', 'quizzes'],
    results: ['results', 'resultsSubTab', 'results'],
    exams: ['results', 'resultsSubTab', 'exams'],
    notices: ['communication', 'communicationSubTab', 'notices'],
    documents: ['communication', 'communicationSubTab', 'documents'],
    certificates: ['communication', 'communicationSubTab', 'certificates'],
    cert_templates: ['communication', 'communicationSubTab', 'cert_templates'],
    settings: ['account', 'accountSubTab', 'settings'],
  };
  if (map[tabId]) {
    const [mainTab, subKey, subVal] = map[tabId];
    state.activeTab = mainTab;
    state[subKey] = subVal;
  } else {
    state.activeTab = tabId;
  }
  renderSidebar();
  loadActiveTab();
}

function getSidebarTabs() {
  const tabs = [{ id: 'overview', label: 'Overview', icon: 'overview' }];

  if (hasPerm('users:read') || hasPerm('users:read_assigned') || hasPerm('users:manage')) {
    tabs.push({ id: 'people', label: hasPerm('users:manage') ? 'People & Access' : 'Students', icon: 'users' });
  }
  if (hasPerm('groups:read') || hasPerm('timetable:read') || hasPerm('syllabus:read')) {
    tabs.push({ id: 'academics', label: 'Academics', icon: 'groups' });
  }
  if (hasPerm('calendar:read')) {
    tabs.push({ id: 'calendar', label: 'Academic Calendar', icon: 'calendar' });
  }
  if (hasPerm('ptm:read')) {
    tabs.push({ id: 'slots', label: 'PTM & Doubt Slots', icon: 'ptm' });
  }
  if (isModuleOn('attendance') && (hasPerm('attendance:mark') || hasPerm('attendance:read_all') || hasPerm('attendance:read_assigned') || hasPerm('attendance:read_own'))) {
    tabs.push({ id: 'attendance', label: 'Attendance', icon: 'attendance' });
  }
  const hasTasks =
    (isModuleOn('assignments') && (hasPerm('assignments:manage') || hasPerm('assignments:submit'))) ||
    (isModuleOn('quizzes') && (hasPerm('quizzes:manage') || hasPerm('quizzes:attempt')));
  if (hasTasks) {
    tabs.push({ id: 'tasks', label: 'Assignments & Quizzes', icon: 'assignments' });
  }
  if (isModuleOn('results') && (hasPerm('results:manage') || hasPerm('results:manage_assigned') || hasPerm('results:read_own'))) {
    tabs.push({ id: 'results', label: 'Exams & Results', icon: 'results' });
  }
  const hasComm =
    (isModuleOn('notices') && hasPerm('notices:read')) ||
    (isModuleOn('documents') && hasPerm('documents:read')) ||
    (isModuleOn('certificates') && (hasPerm('certificates:approve') || hasPerm('certificates:request') || hasPerm('certificates:read_own')));
  if (hasComm) {
    tabs.push({ id: 'communication', label: 'Notices & Docs', icon: 'notices' });
  }
  if (isModuleOn('fees') && (hasPerm('fees:manage') || hasPerm('fees:read_all') || hasPerm('fees:read_own'))) {
    tabs.push({ id: 'fees', label: hasPerm('salary:manage') ? 'Fees & Payroll' : 'Fees & Receipts', icon: 'fees' });
  }
  if (hasPerm('salary:read_own') && !hasPerm('salary:manage')) {
    tabs.push({ id: 'salary', label: 'My Salary', icon: 'fees' });
  }
  if (hasPerm('reports:read')) {
    tabs.push({ id: 'reports', label: 'Reports & Audit', icon: 'reports' });
  }

  tabs.push({ id: 'account', label: hasPerm('settings:write') ? 'Account & Settings' : 'My Account', icon: 'account' });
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

function progressRings(metrics) {
  const colors = ['var(--primary)', 'var(--teal)', 'var(--violet)'];
  return `<div class="progress-rings">
    <svg viewBox="0 0 140 140" aria-hidden="true">
      ${metrics.map(([, value], i) => {
        const radius = 61 - 14 * i;
        const pct = Math.max(0, Math.min(Number(value) || 0, 100));
        return `<circle cx="70" cy="70" r="${radius}" stroke="#edf1f8"/>
          <circle cx="70" cy="70" r="${radius}" stroke="${colors[i]}" pathLength="100"
            stroke-dasharray="${pct} 100" transform="rotate(-90 70 70)"/>`;
      }).join('')}
    </svg>
    <dl>${metrics.map(([label, value], i) => `<div>
      <dt><i style="background:${colors[i]}"></i>${escapeHtml(label)}</dt>
      <dd>${value == null ? '—' : escapeHtml(String(value)) + '%'}</dd>
    </div>`).join('')}</dl>
  </div>`;
}

async function renderOverview() {
  const viewId = activeViewId;
  const c = state.config;
  setHeader('Overview', `${L('session', 'Session')} ${c.academicSession}  ·  ${c.grading.toUpperCase()} grading`);
  const canViewSchedule = hasPerm('timetable:read');
  const [dash, timetable] = await Promise.all([
    apiRequest('/api/reports/dashboard'),
    canViewSchedule ? apiRequest('/api/timetable') : Promise.resolve({ items: [] }),
  ]);
  if (viewId !== activeViewId) return;

  const m = dash.metrics || {};
  const admin = dash.scope === 'admin';
  const teacher = dash.scope === 'teacher';
  const now = new Date();
  const weekday = now.toLocaleDateString('en-US', { weekday: 'long' });
  const date = now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const slots = (timetable.items || []).filter(s => s.day_of_week === weekday);
  const money = amount => '₹' + Number(amount ?? 0).toLocaleString('en-IN');
  const percent = value => `${value ?? 0}%`;
  const groups = L('groupPlural', 'Groups');
  const subjects = L('subjectPlural', 'Subjects');
  const syllabus = `${m.syllabusCompleted ?? 0} of ${m.syllabusTotal ?? 0} topics`;
  const leaves = `${m.pendingLeaves ?? 0} pending leave requests`;
  const salary = m.latestSalary;
  const stats = admin ? [
    ['users', 'Total students', m.totalStudents, `${m.totalTeachers} teachers`, `${m.totalGroups} ${groups}  ·  ${m.totalSubjects} ${subjects}`],
    ['attendance', 'Attendance', percent(m.attendanceAverage), `Teachers  ·  ${percent(m.teacherAttendanceAverage)}`, leaves],
    ['fees', 'Fees collected', money(m.feesCollected), `${money(m.feesDue)} outstanding`, `${money(m.salariesPending)} payroll due`],
    ['syllabus', 'Syllabus covered', percent(m.syllabusPercent), syllabus, `${m.totalExams} exams  ·  ${m.totalCertificates} certificates`],
  ] : teacher ? [
    ['groups', `Assigned ${groups}`, m.assignedGroups, `${m.assignedStudents} students`, `${m.assignedSubjects} ${subjects}`],
    ['attendance', 'Student attendance', percent(m.attendanceAverage), `My attendance  ·  ${percent(m.myAttendanceAverage)}`, leaves],
    ['fees', 'Latest salary', salary ? money(salary.net_salary) : '—', salary?.month || 'No payroll yet', salary?.status],
    ['syllabus', 'Syllabus covered', percent(m.syllabusPercent), syllabus, `${m.myOpenSlots} open slots  ·  ${m.myBookedSlots} booked`],
  ] : [
    ['attendance', 'My attendance', percent(m.attendanceAverage), m.groupName || 'Unassigned', `Leave  ·  ${m.approvedLeaves ?? 0} approved, ${m.pendingLeaves ?? 0} pending`],
    ['fees', 'Fees paid', money(m.feesPaid), `${money(m.feesDue)} outstanding`],
    ['syllabus', 'Syllabus covered', percent(m.syllabusPercent), syllabus, `${m.examsCount ?? 0} exams  ·  ${percent(m.examPercent)} average`],
    ['certificates', 'Certificates', m.certificatesCount, `Assignments  ·  ${m.submissionsCount ?? 0}/${m.assignmentsCount ?? 0}`, `Quizzes  ·  ${m.quizAttemptsCount ?? 0}/${m.quizzesCount ?? 0}`],
  ];

  const paid = Number((admin ? m.feesCollected : m.feesPaid) ?? 0);
  const total = paid + Number(m.feesDue ?? 0);
  const progress = [
    [admin || teacher ? 'Student attendance' : 'My attendance', m.attendanceAverage],
    ['Syllabus covered', m.syllabusTotal ? m.syllabusPercent : null],
    teacher ? ['My attendance', m.myAttendanceAverage] :
      [admin ? 'Fees collected' : 'Fees paid', total ? Math.round(paid * 100 / total) : null],
  ];
  const details = admin ? [
    ['Assignments', m.totalAssignments], ['Quizzes', m.totalQuizzes], ['Notices', m.totalNotices],
    ['Pending certificates', m.pendingCertificates], ['Open slots', m.openSlots], ['Booked slots', m.bookedSlots],
    ['Salaries paid', money(m.salariesPaid)],
  ] : teacher ? [
    ['Exams', m.examsCount], ['Assignments', m.assignmentsCount], ['Quizzes', m.quizzesCount],
  ] : [['Attendance threshold', percent(c.lowAttendanceThreshold)], ['Booked slots', m.bookedSlots]];

  const actions = [];
  if (isModuleOn('attendance') && hasPerm('attendance:mark')) actions.push(['attendance', 'Mark attendance', 'attendance']);
  if (hasPerm('users:manage')) actions.push(['students', 'Enroll student', 'users']);
  if (isModuleOn('fees') && hasPerm('fees:manage')) actions.push(['fees', 'Record payment', 'fees']);
  if (isModuleOn('notices') && (hasPerm('notices:manage') || hasPerm('notices:create'))) actions.push(['notices', 'Publish notice', 'notices']);
  if (canViewSchedule) actions.push(['timetable', 'Timetable']);
  if (!admin && hasPerm('calendar:read')) actions.push(['calendar', 'Calendar', 'calendar']);

  document.getElementById('viewContainer').innerHTML = `
    <section class="welcome">
      <div>${ICONS.calendar} ${escapeHtml(date)}</div>
      <h1>Welcome back, ${escapeHtml(state.user.name.trim())}!</h1>
      <p>${escapeHtml(c.instituteName)} · ${admin ? 'Administration' : teacher ? 'Teacher portal' : 'Student portal'}</p>
    </section>
    <div class="quick-actions">${actions.map(([tab, label, icon], index) =>
      `<button type="button" class="btn quick-nav-btn ${index ? 'btn-secondary' : 'btn-primary'}" data-tab="${tab}">${icon ? ICONS[icon] : ''}${label}</button>`
    ).join('')}</div>
    <div class="stats-grid">${stats.map(([icon, label, value, line, extra]) => `
      <div class="stat-card">
        <div class="stat-top"><span class="stat-icon">${ICONS[icon]}</span><span class="stat-label">${escapeHtml(label)}</span></div>
        <div class="stat-value">${escapeHtml(String(value ?? 0))}</div>
        <div class="stat-sub">${escapeHtml(line)}${extra ? `<br>${escapeHtml(extra)}` : ''}</div>
      </div>`).join('')}
    </div>
    <div class="overview-panels">
      <section class="card">
        <div class="card-header"><h3>Progress overview</h3></div>
        ${progressRings(progress)}
      </section>
      ${canViewSchedule ? `<section class="card">
        <div class="card-header"><h3>Today’s schedule</h3>
          <button type="button" class="btn quick-nav-btn" data-tab="timetable">Full timetable</button>
        </div>
        <div class="schedule-list">${slots.length ? slots.map(s => `
          <div class="schedule-row">
            <time>${escapeHtml(s.period_time)}</time>
            <div><strong>${escapeHtml(s.subject?.name || 'Subject')}</strong>
              <p>${escapeHtml([s.group?.name, s.teacher?.name].filter(Boolean).join(' · '))}</p>
            </div>
          </div>`).join('') : `<div class="schedule-empty">${ICONS.calendar}No classes scheduled for ${weekday}.</div>`}
        </div>
      </section>` : ''}
    </div>
    <section class="card">
      <div class="card-header"><h3>${admin ? 'Institute activity' : 'My activity'}</h3></div>
      <dl class="activity-list">${details.map(([label, value]) => `<div><dt>${label}</dt><dd>${escapeHtml(String(value ?? 0))}</dd></div>`).join('')}</dl>
    </section>
  `;

  document.querySelectorAll('.quick-nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      navigateToTab(btn.dataset.tab);
    });
  });
}

async function renderGroupsTab(subMode = 'groups') {
  const viewId = activeViewId;
  const gLabel = L('group', 'Group');
  const gPlural = L('groupPlural', 'Groups');
  const sLabel = L('subject', 'Subject');
  const sPlural = L('subjectPlural', 'Subjects');
  const secLabel = L('section', 'Section');
  const canManage = hasPerm('groups:manage');

  setHeader(
    subMode === 'subjects' ? sPlural : gPlural,
    subMode === 'subjects'
      ? `Manage ${sPlural.toLowerCase()}`
      : `Manage ${gPlural.toLowerCase()}, ${secLabel.toLowerCase()}s, and teacher assignments`
  );

  const [groupsRes, subjectsRes, usersRes] = await Promise.all([
    apiList('/api/groups?limit=100'),
    apiList('/api/subjects?limit=100'),
    hasPerm('users:read') ? apiList('/api/users?role=teacher&limit=100') : Promise.resolve({ items: [] }),
  ]);
  if (viewId !== activeViewId) return;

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
            <div class="row-action-wrap">
              <button type="button" class="card-text-link primary row-action-toggle">View</button>
              <div class="row-action-menu">
                <button type="button" class="row-action-item grp-info-btn" data-id="${g.id}">Info</button>
                ${manual.share('Please check your class updates.', g.id)}
                ${canManage && manual.enabled() ? manual.addGroup(g.id) : ''}
                ${canManage ? editButton('groups', g) : ''}
                ${canManage && g.teacherAssignments?.length ? `<button type="button" class="row-action-item edit-teachers-btn" data-id="${g.id}">Edit teachers</button>` : ''}
                ${canManage ? `<button type="button" class="row-action-item danger grp-archive-btn" data-id="${g.id}">Archive</button>` : ''}
              </div>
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
        ${
          canManage
            ? `<td>
                <div class="row-action-wrap">
                  <button type="button" class="card-text-link primary row-action-toggle">View</button>
                  <div class="row-action-menu">
                    ${editButton('subjects', s)}
                    <button type="button" class="row-action-item danger del-sub-btn" data-id="${s.id}">Delete</button>
                  </div>
                </div>
              </td>`
            : ''
        }
      </tr>`
    )
    .join('');

  const groupOpts = groups.map((g) => `<option value="${g.id}">${escapeHtml(g.name)} ${g.section ? `(${escapeHtml(g.section)})` : ''}</option>`).join('');
  const subOpts = subjects.map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('');
  const tchOpts = teachers.map((t) => `<option value="${t.id}">${escapeHtml(t.name)}</option>`).join('');

  const groupFormCard = canManage
    ? `
      <div class="card">
        <div class="card-header"><h3>Create ${escapeHtml(gLabel)}</h3></div>
        <form id="createGroupForm" class="form-grid">
          <div class="form-group"><label>${escapeHtml(gLabel)} Name</label><input name="name" class="form-control" placeholder="e.g. ${escapeHtml(gLabel)} 1" required /></div>
          <div class="form-group"><label>${escapeHtml(secLabel)}</label><input name="section" class="form-control" placeholder="e.g. A" /></div>
          <div class="form-group"><label>${escapeHtml(L('session', 'Session'))}</label><input name="academic_session" class="form-control" value="${escapeHtml(state.config.academicSession)}" required /></div>
          <div class="form-group"><button type="submit" class="btn btn-primary btn-full">Create ${escapeHtml(gLabel)}</button></div>
        </form>
      </div>`
    : '';

  const assignTeacherCard = canManage
    ? `
      <div class="card">
        <div class="card-header"><h3>Assign Teacher</h3></div>
        <form id="assignTeacherForm" class="form-grid">
          <div class="form-group"><label>${escapeHtml(gLabel)}</label><select name="group_id" class="form-control" required>${groupOpts}</select></div>
          <div class="form-group"><label>${escapeHtml(sLabel)}</label><select name="subject_id" class="form-control" required>${subOpts}</select></div>
          <div class="form-group"><label>Teacher</label><select name="teacher_id" class="form-control" required>${tchOpts}</select></div>
          <div class="form-group"><button type="submit" class="btn btn-primary btn-full">Assign Teacher</button></div>
        </form>
      </div>`
    : '';

  const subjectFormCard = canManage
    ? `
      <div class="card">
        <div class="card-header"><h3>Create ${escapeHtml(sLabel)}</h3></div>
        <form id="createSubjectForm" class="form-grid">
          <div class="form-group"><label>${escapeHtml(sLabel)} Name</label><input name="name" class="form-control" placeholder="e.g. Mathematics" required /></div>
          <div class="form-group"><label>Code</label><input name="code" class="form-control" placeholder="e.g. MATH-101" /></div>
          <div class="form-group"><button type="submit" class="btn btn-primary btn-full">Add ${escapeHtml(sLabel)}</button></div>
        </form>
      </div>`
    : '';

  if (subMode === 'subjects') {
    document.getElementById('viewContainer').innerHTML = `
      ${subjectFormCard}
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
  } else {
    document.getElementById('viewContainer').innerHTML = `
      ${groupFormCard}
      ${assignTeacherCard}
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
    `;
  }

  attachTableFilter('grpTable', 'grpSearch');
  document.querySelectorAll('.edit-teachers-btn').forEach((button) => {
    button.addEventListener('click', () => {
      const group = groups.find((g) => g.id === Number(button.dataset.id));
      const options = teachers.filter((t) => t.is_active).map((t) => [t.id, t.name]);
      const rows = group.teacherAssignments.map((a) => {
        const context = [group.name, group.section, a.subject?.name].filter(Boolean).join(' / ');
        return '<tr><td>' + escapeHtml(a.subject?.name) + '</td><td>' + escapeHtml(a.teacher?.name)
          + '</td><td>' + editButton('groups/teachers', a, true, { teachers: options, context }) + '</td></tr>';
      }).join('');
      openModal('Edit teachers', '<p class="muted">This changes group access. Existing timetable slots are edited separately.</p>'
        + '<div class="table-wrap"><table><thead><tr><th>Subject</th><th>Teacher</th><th>Action</th></tr></thead><tbody>'
        + rows + '</tbody></table></div>');
    });
  });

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
  const viewId = activeViewId;
  const gLabel = L('group', 'Group');
  const rollLabel = L('rollLabel', 'Roll Number');
  const guardLabel = L('guardianLabel', 'Guardian');
  const showParent = state.config.parentContact;
  const canManage = hasPerm('users:manage');

  setHeader('Students', canManage ? `Enroll, import, promote, or transfer students` : `Students enrolled in your assigned ${L('groupPlural', 'groups').toLowerCase()}`);

  const [studentsRes, groupsRes] = await Promise.all([
    apiList('/api/users/students?limit=100'),
    apiList('/api/groups?limit=100'),
  ]);
  if (viewId !== activeViewId) return;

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
            <div class="row-action-wrap">
              <button type="button" class="card-text-link primary row-action-toggle">View</button>
              <div class="row-action-menu">
                ${manual.direct(s, 'Hello ' + s.user?.name + ', please check your portal for updates.')}
                <button type="button" class="row-action-item stu-info-btn" data-id="${s.id}">Info</button>
                ${canManage ? `<button type="button" class="row-action-item stu-photo-btn" data-uid="${s.user?.id}" data-name="${escapeHtml(s.user?.name)}">Photo</button>` : ''}
                ${canManage ? editButton('users', { ...s, ...s.user, id: s.user_id }) : ''}
                ${canManage ? `<button type="button" class="row-action-item stu-move-btn" data-id="${s.id}">Promote / Transfer</button>` : ''}
              </div>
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
          <div style="display:flex;gap:16px;flex-wrap:wrap;align-items:center;">
            <button type="button" id="openBulkPromoteBtn" class="card-text-link primary">Bulk Promote</button>
            <button type="button" id="openCsvImportBtn" class="card-text-link primary">Bulk CSV Import</button>
          </div>
        </div>
        <form id="enrollStudentForm" class="form-grid">
          <div class="form-group"><label>Full Name</label><input name="name" class="form-control" placeholder="e.g. Aashutosh Kumar" required /></div>
          <div class="form-group"><label>Email</label><input name="email" type="email" class="form-control" placeholder="e.g. student@institute.edu" required /></div>
          <div class="form-group"><label>Phone</label><input name="phone" class="form-control" placeholder="e.g. 9876543210" /></div>
          <div class="form-group"><label>Password</label><input name="password" type="password" class="form-control" minlength="6" placeholder="Min 6 characters" required /></div>
          <div class="form-group"><label>${escapeHtml(rollLabel)}</label><input name="roll_number" class="form-control" placeholder="e.g. ACI-001" required /></div>
          <div class="form-group"><label>${escapeHtml(gLabel)}</label><select name="group_id" class="form-control"><option value="">Select ${escapeHtml(gLabel)}</option>${groupOpts}</select></div>
          ${showParent ? `<div class="form-group"><label>${escapeHtml(guardLabel)} Name</label><input name="guardian_name" class="form-control" placeholder="e.g. Rajesh Kumar" /></div>` : ''}
          ${showParent ? `<div class="form-group"><label>${escapeHtml(guardLabel)} Phone</label><input name="guardian_phone" class="form-control" placeholder="e.g. 9876543211" /></div>` : ''}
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

  document.getElementById('openBulkPromoteBtn')?.addEventListener('click', () => {
    if (groups.length < 2) {
      return showFeedback(`Create at least two ${L('groupPlural', 'groups').toLowerCase()} before bulk promoting`, 'error');
    }
    const modalHtml = `
      <form id="bulkPromoteForm" style="display:flex;flex-direction:column;gap:14px;">
        <div class="form-grid" style="align-items:start;">
          <div class="form-group">
            <label>From ${escapeHtml(gLabel)}</label>
            <select id="bpSourceGroup" class="form-control" required>${groupOpts}</select>
          </div>
          <div class="form-group">
            <label>To Next ${escapeHtml(gLabel)}</label>
            <select id="bpTargetGroup" class="form-control" required>${groupOpts}</select>
          </div>
          <div class="form-group" style="grid-column:1 / -1;">
            <label>New Academic Session (Optional)</label>
            <input id="bpSession" class="form-control" placeholder="e.g. 2027-28" />
          </div>
        </div>
        <div style="background:var(--surface);border:1px solid var(--surface-border);border-radius:14px;padding:14px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <strong>Students to Promote</strong>
            <label style="display:flex;align-items:center;gap:6px;font-size:13px;cursor:pointer;">
              <input type="checkbox" id="bpSelectAll" checked /> Select All
            </label>
          </div>
          <div id="bpStudentList" style="max-height:180px;overflow-y:auto;display:flex;flex-direction:column;gap:6px;"></div>
        </div>
        <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;">
          <input type="checkbox" id="bpArchiveSource" />
          Archive source ${escapeHtml(gLabel.toLowerCase())} after promotion
        </label>
        <div class="modal-actions">
          <button type="button" id="cancelBulkPromote" class="btn btn-accent">Cancel</button>
          <button type="submit" class="btn btn-primary">Confirm Bulk Promote</button>
        </div>
      </form>
    `;
    openModal(`Bulk Promote ${L('group', 'Group')}`, modalHtml);

    const srcEl = document.getElementById('bpSourceGroup');
    const tgtEl = document.getElementById('bpTargetGroup');
    if (groups.length >= 2 && tgtEl) tgtEl.value = String(groups[1].id);

    const renderSourceStudents = () => {
      const listEl = document.getElementById('bpStudentList');
      const selAllEl = document.getElementById('bpSelectAll');
      const srcId = srcEl.value;
      const matching = students.filter((s) => String((s.enrollments || [])[0]?.group_id || '') === String(srcId));
      if (!matching.length) {
        listEl.innerHTML = `<div class="muted" style="font-size:13px;">No active students in this ${escapeHtml(gLabel.toLowerCase())}</div>`;
        if (selAllEl) selAllEl.checked = false;
        return;
      }
      if (selAllEl) selAllEl.checked = true;
      listEl.innerHTML = matching
        .map(
          (s) => `
          <label style="display:flex;align-items:center;gap:8px;font-size:13px;padding:4px 6px;border-radius:6px;cursor:pointer;">
            <input type="checkbox" class="bp-stu-cb" value="${s.id}" checked />
            <span>${escapeHtml(s.user?.name || 'Student')} (${escapeHtml(s.roll_number)})</span>
          </label>`
        )
        .join('');
    };

    renderSourceStudents();
    srcEl?.addEventListener('change', renderSourceStudents);
    document.getElementById('bpSelectAll')?.addEventListener('change', (e) => {
      document.querySelectorAll('.bp-stu-cb').forEach((cb) => {
        cb.checked = e.target.checked;
      });
    });
    document.getElementById('cancelBulkPromote')?.addEventListener('click', closeModal);
    document.getElementById('bulkPromoteForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const selectedIds = Array.from(document.querySelectorAll('.bp-stu-cb:checked')).map((cb) => Number(cb.value));
      if (!selectedIds.length) {
        return showFeedback('Select at least one student to promote', 'error');
      }
      try {
        const res = await apiRequest('/api/users/students/bulk-promote', {
          method: 'POST',
          body: JSON.stringify({
            source_group_id: Number(srcEl.value),
            target_group_id: Number(tgtEl.value),
            student_ids: selectedIds,
            academic_session: document.getElementById('bpSession').value.trim() || undefined,
            archive_source: Boolean(document.getElementById('bpArchiveSource')?.checked),
          }),
        });
        showFeedback(res.message);
        closeModal();
        loadActiveTab();
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });
  });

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
            <button type="button" id="cancelStuPhoto" class="btn btn-accent">Cancel</button>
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
          Each student needs a password of at least six characters. Paste CSV with header: <code>name,email,phone,roll_number,group_id,guardian_name,guardian_phone,password</code>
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
            <button type="button" id="cancelCsvBtn" class="btn btn-accent">Cancel</button>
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
                <button type="button" id="cancelMoveBtn" class="btn btn-accent">Cancel</button>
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

async function renderUsersTab(roleFilter = null) {
  const viewId = activeViewId;
  const heading = roleFilter === 'admin' ? 'Admins' : roleFilter === 'teacher' ? 'Teachers' : 'Users & Staff';
  setHeader(heading, 'Manage admins, teachers, multi-role accounts, and soft-deleted recovery');
  const res = await apiList('/api/users?limit=100&includeDeleted=true');
  if (viewId !== activeViewId) return;
  const allUsers = res.items || [];
  const users = roleFilter ? allUsers.filter((u) => Array.isArray(u.roles) && u.roles.includes(roleFilter)) : allUsers;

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
            <div class="row-action-wrap">
              <button type="button" class="card-text-link primary row-action-toggle">View</button>
              <div class="row-action-menu">
                <button type="button" class="row-action-item usr-info-btn" data-id="${u.id}">Info</button>
                ${
                  isDeleted
                    ? `<button type="button" class="row-action-item usr-restore-btn" data-id="${u.id}">Restore</button>`
                    : `<button type="button" class="row-action-item usr-edit-btn" data-id="${u.id}">Edit</button>
                       ${u.id !== state.user.id ? `<button type="button" class="row-action-item danger usr-del-btn" data-id="${u.id}">Delete</button>` : ''}`
                }
              </div>
            </div>
          </td>
        </tr>`;
    })
    .join('');

  const formTitle = roleFilter === 'teacher' ? 'Create Teacher' : roleFilter === 'admin' ? 'Create Admin' : 'Create Staff';

  document.getElementById('viewContainer').innerHTML = `
    <div class="card">
      <div class="card-header"><h3>${formTitle}</h3></div>
      <form id="createStaffForm" class="form-grid">
        <div class="form-group"><label>Full Name</label><input name="name" class="form-control" placeholder="e.g. Prof. Aarav Mehta" required /></div>
        <div class="form-group"><label>Email</label><input name="email" type="email" class="form-control" placeholder="e.g. teacher@institute.edu" required /></div>
        <div class="form-group"><label>Phone</label><input name="phone" class="form-control" placeholder="e.g. 9876543210" /></div>
        <div class="form-group"><label>Password</label><input name="password" type="password" class="form-control" minlength="6" placeholder="Min 6 characters" required /></div>
        <div class="form-group" style="grid-column:1 / -1;">
          <label>Assign Roles</label>
          <div class="role-check-group">
            <label class="role-check-pill"><input type="checkbox" class="new-role-cb" value="teacher" ${roleFilter !== 'admin' ? 'checked' : ''} ${roleFilter === 'teacher' ? 'onclick="return false;"' : ''} /> <span>Teacher</span></label>
            <label class="role-check-pill"><input type="checkbox" class="new-role-cb" value="admin" ${roleFilter === 'admin' ? 'checked' : ''} ${roleFilter === 'admin' ? 'onclick="return false;"' : ''} /> <span>Admin</span></label>
          </div>
        </div>
        <div class="form-group"><button type="submit" class="btn btn-primary btn-full">Create Account</button></div>
      </form>
    </div>

    <div class="card">
      <div class="card-header"><h3>All ${escapeHtml(heading)}</h3></div>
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
             <div class="role-check-group">
               <label class="role-check-pill"><input type="checkbox" class="edit-role-cb" value="admin" ${u.roles.includes('admin') ? 'checked' : ''} /> <span>Admin</span></label>
               <label class="role-check-pill"><input type="checkbox" class="edit-role-cb" value="teacher" ${u.roles.includes('teacher') ? 'checked' : ''} /> <span>Teacher</span></label>
             </div>
           </div>`;
      const html = `
        <form id="editUserAvatarForm" style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;padding:12px;border-radius:12px;background:var(--surface);border:1px solid var(--surface-border);margin-bottom:16px;">
          ${avatarBadgeHtml(u, 48)}
          <div style="flex:0 1 280px;min-width:190px;">
            <input name="avatar" type="file" accept="image/png,image/jpeg,image/webp" class="form-control" required />
          </div>
          <button type="submit" class="btn btn-secondary btn-sm">Upload Photo</button>
        </form>
        <form id="editUsrForm" class="form-grid">
          <div class="form-group"><label>Name</label><input name="name" class="form-control" value="${escapeHtml(u.name)}" required /></div>
          <div class="form-group"><label>Email</label><input name="email" type="email" class="form-control" value="${escapeHtml(u.email)}" required /></div>
          <div class="form-group"><label>Phone</label><input name="phone" class="form-control" placeholder="e.g. 9876543210" value="${escapeHtml(u.phone || '')}" /></div>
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
              <button type="button" id="cancelEditUsr" class="btn btn-accent">Cancel</button>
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
  const viewId = activeViewId;
  const gLabel = L('group', 'Group');
  const sLabel = L('subject', 'Subject');
  const canManage = hasPerm('timetable:manage');
  setHeader('Timetable', `Weekly schedule for ${L('groupPlural', 'groups').toLowerCase()}`);

  const [ttRes, groupsRes, subjectsRes, usersRes] = await Promise.all([
    apiRequest('/api/timetable'),
    hasPerm('groups:read') ? apiList('/api/groups?limit=100') : Promise.resolve({ items: [] }),
    hasPerm('subjects:read') ? apiList('/api/subjects?limit=100') : Promise.resolve({ items: [] }),
    hasPerm('users:read') ? apiList('/api/users?role=teacher&limit=100') : Promise.resolve({ items: [] }),
  ]);
  if (viewId !== activeViewId) return;

  const timetableChoices = {
    groups: groupsRes.items.map((g) => [g.id, [g.name, g.section].filter(Boolean).join(' ')]),
    subjects: subjectsRes.items.map((s) => [s.id, s.name]),
    teachers: usersRes.items.map((t) => [t.id, t.name]),
  };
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
        ${
          canManage
            ? `<td>
                <div class="row-action-wrap">
                  <button type="button" class="card-text-link primary row-action-toggle">View</button>
                  <div class="row-action-menu">
                    ${manual.share('Please check your timetable.', s.group_id)}
                    ${editButton('timetable', s, false, timetableChoices)}
                    <button type="button" class="row-action-item danger del-tt-btn" data-id="${s.id}">Delete</button>
                  </div>
                </div>
              </td>`
            : ''
        }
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
  function slotActions(slot) {
    if (!canManage) return '';
    return `<div class="tt-slot-actions">
      ${editButton('timetable', slot, true, timetableChoices)}
      <button type="button" class="card-text-link del-tt-btn" data-id="${slot.id}">Delete</button>
    </div>`;
  }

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
                    ${slotActions(s)}
                  </div>`;
                })
                .join('')
            : '<div class="empty-state" style="padding:18px 8px;">No classes</div>';
          return `
            <div class="tt-day-group">
              <h4 class="tt-day-heading">${day}</h4>
              <div class="tt-day-col">
                ${cards}
              </div>
            </div>`;
        })
        .join('')}
    </div>
  `;

  const parseTimeMins = (str) => {
    const m = String(str || '').match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
    if (!m) return 9999;
    let h = Number(m[1]) % 12;
    if (m[3].toUpperCase() === 'PM') h += 12;
    return h * 60 + Number(m[2]);
  };
  const uniqueTimes = Array.from(new Set(slots.map((s) => s.period_time).filter(Boolean))).sort(
    (a, b) => parseTimeMins(a) - parseTimeMins(b)
  );
  const matrixHtml = uniqueTimes.length
    ? `
      <div class="table-wrap">
        <table class="tt-matrix-table">
          <thead>
            <tr>
              <th></th>
              ${days.map((d) => `<th>${d}</th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${uniqueTimes
              .map((timeKey) => {
                const tParts = String(timeKey).split(/\s*-\s*/);
                const timeHtml = tParts.length === 2
                  ? `<div style="color:var(--text);font-weight:700;">${escapeHtml(tParts[0])}</div><div style="color:var(--muted);font-weight:500;font-size:11.5px;margin-top:2px;">${escapeHtml(tParts[1])}</div>`
                  : `<div style="color:var(--text);font-weight:700;">${escapeHtml(timeKey)}</div>`;
                const cells = days
                  .map((day) => {
                    const matched = slots.filter((s) => s.day_of_week === day && s.period_time === timeKey);
                    if (!matched.length) return '<td></td>';
                    return `
                      <td data-day="${escapeHtml(day)}">
                        <div class="tt-matrix-cell">
                          ${matched
                            .map(
                              (s) => `
                            <div class="tt-matrix-item">
                              <strong style="display:block;color:var(--text);font-size:13px;">${escapeHtml(s.subject?.name || 'N/A')}</strong>
                              <div style="color:var(--primary);font-weight:600;font-size:11.5px;margin-top:2px;">${escapeHtml(s.group?.name || '')}${s.group?.section ? ` (${escapeHtml(s.group.section)})` : ''}</div>
                              ${s.teacher?.name ? `<div style="color:var(--muted);font-size:11.5px;margin-top:2px;">${escapeHtml(s.teacher.name)}</div>` : ''}
                              ${s.room ? `<div style="color:var(--muted);font-size:11.5px;">${escapeHtml(s.room)}</div>` : ''}
                              ${slotActions(s)}
                            </div>`
                            )
                            .join('')}
                        </div>
                      </td>`;
                  })
                  .join('');
                return `<tr><td>${timeHtml}</td>${cells}</tr>`;
              })
              .join('')}
          </tbody>
        </table>
      </div>`
    : '<div class="empty-state">No timetable slots found.</div>';

  const curView = ['grid', 'matrix', 'table'].includes(state.ttView) ? state.ttView : 'matrix';

  document.getElementById('viewContainer').innerHTML = `
    ${addForm}
    <div class="card">
      <div class="card-header">
        <h3>Timetable Schedule</h3>
        <div class="tt-view-switch">
          <button type="button" class="tt-view-btn ${curView === 'matrix' ? 'active' : ''}" data-tt-view="matrix">Day Columns</button>
          <button type="button" class="tt-view-btn ${curView === 'grid' ? 'active' : ''}" data-tt-view="grid">Weekly Grid</button>
          <button type="button" class="tt-view-btn ${curView === 'table' ? 'active' : ''}" data-tt-view="table">Table View</button>
        </div>
      </div>
      <div id="ttGridWrap" class="table-wrap" style="display:${curView === 'grid' ? 'block' : 'none'};">${gridHtml}</div>
      <div id="ttMatrixWrap" style="display:${curView === 'matrix' ? 'block' : 'none'};">${matrixHtml}</div>
      <div id="ttTableWrap" style="display:${curView === 'table' ? 'block' : 'none'};">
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
      const mWrap = document.getElementById('ttMatrixWrap');
      const tWrap = document.getElementById('ttTableWrap');
      if (gWrap) gWrap.style.display = state.ttView === 'grid' ? 'block' : 'none';
      if (mWrap) mWrap.style.display = state.ttView === 'matrix' ? 'block' : 'none';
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

function academicProfileHtml(profile) {
  const student = profile.studentProfile;
  const teaching = profile.teachingGroups;
  if (!student && !teaching) return '';

  const field = (label, value) => `<div class="profile-field">
    <span>${escapeHtml(label)}</span><strong>${escapeHtml(value || 'Not specified')}</strong>
  </div>`;
  const groupRow = (group, session) => {
    const subjects = (group.subjects || []).map(s => s.name).sort().join(', ');
    return `<div class="profile-grid" style="margin-top:14px">
      ${field(L('group', 'Class'), group.name)}
      ${field(L('section', 'Section'), group.section)}
      ${field(L('session', 'Academic Session'), session || group.academic_session)}
      ${field(L('subjectPlural', 'Subjects'), subjects || 'None assigned')}
    </div>`;
  };
  const enrollments = (student?.enrollments || []).filter(e => e.group);
  return `<section class="card">
    <div class="card-header">
      <h3>${student ? 'Academic Details' : 'Teaching Assignments'}</h3>
      <span class="badge badge-info">Read only</span>
    </div>
    <div class="profile-grid">
      ${field('Sign-in Email', profile.email)}
      ${student ? field(L('rollLabel', 'Roll Number'), student.roll_number) : ''}
      ${field('Account Status', profile.is_active ? 'Active' : 'Inactive')}
    </div>
    ${student ? enrollments.map(e => groupRow(e.group, e.academic_session)).join('') ||
      '<p class="muted">No active enrollments.</p>' : ''}
    ${teaching ? teaching.map(g => groupRow(g)).join('') ||
      '<p class="muted">No teaching assignments yet.</p>' : ''}
    <p class="muted" style="margin:14px 0 0">Contact your administrator to correct these details.</p>
  </section>`;
}

async function renderAccount() {
  const viewId = activeViewId;
  const res = await apiRequest('/api/profile');
  if (viewId !== activeViewId) return;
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
          <div class="row-action-wrap">
            <button type="button" class="card-text-link primary row-action-toggle">View</button>
            <div class="row-action-menu">
              <a class="row-action-item" style="display:block;" href="${escapeHtml(d.file_path)}" target="_blank">Open</a>
              ${editButton('profile/documents', d)}
              <button type="button" class="row-action-item danger del-doc-btn" data-id="${d.id}">Delete</button>
            </div>
          </div>
        </td>
      </tr>`
    )
    .join('');

  document.getElementById('viewContainer').innerHTML = `
    ${academicProfileHtml(p)}
    <div class="card">
      <div class="card-header">
        <h3>Personal Profile</h3>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <span class="badge badge-warning" style="text-transform:capitalize;">${escapeHtml(state.config.instituteType || 'Institute')}</span>
          <span class="badge badge-success" style="text-transform:capitalize;">${escapeHtml((state.user.roles || []).join(' + '))}</span>
        </div>
      </div>
      <form id="avatarUploadForm" style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;padding:0 22px 18px;margin:0 -22px 18px;">
        ${avatarBadgeHtml(p, 56)}
        <div class="form-group" style="flex:0 1 320px;min-width:220px;margin-bottom:0;">
          <label>Account Profile Photo</label>
          <input name="avatar" type="file" accept="image/png,image/jpeg,image/webp" class="form-control" required />
        </div>
        <button type="submit" class="card-text-link primary" style="margin-top:20px;">Update Photo</button>
      </form>
      <form id="profileForm" class="form-grid">
        <div class="form-group"><label>Full Name</label><input name="name" class="form-control" value="${escapeHtml(p.name)}" required /></div>
        <div class="form-group"><label>Phone</label><input name="phone" class="form-control" placeholder="e.g. 9876543210" value="${escapeHtml(p.phone || '')}" /></div>
        ${
          stu
            ? `
          ${isAdmin ? `<div class="form-group"><label>${escapeHtml(L('rollLabel', 'Roll Number'))}</label><input name="roll_number" class="form-control" value="${escapeHtml(stu.roll_number)}" /></div>` : ''}
          <div class="form-group"><label>Date of Birth</label><input name="dob" type="date" class="form-control" value="${escapeHtml(stu.dob || '')}" /></div>
          <div class="form-group"><label>Address</label><input name="address" class="form-control" placeholder="e.g. 42 MG Road, Sector 14" value="${escapeHtml(stu.address || '')}" /></div>
          ${
            state.config.parentContact
              ? `
            <div class="form-group"><label>${escapeHtml(L('guardianLabel', 'Guardian'))} Name</label><input name="guardian_name" class="form-control" placeholder="e.g. Rajesh Kumar" value="${escapeHtml(stu.guardian_name || '')}" /></div>
            <div class="form-group"><label>${escapeHtml(L('guardianLabel', 'Guardian'))} Phone</label><input name="guardian_phone" class="form-control" placeholder="e.g. 9876543211" value="${escapeHtml(stu.guardian_phone || '')}" /></div>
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
        <div class="form-group"><button type="submit" class="btn btn-primary btn-full">Upload</button></div>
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
        <div class="form-group"><label>Current Password</label><input name="current_password" type="password" class="form-control" placeholder="Enter current password" required /></div>
        <div class="form-group"><label>New Password (min 6 chars)</label><input name="new_password" type="password" class="form-control" minlength="6" placeholder="Min 6 characters" required /></div>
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

  document.getElementById('logoutAllBtn').addEventListener('click', () => {
    openConfirmModal('Are you sure you want to log out from all sessions?', async () => {
      try {
        await apiRequest('/api/auth/logout-all', { method: 'POST' });
        window.location.href = '/';
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });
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
          <span>${escapeHtml(label)}</span>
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
          <span class="badge badge-warning" style="text-transform:capitalize;">${escapeHtml(c.instituteType || 'Institute')}</span>
        </div>
        <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;padding:0 22px 18px;border-bottom:1px solid var(--border);margin:0 -22px 18px;">
          ${
            c.logoPath
              ? `<img src="${escapeHtml(c.logoPath)}" alt="Institute Logo" style="width:56px;height:56px;border-radius:12px;object-fit:cover;display:block;flex-shrink:0;" />`
              : `<div style="width:56px;height:56px;border-radius:12px;background:var(--primary);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:18px;flex-shrink:0;">${escapeHtml(getInitials(c.shortCode || c.instituteName || 'MI'))}</div>`
          }
          <div class="form-group" style="flex:0 1 320px;min-width:220px;margin-bottom:0;">
            <label>Institute Logo</label>
            <input id="instituteLogoInput" type="file" accept="image/png,image/jpeg,image/webp" class="form-control" />
          </div>
          <button type="button" id="uploadInstituteLogoBtn" class="card-text-link primary" style="margin-top:20px;">Update Logo</button>
        </div>
        <div class="form-grid" style="align-items:start;">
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
          <div class="form-group"><label>Phone</label><input name="phone" class="form-control" placeholder="e.g. +91 98765 43210" value="${escapeHtml(c.phone || '')}" /></div>
          <div class="form-group"><label>Email</label><input name="email" type="email" class="form-control" placeholder="e.g. info@institute.edu" value="${escapeHtml(c.email || '')}" /></div>
          <div class="settings-contact-fields" style="grid-column:span 2;display:grid;grid-template-columns:1fr 1.5fr;gap:16px;align-items:start;">
            <div class="form-group"><label>Low Attendance (%)</label><input name="lowAttendanceThreshold" type="number" class="form-control" value="${c.lowAttendanceThreshold}" min="1" max="100" required /></div>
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
          <div class="form-group" style="grid-column:1 / -1;"><label>Address</label><input name="address" class="form-control" placeholder="e.g. 123 Academic Enclave, New Delhi" value="${escapeHtml(c.address || '')}" /></div>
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
        <div class="form-grid" style="align-items:start;">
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
        <div class="form-group" style="margin-bottom:0;">
          <label>Holidays (Pick date from calendar)</label>
          <div class="holiday-picker-wrap" style="max-width:240px;"><input id="holidayPickerInput" type="date" class="form-control" /></div>
          <div id="holidayChipsWrap" class="holiday-chips"></div>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h3>Enabled Modules (Feature Flags)</h3></div>
        <div id="settingsModulesGrid" class="profile-grid">${modulesHtml}</div>
      </div>

      <button type="submit" class="btn btn-primary">Save Settings</button>
    </form>
  `;

  document.getElementById('uploadInstituteLogoBtn')?.addEventListener('click', async () => {
    const file = document.getElementById('instituteLogoInput')?.files?.[0];
    if (!file) return showFeedback('Please select a logo image first', 'error');
    try {
      const fd = new FormData();
      fd.append('logo', file);
      const resLogo = await apiRequest('/api/settings/logo', { method: 'POST', body: fd });
      state.config = resLogo.config;
      applyBrand();
      showFeedback(resLogo.message || 'Institute logo updated');
      loadActiveTab();
    } catch (err) {
      showFeedback(err.message, 'error');
    }
  });

  const holidayList = Array.isArray(c.holidays) ? [...c.holidays] : [];
  const fmtHoliday = (iso) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const [y, m, d] = iso.split('-').map(Number);
    return `${String(d).padStart(2, '0')} ${months[m - 1]} ${y}`;
  };
  const renderHolidayChips = () => {
    const wrap = document.getElementById('holidayChipsWrap');
    if (!wrap) return;
    if (holidayList.length === 0) {
      wrap.innerHTML = '<span style="font-size:12.5px;color:var(--muted);">No holidays added yet.</span>';
      return;
    }
    wrap.innerHTML = holidayList
      .sort()
      .map(
        (iso) => `
        <span class="holiday-chip">
          <span>${escapeHtml(fmtHoliday(iso))}</span>
          <button type="button" class="holiday-chip-del" data-hdel="${escapeHtml(iso)}" aria-label="Remove">&times;</button>
        </span>`
      )
      .join('');
    wrap.querySelectorAll('[data-hdel]').forEach((b) => {
      b.addEventListener('click', () => {
        const idx = holidayList.indexOf(b.dataset.hdel);
        if (idx !== -1) holidayList.splice(idx, 1);
        renderHolidayChips();
      });
    });
  };
  renderHolidayChips();

  const addHolidayFromPicker = () => {
    const inp = document.getElementById('holidayPickerInput');
    const val = inp?.value;
    if (val && !holidayList.includes(val)) {
      holidayList.push(val);
      renderHolidayChips();
    }
    if (inp) {
      inp.value = '';
      inp.dispatchEvent(new Event('change'));
    }
  };

  document.getElementById('holidayPickerInput')?.addEventListener('change', () => {
    const inp = document.getElementById('holidayPickerInput');
    if (inp && inp.value) addHolidayFromPicker();
  });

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
      payload.holidays = [...holidayList];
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

async function renderPtmTab(slotType = 'doubt') {
  const viewId = activeViewId;
  const isPtm = slotType === 'ptm';
  const gLabel = L('group', 'Group');
  const canManage = hasPerm('ptm:manage');
  const canBook = hasPerm('ptm:book');
  const today = localDate();
  setHeader(
    isPtm ? 'Parent Teacher Meetings (PTM)' : 'Student Doubt Slots',
    isPtm ? 'Schedule and book parent teacher meeting slots' : 'Schedule and book one-on-one doubt clearing sessions for students'
  );

  const [ptmRes, groupsRes] = await Promise.all([
    apiRequest(`/api/ptm?slot_type=${encodeURIComponent(slotType)}`),
    canManage && hasPerm('groups:read') ? apiList('/api/groups?limit=100') : Promise.resolve({ items: [] }),
  ]);
  if (viewId !== activeViewId) return;

  const slots = ptmRes.items || [];
  const groups = groupsRes.items || [];
  const openCount = slots.filter((s) => s.status === 'open').length;
  const bookedCount = slots.filter((s) => s.status === 'booked').length;
  const completedCount = slots.filter((s) => s.status === 'completed').length;

  const groupOpts = groups
    .map((g) => `<option value="${g.id}">${escapeHtml(g.name)} ${g.section ? `(${escapeHtml(g.section)})` : ''}</option>`)
    .join('');

  const hourOpts = Array.from({ length: 12 }, (_, idx) => {
    const h = idx + 1;
    return `<option value="${h}">${h}</option>`;
  }).join('');

  const minOpts = ['00', '15', '30', '45'].map((m) => `<option value="${m}">${m}</option>`).join('');

  const createCard = canManage
    ? `
      <div class="card">
        <div class="card-header"><h3>${isPtm ? 'Create PTM Slot (For Parents)' : 'Create Doubt Slot (For Students)'}</h3></div>
        <form id="ptmCreateForm" class="form-grid">
          <div class="form-group"><label>Session Title</label>
            <input type="text" id="ptmTitle" class="form-control" placeholder="${isPtm ? 'e.g. Term 1 PTM' : 'e.g. Physics Doubts'}" required />
          </div>
          <div class="form-group"><label>Date</label>
            <input type="date" id="ptmDate" class="form-control" value="${today}" required />
          </div>
          <div class="form-group"><label>Start Time</label>
            <div class="time-picker-row">
              <select id="ptmStartH" class="form-control">${hourOpts.replace('value="10"', 'value="10" selected')}</select>
              <select id="ptmStartM" class="form-control">${minOpts}</select>
              <select id="ptmStartAp" class="form-control"><option value="AM" selected>AM</option><option value="PM">PM</option></select>
            </div>
          </div>
          <div class="form-group"><label>End Time</label>
            <div class="time-picker-row">
              <select id="ptmEndH" class="form-control">${hourOpts.replace('value="10"', 'value="10" selected')}</select>
              <select id="ptmEndM" class="form-control">${minOpts.replace('value="30"', 'value="30" selected')}</select>
              <select id="ptmEndAp" class="form-control"><option value="AM" selected>AM</option><option value="PM">PM</option></select>
            </div>
          </div>
          <div class="form-group"><label>${escapeHtml(gLabel)} (Optional)</label>
            <select id="ptmGroup" class="form-control"><option value="">All Assigned Students</option>${groupOpts}</select>
          </div>
          <div class="form-group"><label>Meeting Mode</label>
            <select id="ptmMode" class="form-control">
              <option value="in_person">In Person</option>
              <option value="online">Online</option>
            </select>
          </div>
          <div class="form-group" style="grid-column:1 / -1;"><label>Meeting Link or Room</label>
            <input type="text" id="ptmLink" class="form-control" placeholder="Zoom or Meet link or Room number (optional)" />
          </div>
          <div style="grid-column:1 / -1;">
            <button type="submit" class="btn btn-primary">Publish Slot</button>
          </div>
        </form>
      </div>
    `
    : '';

  const statusBadge = (st) => {
    if (st === 'open') return '<span class="badge badge-info">Open</span>';
    if (st === 'booked') return '<span class="badge badge-warn">Booked</span>';
    if (st === 'completed') return '<span class="badge badge-success">Completed</span>';
    return '<span class="badge badge-danger">Cancelled</span>';
  };

  const rows = slots
    .map((s) => {
      let actions = '';
      if (canBook && !canManage) {
        if (s.status === 'open') {
          actions = `
            <div class="row-action-wrap">
              <button type="button" class="card-text-link primary row-action-toggle">View</button>
              <div class="row-action-menu">
                <button type="button" class="row-action-item ptm-book-btn" data-id="${s.id}">Book Slot</button>
                <button type="button" class="row-action-item ptm-info-btn" data-id="${s.id}">Info</button>
              </div>
            </div>`;
        } else {
          actions = `
            <div class="row-action-wrap">
              <button type="button" class="card-text-link primary row-action-toggle">View</button>
              <div class="row-action-menu">
                <button type="button" class="row-action-item ptm-info-btn" data-id="${s.id}">Info</button>
                ${s.status === 'booked' ? editButton('ptm/booking', s) : ''}
                ${s.status === 'booked' ? `<button type="button" class="row-action-item danger ptm-cancel-btn" data-id="${s.id}">Cancel Booking</button>` : ''}
              </div>
            </div>`;
        }
      } else if (canManage) {
        actions = `
          <div class="row-action-wrap">
            <button type="button" class="card-text-link primary row-action-toggle">View</button>
            <div class="row-action-menu">
              <button type="button" class="row-action-item ptm-info-btn" data-id="${s.id}">Info</button>
              ${manual.share('Please check available meeting times.', s.group_id)}
              ${s.status === 'open' ? editButton('ptm', s) : ''}
              ${s.status === 'booked' ? `<button type="button" class="row-action-item ptm-status-btn" data-id="${s.id}" data-status="completed">Mark Completed</button>` : ''}
              ${s.status === 'open' || s.status === 'booked' ? `<button type="button" class="row-action-item ptm-cancel-btn" data-id="${s.id}">Cancel Slot</button>` : ''}
              <button type="button" class="row-action-item danger ptm-del-btn" data-id="${s.id}">Delete</button>
            </div>
          </div>`;
      } else {
        actions = `<button type="button" class="card-text-link primary ptm-info-btn" data-id="${s.id}">Info</button>`;
      }

      return `
        <tr>
          <td><strong>${escapeHtml(s.slot_date)}</strong><div class="muted" style="font-size:12px;">${escapeHtml(s.start_time)} to ${escapeHtml(s.end_time)}</div></td>
          <td><strong>${escapeHtml(s.title)}</strong></td>
          <td>${s.teacher ? escapeHtml(s.teacher.name) : ''}</td>
          <td>${statusBadge(s.status)}</td>
          <td>${actions}</td>
        </tr>`;
    })
    .join('');

  document.getElementById('viewContainer').innerHTML = `
    <div class="card">
      <div class="card-header" style="margin-bottom:0;">
        <h3>Slot Summary</h3>
        <div style="display:flex;gap:10px;flex-wrap:wrap;">
          <span class="badge badge-info">${openCount} Open</span>
          <span class="badge badge-warn">${bookedCount} Booked</span>
          <span class="badge badge-success">${completedCount} Completed</span>
        </div>
      </div>
    </div>
    ${createCard}
    <div class="card">
      <div class="card-header"><h3>Available &amp; Booked Slots</h3></div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Date & Time</th>
              <th>Session</th>
              <th>Teacher</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>${rows || '<tr><td colspan="5" class="muted">No PTM or doubt slots available</td></tr>'}</tbody>
        </table>
      </div>
    </div>
  `;

  document.querySelectorAll('.ptm-info-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const s = slots.find((x) => x.id === Number(btn.dataset.id));
      if (!s) return;
      const stuName = s.bookedStudent?.user?.name || '';
      const stuRoll = s.bookedStudent?.roll_number ? ` (${s.bookedStudent.roll_number})` : '';
      openInfoModal('Slot Details', [
        { label: 'Session', value: s.title },
        { label: 'Date', value: s.slot_date },
        { label: 'Time', value: `${s.start_time} to ${s.end_time}` },
        { label: 'Teacher', value: s.teacher?.name },
        { label: gLabel, value: s.group ? `${s.group.name}${s.group.section ? ` (${s.group.section})` : ''}` : 'All' },
        { label: 'Mode', value: s.meeting_mode === 'online' ? 'Online' : 'In Person' },
        { label: 'Meeting Link / Room', value: s.meeting_link || 'N/A' },
        { label: 'Status', value: s.status },
        { label: 'Booked By', value: stuName ? `${stuName}${stuRoll}` : 'Not booked' },
        { label: 'Booking Note', value: s.booking_note || 'N/A' },
      ]);
    });
  });

  document.getElementById('ptmCreateForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const startTime = `${document.getElementById('ptmStartH').value}:${document.getElementById('ptmStartM').value} ${document.getElementById('ptmStartAp').value}`;
      const endTime = `${document.getElementById('ptmEndH').value}:${document.getElementById('ptmEndM').value} ${document.getElementById('ptmEndAp').value}`;
      const gVal = document.getElementById('ptmGroup').value;
      const res = await apiRequest('/api/ptm', {
        method: 'POST',
        body: JSON.stringify({
          title: document.getElementById('ptmTitle').value,
          slot_type: slotType,
          slot_date: document.getElementById('ptmDate').value,
          start_time: startTime,
          end_time: endTime,
          group_id: gVal ? Number(gVal) : null,
          meeting_mode: document.getElementById('ptmMode').value,
          meeting_link: document.getElementById('ptmLink').value,
        }),
      });
      showFeedback(res.message);
      loadActiveTab();
    } catch (err) {
      showFeedback(err.message, 'error');
    }
  });

  document.querySelectorAll('.ptm-book-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const s = slots.find((x) => x.id === Number(btn.dataset.id));
      const html = `
        <form id="ptmBookForm" style="display:flex;flex-direction:column;gap:14px;">
          ${s ? `<div class="muted" style="font-size:13px;">${escapeHtml(s.title)} • ${escapeHtml(s.slot_date)} (${escapeHtml(s.start_time)} to ${escapeHtml(s.end_time)})</div>` : ''}
          <div class="form-group">
            <label>${isPtm ? 'Parent Name & Topic' : 'Topic or Doubt Note'}</label>
            <input name="booking_note" class="form-control" placeholder="${isPtm ? 'e.g. Parent name & discussion topic' : 'e.g. Chapter or doubt topic'}" required />
          </div>
          <div class="modal-actions">
            <button type="button" id="cancelBookSlot" class="btn btn-accent">Cancel</button>
            <button type="submit" class="btn btn-primary">Confirm Booking</button>
          </div>
        </form>
      `;
      openModal(isPtm ? 'Book PTM Slot' : 'Book Doubt Slot', html);
      document.getElementById('cancelBookSlot')?.addEventListener('click', closeModal);
      document.getElementById('ptmBookForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          const fd = Object.fromEntries(new FormData(e.target).entries());
          const res = await apiRequest(`/api/ptm/${btn.dataset.id}/book`, {
            method: 'PUT',
            body: JSON.stringify({ booking_note: fd.booking_note || '' }),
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

  document.querySelectorAll('.ptm-cancel-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      openConfirmModal('Cancel this booking?', async () => {
        try {
          const res = await apiRequest(`/api/ptm/${btn.dataset.id}/cancel`, { method: 'PUT' });
          showFeedback(res.message);
          loadActiveTab();
        } catch (err) {
          showFeedback(err.message, 'error');
        }
      });
    });
  });

  document.querySelectorAll('.ptm-status-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        const res = await apiRequest(`/api/ptm/${btn.dataset.id}/status`, {
          method: 'PUT',
          body: JSON.stringify({ status: btn.dataset.status }),
        });
        showFeedback(res.message);
        loadActiveTab();
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });
  });

  document.querySelectorAll('.ptm-del-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      openConfirmModal('Delete this slot?', async () => {
        try {
          const res = await apiRequest(`/api/ptm/${btn.dataset.id}`, { method: 'DELETE' });
          showFeedback(res.message);
          loadActiveTab();
        } catch (err) {
          showFeedback(err.message, 'error');
        }
      });
    });
  });
}

async function renderSyllabusTab() {
  const viewId = activeViewId;
  const gLabel = L('group', 'Group');
  const sLabel = L('subject', 'Subject');
  const canManage = hasPerm('syllabus:manage');
  setHeader('Syllabus & Topic Progress', `Track unit completion across ${sLabel.toLowerCase()}s and ${gLabel.toLowerCase()}s`);

  const selGroup = state.sylGroupId || '';
  const selSubject = state.sylSubjectId || '';

  const [sylRes, groupsRes, subjectsRes] = await Promise.all([
    apiRequest('/api/syllabus'),
    hasPerm('groups:read') ? apiList('/api/groups?limit=100') : Promise.resolve({ items: [] }),
    hasPerm('subjects:read') ? apiList('/api/subjects?limit=100') : Promise.resolve({ items: [] }),
  ]);
  if (viewId !== activeViewId) return;

  const allItems = sylRes.items || [];
  const items = allItems.filter(
    (i) => (!selGroup || String(i.group_id) === String(selGroup)) && (!selSubject || String(i.subject_id) === String(selSubject))
  );
  const completedCount = items.filter((i) => i.status === 'completed').length;
  const inProgressCount = items.filter((i) => i.status === 'in_progress').length;
  const pendingCount = items.filter((i) => i.status === 'pending').length;
  const summary = {
    total: items.length,
    completed: completedCount,
    in_progress: inProgressCount,
    pending: pendingCount,
    percent: items.length > 0 ? Math.round((completedCount / items.length) * 100) : 0,
  };
  const groups = groupsRes.items || [];
  const subjects = subjectsRes.items || [];

  const uniqueSubjects = subjects.length > 0
    ? subjects
    : Array.from(new Map(allItems.filter((i) => i.subject).map((i) => [i.subject.id, i.subject])).values());

  const groupOpts = groups
    .map((g) => `<option value="${g.id}" ${String(g.id) === String(selGroup) ? 'selected' : ''}>${escapeHtml(g.name)} ${g.section ? `(${escapeHtml(g.section)})` : ''}</option>`)
    .join('');
  const subjectOpts = uniqueSubjects
    .map((s) => `<option value="${s.id}" ${String(s.id) === String(selSubject) ? 'selected' : ''}>${escapeHtml(s.name)}</option>`)
    .join('');

  const addGroupOpts = groups
    .map((g) => `<option value="${g.id}">${escapeHtml(g.name)} ${g.section ? `(${escapeHtml(g.section)})` : ''}</option>`)
    .join('');
  const addSubjectOpts = subjects
    .map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`)
    .join('');

  const statusBadge = (st) => {
    if (st === 'completed') return '<span class="badge badge-success">Completed</span>';
    if (st === 'in_progress') return '<span class="badge badge-info">In Progress</span>';
    return '<span class="badge badge-warn">Pending</span>';
  };

  const addCard = canManage
    ? `
      <div class="card">
        <div class="card-header"><h3>Add Syllabus Topic</h3></div>
        <form id="addSyllabusForm" class="form-grid">
          <div class="form-group"><label>${escapeHtml(gLabel)}</label>
            <select id="sylAddGroup" class="form-control" required>${addGroupOpts}</select>
          </div>
          <div class="form-group"><label>${escapeHtml(sLabel)}</label>
            <select id="sylAddSubject" class="form-control" required>${addSubjectOpts}</select>
          </div>
          <div class="form-group"><label>Unit Order</label>
            <input type="number" id="sylAddOrder" class="form-control" min="1" max="999" value="${items.length + 1}" required />
          </div>
          <div class="form-group"><label>Topic Title</label>
            <input type="text" id="sylAddTitle" class="form-control" placeholder="Chapter or topic title" required />
          </div>
          <div class="form-group" style="grid-column:1 / -1;"><label>Description</label>
            <input type="text" id="sylAddDesc" class="form-control" placeholder="Key subtopics or notes (optional)" />
          </div>
          <div style="grid-column:1 / -1;">
            <button type="submit" class="btn btn-primary">Add Topic</button>
          </div>
        </form>
      </div>
    `
    : '';

  const rows = items
    .map(
      (t) => `
      <tr>
        <td><strong>Unit ${t.unit_order}</strong></td>
        <td>
          <div class="syllabus-topic-content">
            <div class="syllabus-topic-title"><strong>${escapeHtml(t.title)}</strong></div>
            ${t.description ? `<div class="syllabus-topic-description muted">${escapeHtml(t.description)}</div>` : ''}
          </div>
        </td>
        <td>${t.group ? `${escapeHtml(t.group.name)} ${t.group.section ? `(${escapeHtml(t.group.section)})` : ''}` : ''}</td>
        <td>${t.subject ? escapeHtml(t.subject.name) : ''}</td>
        <td>${statusBadge(t.status)}</td>
        <td>${t.completed_date ? escapeHtml(t.completed_date) : 'Not yet'}</td>
        ${
          canManage
            ? `<td>
                <div class="row-action-wrap">
                  <button type="button" class="card-text-link primary row-action-toggle">View</button>
                  <div class="row-action-menu">
                    ${t.status !== 'in_progress' ? `<button type="button" class="row-action-item syl-status-btn" data-id="${t.id}" data-status="in_progress">In Progress</button>` : ''}
                    ${t.status !== 'completed' ? `<button type="button" class="row-action-item syl-status-btn" data-id="${t.id}" data-status="completed">Mark Completed</button>` : ''}
                    ${t.status !== 'pending' ? `<button type="button" class="row-action-item syl-status-btn" data-id="${t.id}" data-status="pending">Reset</button>` : ''}
                    ${manual.share('Please review the updated syllabus.', t.group_id)}
                    ${editButton('syllabus', t)}
                    <button type="button" class="row-action-item danger syl-del-btn" data-id="${t.id}">Delete</button>
                  </div>
                </div>
              </td>`
            : ''
        }
      </tr>`
    )
    .join('');

  document.getElementById('viewContainer').innerHTML = `
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">
        <div>
          <h3>Completion Progress</h3>
          <div class="muted" style="margin-top:4px;">${summary.completed} of ${summary.total} topics completed (${summary.percent}%)</div>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;">
          <span class="badge badge-info">${summary.in_progress} In Progress</span>
          <span class="badge badge-warn">${summary.pending} Pending</span>
          <span class="badge badge-success">${summary.completed} Completed</span>
        </div>
      </div>
      <div class="progress-track">
        <div class="progress-fill" style="width:${summary.percent}%"></div>
      </div>
      <div class="form-grid" style="margin-top:16px;">
        ${groups.length > 0 ? `<div class="form-group"><label>Filter by ${escapeHtml(gLabel)}</label>
          <select id="sylFilterGroup" class="form-control"><option value="">All ${escapeHtml(L('groupPlural', 'Groups'))}</option>${groupOpts}</select>
        </div>` : ''}
        <div class="form-group"><label>Filter by ${escapeHtml(sLabel)}</label>
          <select id="sylFilterSubject" class="form-control"><option value="">All ${escapeHtml(L('subjectPlural', 'Subjects'))}</option>${subjectOpts}</select>
        </div>
      </div>
    </div>
    ${addCard}
    <div class="card">
      <div class="card-header"><h3>Syllabus Topics</h3></div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Unit</th>
              <th>Topic</th>
              <th>${escapeHtml(gLabel)}</th>
              <th>${escapeHtml(sLabel)}</th>
              <th>Status</th>
              <th>Completed On</th>
              ${canManage ? '<th>Action</th>' : ''}
            </tr>
          </thead>
          <tbody>${rows || `<tr><td colspan="${canManage ? 7 : 6}" class="muted">No syllabus topics found</td></tr>`}</tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('sylFilterGroup')?.addEventListener('change', (e) => {
    state.sylGroupId = e.target.value;
    loadActiveTab();
  });
  document.getElementById('sylFilterSubject')?.addEventListener('change', (e) => {
    state.sylSubjectId = e.target.value;
    loadActiveTab();
  });

  document.getElementById('addSyllabusForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await apiRequest('/api/syllabus', {
        method: 'POST',
        body: JSON.stringify({
          group_id: Number(document.getElementById('sylAddGroup').value),
          subject_id: Number(document.getElementById('sylAddSubject').value),
          unit_order: Number(document.getElementById('sylAddOrder').value),
          title: document.getElementById('sylAddTitle').value,
          description: document.getElementById('sylAddDesc').value,
        }),
      });
      showFeedback(res.message);
      loadActiveTab();
    } catch (err) {
      showFeedback(err.message, 'error');
    }
  });

  document.querySelectorAll('.syl-status-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        const res = await apiRequest(`/api/syllabus/${btn.dataset.id}`, {
          method: 'PUT',
          body: JSON.stringify({ status: btn.dataset.status }),
        });
        showFeedback(res.message);
        loadActiveTab();
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });
  });

  document.querySelectorAll('.syl-del-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      openConfirmModal('Delete this syllabus topic?', async () => {
        try {
          const res = await apiRequest(`/api/syllabus/${btn.dataset.id}`, { method: 'DELETE' });
          showFeedback(res.message);
          loadActiveTab();
        } catch (err) {
          showFeedback(err.message, 'error');
        }
      });
    });
  });
}

async function renderAttendanceTab() {
  const viewId = activeViewId;
  const gLabel = L('group', 'Group');
  const sLabel = L('subject', 'Subject');
  const canMark = hasPerm('attendance:mark');
  const canApplyLeave = hasPerm('leaves:apply');
  const canReviewLeave = hasPerm('leaves:review');
  const canManageTchAtt = hasPerm('teacher_attendance:manage');
  const canViewTchAtt = canManageTchAtt || hasPerm('teacher_attendance:read_own');
  const today = localDate();

  setHeader('Attendance', `Track daily or ${sLabel.toLowerCase()}-wise attendance, leave requests, and alerts`);

  const [attRes, reportRes, groupsRes, subjectsRes, leavesRes, tchListRes, tchAttRes, tchRepRes] = await Promise.all([
    apiRequest('/api/attendance?limit=100'),
    apiRequest('/api/attendance/report'),
    canMark ? apiList('/api/groups?limit=100') : Promise.resolve({ items: [] }),
    canMark ? apiList('/api/subjects?limit=100') : Promise.resolve({ items: [] }),
    apiRequest('/api/leaves'),
    canManageTchAtt ? apiRequest('/api/teacher-attendance/teachers') : Promise.resolve({ items: [] }),
    canViewTchAtt ? apiRequest('/api/teacher-attendance') : Promise.resolve({ items: [] }),
    canViewTchAtt ? apiRequest('/api/teacher-attendance/report') : Promise.resolve({ items: [] }),
  ]);
  if (viewId !== activeViewId) return;

  const leaves = leavesRes.items || [];
  const pendingLeavesCount = leaves.filter((l) => l.status === 'pending').length;

  const groups = groupsRes.items || [];
  const subjects = subjectsRes.items || [];
  const groupOpts = groups.map((g) => `<option value="${g.id}">${escapeHtml(g.name)} ${g.section ? `(${escapeHtml(g.section)})` : ''}</option>`).join('');
  const subjectOpts = subjects.map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('');

  const markCard = canMark
    ? `
      <div class="card">
        <div class="card-header">
          <h3>Bulk Mark Attendance</h3>
        </div>
        <div class="form-grid" style="align-items:start;">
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
            <button type="button" id="bulkAllPresent" class="card-text-link primary">All Present</button>
            <button type="button" id="bulkAllAbsent" class="card-text-link primary">All Absent</button>
          </div>
          <button type="button" id="saveBulkAttBtn" class="btn btn-primary">Save All Attendance</button>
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
          <span class="badge ${r.lowAttendance ? 'badge-warning' : 'badge-success'}">
            ${r.percentage}% ${r.lowAttendance ? '(Low)' : ''}
          </span>
        </td>
      </tr>`
    )
    .join('');

  const attendanceRows = (items) => items
    .map((r) => {
      const badgeCls =
        r.status === 'present' ? 'badge-success' : r.status === 'absent' ? 'badge-warning' : 'badge-info';
      return `
        <tr data-status="${escapeHtml(r.status)}">
          <td>${escapeHtml(r.date)}</td>
          <td><strong>${escapeHtml(r.student?.user?.name || 'N/A')}</strong></td>
          <td>${escapeHtml(r.group?.name || 'N/A')}</td>
          <td>${escapeHtml(r.subject?.name || 'Daily')}</td>
          <td><span class="badge ${badgeCls}">${escapeHtml(r.status)}</span>${canMark ? editButton('attendance', r, true) : ''}</td>
        </tr>`;
    })
    .join('');

  const logRows = attendanceRows(attRes.items || []);
  const leaveRows = leaves
    .map((l) => {
      const bCls = l.status === 'approved' ? 'badge-success' : l.status === 'rejected' ? 'badge-warning' : 'badge-info';
      return `
        <tr>
          <td><div style="display:flex;align-items:center;gap:10px;">${avatarBadgeHtml(l.student?.user)}<strong>${escapeHtml(l.student?.user?.name || 'Student')}</strong></div></td>
          <td>${escapeHtml(l.from_date)} to ${escapeHtml(l.to_date)}</td>
          <td>${escapeHtml(l.reason)}</td>
          <td><span class="badge ${bCls}">${escapeHtml(l.status)}</span></td>
          <td>
            <div class="row-action-wrap">
              <button type="button" class="card-text-link primary row-action-toggle">View</button>
              <div class="row-action-menu">
                ${canApplyLeave && l.status === 'pending' ? editButton('leaves', l) : ''}
                <button type="button" class="row-action-item leave-info-btn" data-id="${l.id}">Info</button>
                ${
                  canReviewLeave && l.status === 'pending'
                    ? `<button type="button" class="row-action-item review-leave-btn" data-id="${l.id}" data-status="approved">Approve</button>
                       <button type="button" class="row-action-item danger review-leave-btn" data-id="${l.id}" data-status="rejected">Reject</button>`
                    : ''
                }
              </div>
            </div>
          </td>
        </tr>`;
    })
    .join('');

  const applyLeaveCard = canApplyLeave
    ? `
      <div class="card">
        <div class="card-header"><h3>Apply for Leave</h3></div>
        <form id="applyLeaveForm" class="form-grid">
          <div class="form-group"><label>From Date</label><input name="from_date" type="date" class="form-control" value="${today}" required /></div>
          <div class="form-group"><label>To Date</label><input name="to_date" type="date" class="form-control" value="${today}" required /></div>
          <div class="form-group" style="grid-column:1 / -1;"><label>Reason</label><input name="reason" class="form-control" placeholder="Reason for leave" required /></div>
          <div class="form-group"><button type="submit" class="btn btn-primary btn-full">Submit Leave Request</button></div>
        </form>
      </div>`
    : '';

  const attSubTab = state.attSubTab === 'leaves' ? 'leaves' : state.attSubTab === 'teachers' && canViewTchAtt ? 'teachers' : 'mark';

  const tchList = tchListRes.items || [];
  const tchAttLogs = tchAttRes.items || [];
  const tchRepRows = (tchRepRes.items || [])
    .map(
      (r) => `
      <tr>
        <td><strong>${escapeHtml(r.teacher_name)}</strong></td>
        <td>${r.present} / ${r.total} (Late ${r.late}, Leave ${r.leave}, Absent ${r.absent})</td>
        <td><span class="badge badge-info">${r.percentage}%</span></td>
      </tr>`
    )
    .join('');

  const tchLogRows = tchAttLogs
    .map((a) => {
      const bCls = a.status === 'present' ? 'badge-success' : a.status === 'absent' ? 'badge-warning' : 'badge-info';
      return `
      <tr>
        <td>${escapeHtml(a.date)}</td>
        <td><strong>${escapeHtml(a.teacher?.name || '')}</strong></td>
        <td><span class="badge ${bCls}" style="text-transform:capitalize;">${escapeHtml(a.status)}</span></td>
        <td>${escapeHtml(a.remarks || '')}${canManageTchAtt ? editButton('teacher-attendance', a, true) : ''}</td>
      </tr>`;
    })
    .join('');

  const tchMarkRows = tchList
    .map(
      (t) => `
      <tr data-tid="${t.id}">
        <td><strong>${escapeHtml(t.name)}</strong><div class="muted" style="font-size:12px;">${escapeHtml(t.email || '')}</div></td>
        <td>
          <div class="day-pills">
            <label class="day-pill"><input type="radio" name="tch_att_${t.id}" value="present" checked /><span>Present</span></label>
            <label class="day-pill"><input type="radio" name="tch_att_${t.id}" value="absent" /><span>Absent</span></label>
            <label class="day-pill"><input type="radio" name="tch_att_${t.id}" value="late" /><span>Late</span></label>
            <label class="day-pill"><input type="radio" name="tch_att_${t.id}" value="leave" /><span>Leave</span></label>
          </div>
        </td>
        <td><input type="text" class="form-control tch-att-rem" placeholder="Remark (optional)" /></td>
      </tr>`
    )
    .join('');

  const tchPane = canViewTchAtt
    ? `
      <div id="attTeachersPane" style="display:${attSubTab === 'teachers' ? 'block' : 'none'};">
        ${
          canManageTchAtt
            ? `<div class="card">
                 <div class="card-header"><h3>Mark Teacher Attendance</h3></div>
                 <div style="display:flex;gap:14px;flex-wrap:wrap;align-items:flex-end;">
                   <div class="form-group" style="width:220px;margin-bottom:0;"><label>Date</label><input id="tchAttDate" type="date" class="form-control" value="${today}" /></div>
                   <div class="form-group" style="margin-bottom:0;">
                     <button type="button" id="saveTchAttBtn" class="btn btn-primary">Save Teacher Attendance</button>
                   </div>
                 </div>
                 <div class="table-wrap" style="margin-top:10px;">
                   <table id="tchMarkTable">
                     <thead><tr><th>Teacher</th><th>Status</th><th>Remarks</th></tr></thead>
                     <tbody>${tchMarkRows || '<tr><td colspan="3" class="empty-state">No teachers found.</td></tr>'}</tbody>
                   </table>
                 </div>
               </div>`
            : ''
        }
        <div class="card">
          <div class="card-header"><h3>Teacher Attendance Summary</h3></div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Teacher</th><th>Breakdown</th><th>Percentage</th></tr></thead>
              <tbody>${tchRepRows || '<tr><td colspan="3" class="empty-state">No teacher attendance records yet.</td></tr>'}</tbody>
            </table>
          </div>
        </div>
        <div class="card">
          <div class="card-header"><h3>Teacher Attendance Log</h3></div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Date</th><th>Teacher</th><th>Status</th><th>Remarks</th></tr></thead>
              <tbody>${tchLogRows || '<tr><td colspan="4" class="empty-state">No logs yet.</td></tr>'}</tbody>
            </table>
          </div>
        </div>
      </div>`
    : '';

  document.getElementById('viewContainer').innerHTML = `
    <div class="sub-tabs">
      <button type="button" class="sub-tab-btn ${attSubTab === 'mark' ? 'active' : ''}" data-att-tab="mark">Attendance &amp; Log</button>
      <button type="button" class="sub-tab-btn ${attSubTab === 'leaves' ? 'active' : ''}" data-att-tab="leaves">Leave Requests (${pendingLeavesCount} pending)</button>
      ${canViewTchAtt ? `<button type="button" class="sub-tab-btn ${attSubTab === 'teachers' ? 'active' : ''}" data-att-tab="teachers">Teacher Attendance</button>` : ''}
    </div>

    <div id="attMainPane" style="display:${attSubTab === 'mark' ? 'block' : 'none'};">
      ${markCard}
      <div class="card">
        <div class="card-header">
          <h3>Attendance Summary Report</h3>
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
        ${attRes.pagination?.total > attRes.items.length ? '<button id="moreAttendance" class="btn btn-secondary" type="button">Load older records</button>' : ''}
      </div>
    </div>

    <div id="attLeavesPane" style="display:${attSubTab === 'leaves' ? 'block' : 'none'};">
      ${applyLeaveCard}
      <div class="card">
        <div class="card-header"><h3>Leave Requests</h3></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Student</th><th>Dates</th><th>Reason</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>${leaveRows || '<tr><td colspan="5" class="empty-state">No leave requests yet.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    </div>
    ${tchPane}
  `;

  document.querySelectorAll('[data-att-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.attSubTab = btn.dataset.attTab;
      document.querySelectorAll('[data-att-tab]').forEach((b) => b.classList.toggle('active', b === btn));
      const pMain = document.getElementById('attMainPane');
      const pLv = document.getElementById('attLeavesPane');
      const pTch = document.getElementById('attTeachersPane');
      if (pMain) pMain.style.display = state.attSubTab === 'mark' ? 'block' : 'none';
      if (pLv) pLv.style.display = state.attSubTab === 'leaves' ? 'block' : 'none';
      if (pTch) pTch.style.display = state.attSubTab === 'teachers' ? 'block' : 'none';
    });
  });

  document.getElementById('saveTchAttBtn')?.addEventListener('click', async () => {
    const dateVal = document.getElementById('tchAttDate')?.value;
    const records = Array.from(document.querySelectorAll('#tchMarkTable tbody tr[data-tid]')).map((tr) => {
      const tid = Number(tr.dataset.tid);
      const checked = tr.querySelector(`input[name="tch_att_${tid}"]:checked`);
      return {
        teacher_id: tid,
        status: checked ? checked.value : 'present',
        remarks: tr.querySelector('.tch-att-rem')?.value || '',
      };
    });
    if (!records.length) return showFeedback('No teachers to mark', 'error');
    try {
      const res = await apiRequest('/api/teacher-attendance/bulk', {
        method: 'POST',
        body: JSON.stringify({ date: dateVal, records }),
      });
      showFeedback(res.message);
      loadActiveTab();
    } catch (err) {
      showFeedback(err.message, 'error');
    }
  });

  document.getElementById('applyLeaveForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await apiRequest('/api/leaves', {
        method: 'POST',
        body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())),
      });
      showFeedback(res.message);
      loadActiveTab();
    } catch (err) {
      showFeedback(err.message, 'error');
    }
  });

  document.querySelectorAll('.leave-info-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const l = leaves.find((x) => x.id === Number(btn.dataset.id));
      if (!l) return;
      openInfoModal('Leave Request Details', [
        { label: 'Student', value: l.student?.user?.name || 'Student' },
        { label: gLabel, value: l.group ? `${l.group.name} ${l.group.section || ''}` : 'N/A' },
        { label: 'Dates', value: `${l.from_date} to ${l.to_date}` },
        { label: 'Reason', value: l.reason },
        { label: 'Status', value: l.status },
        { label: 'Review Note', value: l.review_note || (l.reviewer ? `Reviewed by ${l.reviewer.name}` : 'Pending review') },
      ]);
    });
  });

  document.querySelectorAll('.review-leave-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const status = btn.dataset.status;
      try {
        const res = await apiRequest(`/api/leaves/${btn.dataset.id}/review`, {
          method: 'PUT',
          body: JSON.stringify({ status }),
        });
        showFeedback(res.message);
        loadActiveTab();
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });
  });

  let attendancePage = 1;
  document.getElementById('moreAttendance')?.addEventListener('click', async (e) => {
    const button = e.currentTarget;
    const table = document.getElementById('attLogTable');
    button.disabled = true;
    try {
      const next = await apiRequest('/api/attendance?limit=100&page=' + (attendancePage + 1));
      if (!table.isConnected) return;
      attendancePage += 1;
      table.tBodies[0].insertAdjacentHTML('beforeend', attendanceRows(next.items));
      document.getElementById('attLogSearch').dispatchEvent(new Event('input'));
      if (!next.items.length || attendancePage * 100 >= next.pagination.total) button.remove();
    } catch (err) {
      showFeedback(err.message, 'error');
    } finally {
      button.disabled = false;
    }
  });
  attachTableFilter('attLogTable', 'attLogSearch', [{ id: 'attLogStatus', attr: 'status' }]);

  if (canMark) {
    const groupSel = document.getElementById('attGroupSelect');
    const listWrap = document.getElementById('bulkAttList');

    let attendanceStudents = [];
    async function loadGroupStudents() {
      const gid = groupSel?.value;
      if (!gid) {
        listWrap.innerHTML = `<div class="empty-state">Create a ${escapeHtml(gLabel.toLowerCase())} and enroll students first.</div>`;
        return;
      }
      const stuRes = await apiList(`/api/users/students?group_id=${gid}&limit=100`);
      if (viewId !== activeViewId || gid !== groupSel.value) return;
      const students = stuRes.items || [];
      attendanceStudents = students;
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
                        ${opt.label}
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
    if (viewId !== activeViewId) return;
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
        await loadActiveTab();
        manual.absences(entries, dateVal, attendanceStudents);
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });
  }
}

async function renderNoticesTab() {
  const viewId = activeViewId;
  const gLabel = L('group', 'Group');
  const canCreate = hasPerm('notices:manage') || hasPerm('notices:create');
  const canDelete = hasPerm('notices:manage');

  setHeader('Notices & Announcements', 'Targeted notice board with read/unread tracking & attachments');

  const [noticesRes, groupsRes] = await Promise.all([
    apiList('/api/notices?limit=50'),
    canCreate && hasPerm('groups:read') ? apiList('/api/groups?limit=100') : Promise.resolve({ items: [] }),
  ]);
  if (viewId !== activeViewId) return;

  const notices = noticesRes.items || [];
  const groupOpts = (groupsRes.items || [])
    .map((g) => `<option value="${g.id}">${escapeHtml(g.name)} ${g.section ? `(${escapeHtml(g.section)})` : ''}</option>`)
    .join('');

  const createCard = canCreate
    ? `
      <div class="card">
        <div class="card-header"><h3>Publish Notice</h3></div>
        <form id="noticeForm" class="form-grid">
          <div class="form-group"><label>Title</label><input name="title" class="form-control" placeholder="e.g. Mid-Term Examination" required /></div>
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
          <div class="form-group" style="grid-column:1 / -1;"><label>Message</label><textarea name="message" class="form-control" rows="3" placeholder="e.g. Write notice details for students and teachers..." required></textarea></div>
          <div class="form-group"><button type="submit" class="btn btn-primary btn-full">Publish Notice</button></div>
        </form>
      </div>
    `
    : '';

  const rows = notices
    .map((n) => {
      const aud = n.targetGroup ? n.targetGroup.name : n.target_type;
      return `
      <tr>
        <td><strong>${escapeHtml(n.title)}</strong> ${!n.is_read ? '<span class="badge badge-warning" style="margin-left:6px;">Unread</span>' : ''}</td>
        <td><span class="badge badge-info">${escapeHtml(aud)}</span></td>
        <td>${escapeHtml(n.author?.name || 'Staff')}</td>
        <td>${escapeHtml(String(n.createdAt || n.created_at || '').slice(0, 10))}</td>
        <td>
          <div class="row-action-wrap">
            <button type="button" class="card-text-link primary row-action-toggle">View</button>
            <div class="row-action-menu">
              ${['group','all'].includes(n.target_type) ? manual.share('Notice: ' + n.title, n.target_group_id) : ''}
              ${canDelete || (canCreate && n.author?.id === state.user.id) ? editButton('notices', n) : ''}
              <button type="button" class="row-action-item notice-info-btn" data-id="${n.id}">Info</button>
              ${!n.is_read ? `<button type="button" class="row-action-item mark-read-btn" data-id="${n.id}">Mark Read</button>` : ''}
              ${n.attachment_path ? `<a class="row-action-item" style="display:block;" href="${escapeHtml(n.attachment_path)}" target="_blank">Attachment</a>` : ''}
              ${canDelete ? `<button type="button" class="row-action-item danger del-notice-btn" data-id="${n.id}">Delete</button>` : ''}
            </div>
          </div>
        </td>
      </tr>`;
    })
    .join('');

  document.getElementById('viewContainer').innerHTML = `
    ${createCard}
    <div class="card">
      <div class="card-header">
        <h3>Notice Board</h3>
        <span class="badge ${(noticesRes.unreadCount || 0) > 0 ? 'badge-warning' : 'badge-success'}">Unread ${noticesRes.unreadCount || 0}</span>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Title</th><th>Audience</th><th>Author</th><th>Date</th><th>Action</th></tr></thead>
          <tbody>${rows || '<tr><td colspan="5" class="empty-state">No notices available.</td></tr>'}</tbody>
        </table>
      </div>
    </div>
  `;

  document.querySelectorAll('.notice-info-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const n = notices.find((x) => x.id === Number(btn.dataset.id));
      if (!n) return;
      openInfoModal('Notice Details', [
        { label: 'Title', value: n.title },
        { label: 'Audience', value: n.targetGroup ? n.targetGroup.name : n.target_type },
        { label: 'Author', value: n.author?.name || 'Staff' },
        { label: 'Date', value: String(n.createdAt || n.created_at || '').slice(0, 10) },
        { label: 'Message', value: n.message },
      ]);
    });
  });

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
  const viewId = activeViewId;
  const gLabel = L('group', 'Group');
  const sLabel = L('subject', 'Subject');
  const canManage = hasPerm('assignments:manage');
  setHeader('Assignments', canManage ? 'Create assignments and grade student submissions' : 'View and submit your assignments');

  const [listRes, groupsRes, subjectsRes] = await Promise.all([
    apiList('/api/assignments?limit=100'),
    canManage ? apiList('/api/groups?limit=100') : Promise.resolve({ items: [] }),
    canManage ? apiList('/api/subjects?limit=100') : Promise.resolve({ items: [] }),
  ]);
  if (viewId !== activeViewId) return;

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
          <div class="form-group"><label>Title</label><input name="title" class="form-control" placeholder="e.g. Algebra Practice Sheet" required /></div>
          <div class="form-group"><label>Deadline</label><input name="deadline" type="date" class="form-control" required /></div>
          <div class="form-group"><label>Max Marks</label><input name="max_marks" type="number" class="form-control" value="100" min="1" required /></div>
          <div class="form-group" style="grid-column:1 / -1;"><label>Description</label><input name="description" class="form-control" placeholder="e.g. Complete exercises 1 to 10 and upload PDF" /></div>
          <div class="form-group"><button type="submit" class="btn btn-primary btn-full">Create Assignment</button></div>
        </form>
      </div>
    `
    : '';

  const rows = items
    .map(
      (a) => `
      <tr>
        <td><strong>${escapeHtml(a.title)}</strong></td>
        <td>${escapeHtml(a.subject?.name || 'N/A')}</td>
        <td>${escapeHtml(a.group?.name || 'N/A')}</td>
        <td><span class="badge badge-warning">Due ${escapeHtml(a.deadline)}</span></td>
        <td>
          <div class="row-action-wrap">
            <button type="button" class="card-text-link primary row-action-toggle">View</button>
            <div class="row-action-menu">
              ${manual.share('Assignment: ' + a.title + ' · Due ' + a.deadline, a.group_id)}
              ${canManage ? editButton('assignments', a) : ''}
              <button type="button" class="row-action-item assign-info-btn" data-id="${a.id}">Info</button>
              ${
                canManage
                  ? `<button type="button" class="row-action-item view-subs-btn" data-id="${a.id}">Submissions</button>`
                  : a.my_submission?.marks_obtained != null
                  ? `<button type="button" class="row-action-item submission-grade-btn" data-id="${a.id}">View grade</button>`
                  : `<button type="button" class="row-action-item submit-assign-btn" data-id="${a.id}">${a.my_submission ? 'Edit submission' : 'Submit'}</button>`
              }
            </div>
          </div>
        </td>
      </tr>`
    )
    .join('');

  document.getElementById('viewContainer').innerHTML = `
    ${createCard}
    <div class="card">
      <div class="card-header"><h3>All Assignments</h3></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Title</th><th>${escapeHtml(sLabel)}</th><th>${escapeHtml(gLabel)}</th><th>Deadline</th><th>Action</th></tr></thead>
          <tbody>${rows || '<tr><td colspan="5" class="empty-state">No assignments available.</td></tr>'}</tbody>
        </table>
      </div>
    </div>
  `;

  document.querySelectorAll('.assign-info-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const a = items.find((x) => x.id === Number(btn.dataset.id));
      if (!a) return;
      openInfoModal('Assignment Details', [
        { label: 'Title', value: a.title },
        { label: sLabel, value: a.subject?.name || 'N/A' },
        { label: gLabel, value: a.group?.name || 'N/A' },
        { label: 'Deadline', value: a.deadline },
        { label: 'Max Marks', value: String(a.max_marks ?? 'N/A') },
        { label: 'Description', value: a.description || 'No description.' },
      ]);
    });
  });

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
            <td><button type="button" class="btn btn-primary btn-sm grade-sub-btn">${s.marks_obtained == null ? "Grade" : "Update grade"}</button></td>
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
    document.querySelectorAll('.submission-grade-btn').forEach((button) => {
      button.addEventListener('click', () => {
        const a = items.find((item) => item.id === Number(button.dataset.id));
        openInfoModal('Graded submission', [
          { label: 'Marks', value: a.my_submission.marks_obtained + ' / ' + a.max_marks },
          { label: 'Feedback', value: a.my_submission.feedback },
          { label: 'Your answer', value: a.my_submission.content_text },
        ]);
      });
    });
    document.querySelectorAll('.submit-assign-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const previous = items.find((item) => item.id === Number(btn.dataset.id))?.my_submission;
        const html = `
          <form id="subAssignForm">
            <div class="form-group"><label>Answer / Notes</label><textarea name="content_text" class="form-control" rows="4" placeholder="e.g. Write your answer or notes here...">${escapeHtml(previous?.content_text)}</textarea></div>
            ${previous?.file_path ? `<a href="${escapeHtml(previous.file_path)}" target="_blank" rel="noopener">Current file (kept unless replaced)</a>` : ""}
            <div class="form-group"><label>Upload File (PDF/Image, optional)</label><input name="file" type="file" accept=".pdf,image/*" class="form-control" /></div>
            <div class="modal-actions">
              <button type="button" id="cancelSubBtn" class="btn btn-accent">Cancel</button>
              <button type="submit" class="btn btn-primary">Submit</button>
            </div>
          </form>
        `;
        openModal(previous ? 'Edit submission' : 'Submit Assignment', html);
        if (previous) document.querySelector('#subAssignForm [type=submit]').textContent = 'Save changes';
        document.getElementById('cancelSubBtn')?.addEventListener('click', closeModal);
        document.getElementById('subAssignForm')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          try {
            await apiRequest(`/api/assignments/${btn.dataset.id}/submit`, { method: 'POST', body: new FormData(e.target) });
            closeModal();
            showFeedback(previous ? 'Submission updated' : 'Assignment submitted');
            await loadActiveTab();
          } catch (err) {
            showFeedback(err.message, 'error');
          }
        });
      });
    });
  }
}

async function renderQuizzesTab() {
  const viewId = activeViewId;
  const gLabel = L('group', 'Group');
  const sLabel = L('subject', 'Subject');
  const canManage = hasPerm('quizzes:manage');
  setHeader('Quizzes', canManage ? 'Create MCQ & short-answer quizzes' : 'Attempt quizzes and view scores');

  const [quizRes, groupsRes, subjectsRes] = await Promise.all([
    apiRequest('/api/quizzes'),
    canManage ? apiList('/api/groups?limit=100') : Promise.resolve({ items: [] }),
    canManage ? apiList('/api/subjects?limit=100') : Promise.resolve({ items: [] }),
  ]);
  if (viewId !== activeViewId) return;

  const quizzes = quizRes.items || [];
  const gOpts = (groupsRes.items || []).map((g) => `<option value="${g.id}">${escapeHtml(g.name)} ${g.section ? `(${escapeHtml(g.section)})` : ''}</option>`).join('');
  const sOpts = (subjectsRes.items || []).map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('');

  const createCard = canManage
    ? `
      <div class="card">
        <div class="card-header">
          <h3>Quiz Builder</h3>
          <span style="font-size:12px;color:var(--muted);">Click A/B/C/D to mark correct answer</span>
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
          <div id="quizBuilderFooter" style="display:flex;gap:12px;flex-wrap:wrap;justify-content:flex-start;align-items:center;margin-top:14px;">
            <button type="button" id="addQuizQBtn" class="btn btn-primary">Add Question</button>
            <button type="submit" id="createQuizBtn" class="btn btn-primary" style="display:none;">Create Quiz</button>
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
        <td>${manual.share('Quiz: ' + q.title, q.group_id, true)}
          ${
            canManage
              ? (q.editable ? editButton('quizzes', q, true) : '<span class="badge badge-info">Started</span>')
              : q.my_attempt
              ? `<span class="badge badge-success">${q.my_attempt.score !== null && q.my_attempt.score !== undefined ? `Score ${q.my_attempt.score}/${q.my_attempt.max_score}` : 'Attempted'}</span>`
              : `<button type="button" class="card-text-link primary attempt-quiz-btn" data-id="${q.id}">Attempt</button>`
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
          <thead><tr><th>Title</th><th>${escapeHtml(gLabel)}</th><th>${escapeHtml(sLabel)}</th><th>Duration</th><th>${canManage ? 'Status' : 'Action'}</th></tr></thead>
          <tbody>${rows || '<tr><td colspan="5" class="empty-state">No quizzes available.</td></tr>'}</tbody>
        </table>
      </div>
    </div>
  `;

  if (canManage) {
    const qWrap = document.getElementById('quizQuestionsWrap');

    const renumberQuestions = () => {
      const cards = qWrap.querySelectorAll('.quiz-q-card');
      cards.forEach((card, idx) => {
        const titleEl = card.querySelector('.quiz-q-num');
        if (titleEl) titleEl.textContent = `Question ${idx + 1}`;
      });
      const addBtn = document.getElementById('addQuizQBtn');
      const submitBtn = document.getElementById('createQuizBtn');
      const footer = document.getElementById('quizBuilderFooter');
      if (cards.length === 0) {
        if (addBtn) {
          addBtn.className = 'btn btn-primary';
          addBtn.textContent = 'Add Question';
        }
        if (submitBtn) submitBtn.style.display = 'none';
        if (footer) footer.style.justifyContent = 'flex-start';
      } else {
        if (addBtn) {
          addBtn.className = 'card-text-link primary';
          addBtn.textContent = '+ Add Another Question';
        }
        if (submitBtn) submitBtn.style.display = 'inline-flex';
        if (footer) footer.style.justifyContent = 'space-between';
      }
    };

    const addQuestionCard = () => {
      const card = document.createElement('div');
      card.className = 'quiz-q-card';
      card.dataset.correctIdx = '0';
      card.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px;">
          <strong class="quiz-q-num" style="font-size:14px;color:var(--primary);">Question</strong>
          <button type="button" class="card-text-link remove-quiz-q" style="color:var(--danger-text);">Remove</button>
        </div>
        <div class="quiz-q-meta-grid">
          <div class="form-group" style="margin-bottom:0;">
            <label>Marks</label>
            <input type="number" class="form-control quiz-q-marks" value="1" min="1" />
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label>Question Type</label>
            <select class="form-control quiz-q-type">
              <option value="mcq" selected>MCQ</option>
              <option value="short">Short Answer</option>
            </select>
          </div>
        </div>
        <div class="form-group" style="margin-bottom:12px;">
          <label>Question</label>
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
          <input type="text" class="form-control quiz-q-short-ans" placeholder="Expected answer" />
        </div>
      `;

      const typeSel = card.querySelector('.quiz-q-type');
      const optGrid = card.querySelector('.quiz-opt-grid');
      const shortWrap = card.querySelector('.quiz-short-wrap');
      typeSel?.addEventListener('change', () => {
        const isShort = typeSel.value === 'short';
        if (optGrid) optGrid.style.display = isShort ? 'none' : 'grid';
        card.querySelector('.quiz-q-short-ans').required = isShort;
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
      enhanceNumberInputs(card);
      renumberQuestions();
    };

    renumberQuestions();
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
        const attemptRes = await apiRequest('/api/quizzes/' + q.id + '/my-attempt').catch((err) => {
          showFeedback(err.message, 'error');
          return null;
        });
        if (!attemptRes) return;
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

        const startQuizModal = async () => {
          let started;
          try {
            started = await apiRequest('/api/quizzes/' + q.id + '/start', { method: 'POST' });
          } catch (err) {
            return showFeedback(err.message, 'error');
          }
          q.questions = started.questions;
          const deadline = Date.now() + started.remainingMs;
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
               <span id="quizTimerVal">Starting...</span>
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
              loadActiveTab();
            } catch (err) {
              showFeedback(err.message, 'error');
            }
          };

          let secsLeft;
          const timerEl = document.getElementById('quizTimerVal');
          const timerBar = document.getElementById('quizTimerBar');
          window._quizTimer = setInterval(() => {
            secsLeft = Math.ceil((deadline - Date.now()) / 1000);
            const mins = Math.floor(Math.max(0, secsLeft) / 60);
            const secs = Math.max(0, secsLeft) % 60;
            if (timerEl) timerEl.textContent = `${mins}m ${String(secs).padStart(2, '0')}s`;
            if (timerBar && secsLeft <= 60) timerBar.classList.add('urgent');
            if (secsLeft <= 1) submitQuiz();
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

async function renderResultsTab(subMode = 'exams') {
  const viewId = activeViewId;
  const gLabel = L('group', 'Group');
  const sLabel = L('subject', 'Subject');
  const canManage = hasPerm('results:manage') || hasPerm('results:manage_assigned');
  setHeader(subMode === 'results' ? 'Results & Rank Lists' : 'Exams', `Grading (${state.config.grading.toUpperCase()}), rank lists & PDF result cards`);

  const [examsRes, groupsRes, subjectsRes, studentsRes] = await Promise.all([
    apiRequest('/api/results/exams'),
    canManage ? apiList('/api/groups?limit=100') : Promise.resolve({ items: [] }),
    canManage ? apiList('/api/subjects?limit=100') : Promise.resolve({ items: [] }),
    canManage ? apiList('/api/users/students?limit=100') : apiRequest('/api/profile'),
  ]);
  if (viewId !== activeViewId) return;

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
          <div class="form-group"><label>Title</label><input name="title" class="form-control" placeholder="e.g. Mid-Term Examination" required /></div>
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
    .map((ex) => {
      const myMarkCell = !canManage
        ? `<td>${
            ex.my_mark
              ? ex.my_mark.appeared && ex.my_mark.marks_obtained !== null
                ? `<strong>${ex.my_mark.marks_obtained} / ${ex.max_marks}</strong><span class="badge badge-success" style="margin-left:10px;">${escapeHtml(ex.my_mark.gradeDisplay)}</span>`
                : '<span class="badge badge-danger">Absent</span>'
              : '<span class="muted">Pending</span>'
          }</td>`
        : '';
      return `
      <tr>
        <td>${escapeHtml(ex.exam_date)}</td>
        <td><strong>${escapeHtml(ex.title)}</strong></td>
        <td>${escapeHtml(ex.group?.name || 'N/A')}</td>
        <td>${escapeHtml(ex.subject?.name || 'N/A')}</td>
        <td>${ex.max_marks}</td>
        ${myMarkCell}
        ${
          canManage
            ? `<td>
                 <div class="row-action-wrap">
                   <button type="button" class="card-text-link primary row-action-toggle">View</button>
                   <div class="row-action-menu">
                     ${manual.share('Exam: ' + ex.title + ' · ' + ex.exam_date, ex.group_id)}
                     ${editButton('results/exams', ex)}
                     <button type="button" class="row-action-item enter-marks-btn" data-id="${ex.id}" data-gid="${ex.group_id}">Enter Marks</button>
                     <button type="button" class="row-action-item view-rank-btn" data-gid="${ex.group_id}">Rank List</button>
                   </div>
                 </div>
               </td>`
            : ''
        }
      </tr>`;
    })
    .join('');

  if (subMode === 'results') {
    const stuList = canManage ? (studentsRes.items || []) : [];
    const stuOpts = stuList
      .map((s) => `<option value="${s.id}">${escapeHtml(s.user?.name || 'Student')} (${escapeHtml(s.roll_number)})</option>`)
      .join('');
    const groupsList = groupsRes.items || [];

    const mySummaryRows = !canManage
      ? exams
          .map((ex) => `
            <tr>
              <td>${escapeHtml(ex.exam_date)}</td>
              <td><strong>${escapeHtml(ex.title)}</strong></td>
              <td>${escapeHtml(ex.subject?.name || 'N/A')}</td>
              <td>${
                ex.my_mark
                  ? ex.my_mark.appeared && ex.my_mark.marks_obtained !== null
                    ? `<strong>${ex.my_mark.marks_obtained} / ${ex.max_marks}</strong><span class="badge badge-success" style="margin-left:10px;">${escapeHtml(ex.my_mark.gradeDisplay)}</span>`
                    : '<span class="badge badge-danger">Absent</span>'
                  : '<span class="muted">Pending</span>'
              }</td>
            </tr>`)
          .join('')
      : '';

    const myTotalObt = !canManage
      ? exams.reduce((sum, ex) => sum + (ex.my_mark?.appeared && ex.my_mark.marks_obtained !== null ? Number(ex.my_mark.marks_obtained) : 0), 0)
      : 0;
    const myTotalMax = !canManage
      ? exams.reduce((sum, ex) => sum + (ex.my_mark ? Number(ex.max_marks) : 0), 0)
      : 0;
    const myPct = myTotalMax > 0 ? Math.round((myTotalObt / myTotalMax) * 1000) / 10 : 0;

    if (canManage) {
      document.getElementById('viewContainer').innerHTML = `
        <div class="card">
          <div class="card-header"><h3>Student Result Card PDF</h3></div>
          <div class="form-grid" style="align-items:start;">
            <div class="form-group">
              <label>Select Student</label>
              <select id="resCardStudentSel" class="form-control">${stuOpts || '<option value="">No students</option>'}</select>
            </div>
            <div class="form-group" style="display:flex;align-items:flex-end;">
              <button type="button" id="resCardDownloadBtn" class="btn btn-primary">Download Result Card PDF</button>
            </div>
          </div>
        </div>
        <div class="card">
          <div class="card-header"><h3>${escapeHtml(L('group', 'Group'))} Rank List</h3></div>
          <div class="form-grid" style="align-items:start;">
            <div class="form-group">
              <label>Select ${escapeHtml(gLabel)}</label>
              <select id="resRankGroupSel" class="form-control">${gOpts || '<option value="">No groups</option>'}</select>
            </div>
            <div class="form-group">
              <label>Exam (Optional)</label>
              <select id="resRankExamSel" class="form-control"><option value="">All Exams</option></select>
            </div>
          </div>
          <div id="resRankTableWrap" class="table-wrap" style="margin-top:12px;">
            <div class="muted">Select a ${escapeHtml(gLabel.toLowerCase())} to view rank list</div>
          </div>
        </div>
      `;

      document.getElementById('resCardDownloadBtn')?.addEventListener('click', () => {
        const sid = document.getElementById('resCardStudentSel')?.value;
        if (!sid) return showFeedback('Select a student first', 'error');
        window.open(`/api/results/report-card/${sid}/pdf`, '_blank');
      });

      const rankGrpSel = document.getElementById('resRankGroupSel');
      const rankExamSel = document.getElementById('resRankExamSel');
      const syncRankExamOpts = () => {
        const gid = rankGrpSel?.value;
        const matchingExams = exams.filter((ex) => String(ex.group_id) === String(gid));
        if (rankExamSel) {
          rankExamSel.innerHTML = `<option value="">All Exams</option>${matchingExams.map((ex) => `<option value="${ex.id}">${escapeHtml(ex.title)} (${escapeHtml(ex.exam_date)})</option>`).join('')}`;
        }
      };

      const loadInlineRankList = async () => {
        const gid = rankGrpSel?.value;
        const wrap = document.getElementById('resRankTableWrap');
        if (!gid || !wrap) return;
        const exId = rankExamSel?.value;
        try {
          const rRes = await apiRequest(`/api/results/rank-list/${gid}${exId ? `?exam_id=${encodeURIComponent(exId)}` : ''}`);
          const items = rRes.items || [];
          const rRows = items
            .map(
              (r) => `
              <tr>
                <td data-label="Rank"><strong>#${r.rank}</strong></td>
                <td data-label="Student">${escapeHtml(r.student_name)}</td>
                <td data-label="${escapeHtml(L('rollLabel', 'Roll No'))}">${escapeHtml(r.roll_number)}</td>
                <td data-label="Total">${r.totalObtained} / ${r.totalMax}</td>
                <td data-label="Result"><span class="badge badge-info">${escapeHtml(r.display)}</span></td>
                <td data-label="Action"><a class="card-text-link primary" href="/api/results/report-card/${r.student_id}/pdf" target="_blank">Result Card PDF</a></td>
              </tr>`
            )
            .join('');
          wrap.innerHTML = `<table><thead><tr><th>Rank</th><th>Student</th><th>${escapeHtml(L('rollLabel', 'Roll No'))}</th><th>Total</th><th>Result</th><th>Action</th></tr></thead><tbody>${rRows || '<tr><td colspan="6" class="empty-state">No students in this group.</td></tr>'}</tbody></table>`;
        } catch (err) {
          wrap.innerHTML = `<div class="muted">${escapeHtml(err.message)}</div>`;
        }
      };

      if (groupsList.length > 0) {
        syncRankExamOpts();
        loadInlineRankList();
      }
      rankGrpSel?.addEventListener('change', () => {
        syncRankExamOpts();
        loadInlineRankList();
      });
      rankExamSel?.addEventListener('change', loadInlineRankList);
    } else {
      document.getElementById('viewContainer').innerHTML = `
        <div class="card">
          <div class="card-header">
            <h3>My Result Summary${myTotalMax > 0 ? ` (${myTotalObt} / ${myTotalMax} | ${myPct}%)` : ''}</h3>
            ${
              studentIdForCard
                ? `<a class="card-text-link primary" href="/api/results/report-card/${studentIdForCard}/pdf" target="_blank">Download Result Card PDF</a>`
                : ''
            }
          </div>
          <div class="table-wrap"><table><thead><tr><th>Date</th><th>Exam</th><th>${escapeHtml(sLabel)}</th><th>Result</th></tr></thead><tbody>${mySummaryRows || '<tr><td colspan="4" class="empty-state">No exam results yet.</td></tr>'}</tbody></table></div>
        </div>
      `;
    }
  } else {
    document.getElementById('viewContainer').innerHTML = `
      ${createCard}
      <div class="card">
        <div class="card-header">
          <h3>Exams</h3>
          ${
            !canManage && studentIdForCard
              ? `<a class="card-text-link primary" href="/api/results/report-card/${studentIdForCard}/pdf" target="_blank">Download Result Card PDF</a>`
              : ''
          }
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Date</th><th>Title</th><th>${escapeHtml(gLabel)}</th><th>${escapeHtml(sLabel)}</th><th>Max Marks</th>${canManage ? '<th>Action</th>' : '<th>My Marks</th>'}</tr></thead>
            <tbody>${examRows || '<tr><td colspan="6" class="empty-state">No exams scheduled.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;
  }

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
        const loaded = await Promise.all([
          apiList(`/api/users/students?group_id=${btn.dataset.gid}&limit=100`),
          apiRequest(`/api/results/marks/${examId}`),
        ]).catch((err) => {
          showFeedback(err.message, 'error');
          return null;
        });
        if (!loaded) return;
        const [stuRes, marksRes] = loaded;
        const stus = stuRes.items || [];
        const existingMap = new Map((marksRes.items || []).map((m) => [String(m.student_id), m]));
        const rows = stus
          .map((s) => {
            const existing = existingMap.get(String(s.id));
            const val = existing && existing.marks_obtained !== null && existing.marks_obtained !== undefined ? existing.marks_obtained : '';
            return `
          <tr data-sid="${s.id}">
            <td><strong>${escapeHtml(s.user?.name)}</strong> (${escapeHtml(s.roll_number)})</td>
            <td><input type="number" class="form-control mk-val" value="${escapeHtml(String(val))}" min="0" step="0.5" placeholder="Marks" style="min-width:95px;max-width:120px;" /></td>
            <td><button type="button" class="btn ${val !== '' ? 'btn-secondary' : 'btn-primary'} btn-sm save-mk-btn">${val !== '' ? 'Update' : 'Save'}</button></td>
          </tr>`;
          })
          .join('');
        openModal('Enter Marks', `<div class="table-wrap"><table><thead><tr><th>Student</th><th>Marks</th><th>Action</th></tr></thead><tbody>${rows}</tbody></table></div>`, { wide: true });
        document.getElementById('appModalBody').querySelectorAll('.save-mk-btn').forEach((sBtn) => {
          sBtn.addEventListener('click', async () => {
            const tr = sBtn.closest('tr');
            const rawVal = String(tr.querySelector('.mk-val').value ?? '').trim();
            if (rawVal === '') {
              return showFeedback('Please enter marks before saving', 'error');
            }
            try {
              await apiRequest('/api/results/marks', {
                method: 'POST',
                body: JSON.stringify({
                  exam_id: examId,
                  student_id: Number(tr.dataset.sid),
                  appeared: true,
                  marks_obtained: Number(rawVal),
                }),
              });
              sBtn.textContent = 'Saved';
              sBtn.className = 'btn btn-secondary btn-sm save-mk-btn';
              showFeedback('Marks saved');
              loadActiveTab();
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

async function renderMySalaryTab() {
  const viewId = activeViewId;
  setHeader('My Salary', 'View your monthly salary records and download salary slips');
  const res = await apiRequest('/api/salaries');
  if (viewId !== activeViewId) return;
  const items = res.items || [];
  const rows = items
    .map((s) => {
      const statusBadge = s.status === 'paid'
        ? '<span class="badge badge-success">Paid</span>'
        : '<span class="badge badge-warning">Pending</span>';
      return `
      <tr>
        <td><strong>${escapeHtml(s.month)}</strong></td>
        <td>INR ${Number(s.base_salary).toLocaleString('en-IN')}</td>
        <td>INR ${Number(s.bonus).toLocaleString('en-IN')}</td>
        <td>INR ${Number(s.deductions).toLocaleString('en-IN')}</td>
        <td><strong>INR ${Number(s.net_salary).toLocaleString('en-IN')}</strong></td>
        <td>${statusBadge}</td>
        <td>
          <div class="row-action-wrap">
            <button type="button" class="card-text-link primary row-action-toggle">View</button>
            <div class="row-action-menu">
              <button type="button" class="row-action-item my-sal-info-btn" data-id="${s.id}">Info</button>
              <a class="row-action-item" style="display:block;" href="/api/salaries/${s.id}/slip/pdf" target="_blank">Slip PDF</a>
            </div>
          </div>
        </td>
      </tr>`;
    })
    .join('');

  document.getElementById('viewContainer').innerHTML = `
    <div class="card">
      <div class="card-header"><h3>Monthly Salary History</h3></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Month</th><th>Base</th><th>Bonus</th><th>Deductions</th><th>Net Salary</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>${rows || '<tr><td colspan="7" class="empty-state">No salary records yet.</td></tr>'}</tbody>
        </table>
      </div>
    </div>
  `;

  document.querySelectorAll('.my-sal-info-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const s = items.find((x) => String(x.id) === String(btn.dataset.id));
      if (!s) return;
      const reasonParts = [];
      if ((s.absent_days || 0) > 0 && Number(s.deductions) > 0) {
        reasonParts.push(`Absent on ${(s.absent_dates || []).join(', ')}`);
      }
      if (s.notes) reasonParts.push(s.notes);
      openInfoModal('Salary Details', [
        { label: 'Month', value: s.month },
        { label: 'Status', value: s.status === 'paid' ? 'Paid' : 'Pending' },
        { label: 'Base Salary', value: `INR ${Number(s.base_salary).toLocaleString('en-IN')}` },
        { label: 'Bonus', value: `INR ${Number(s.bonus).toLocaleString('en-IN')}` },
        { label: 'Deductions', value: `INR ${Number(s.deductions).toLocaleString('en-IN')}` },
        { label: 'Net Salary', value: `INR ${Number(s.net_salary).toLocaleString('en-IN')}` },
        { label: 'Absent Days', value: String(s.absent_days || 0) },
        { label: 'Paid On', value: s.paid_date || 'Pending' },
        { label: 'Payment Method', value: s.payment_method ? String(s.payment_method).toUpperCase() : 'N/A' },
        { label: 'Reference No', value: s.reference_no || 'N/A' },
        { label: 'Reason / Notes', value: reasonParts.length ? reasonParts.join(' | ') : 'None' },
      ]);
    });
  });
}

async function renderFeesTab() {
  const viewId = activeViewId;
  const gLabel = L('group', 'Group');
  const canManage = hasPerm('fees:manage');
  const canSalary = hasPerm('salary:manage');
  setHeader('Fees & Receipts', canManage ? 'Manage fee structures, discounts, payments, teacher salaries & PDF receipts' : 'View your fee dues and download receipts');

  const [assignRes, defaultersRes, groupsRes, structRes, salaryRes, tchSalListRes, integrations] = await Promise.all([
    apiList('/api/fees/assignments?limit=100'),
    canManage ? apiRequest('/api/fees/defaulters') : Promise.resolve({ items: [] }),
    canManage ? apiList('/api/groups?limit=100') : Promise.resolve({ items: [] }),
    canManage ? apiRequest('/api/fees/structures') : Promise.resolve({ items: [] }),
    canSalary ? apiRequest('/api/salaries') : Promise.resolve({ items: [] }),
    canSalary ? apiRequest('/api/teacher-attendance/teachers') : Promise.resolve({ items: [] }),
    Promise.all([apiRequest('/api/manual'), apiRequest('/api/fees/upi')]),
  ]);
  if (viewId !== activeViewId) return;

  const assignments = assignRes.items || [];
  manual.loadFees(assignments, integrations);
  const defaulters = defaultersRes.items || [];
  const structures = structRes.items || [];
  const gOpts = (groupsRes.items || []).map((g) => `<option value="${g.id}">${escapeHtml(g.name)} ${g.section ? `(${escapeHtml(g.section)})` : ''}</option>`).join('');

  const assignCard = canManage
    ? `
      <div class="card">
        <div class="card-header">
          <h3>Assign Fee to ${escapeHtml(gLabel)}</h3>
        </div>
        <form id="assignFeeForm" class="form-grid">
          <div class="form-group"><label>${escapeHtml(gLabel)}</label><select name="group_id" class="form-control" required>${gOpts}</select></div>
          <div class="form-group"><label>Fee Title</label><input name="title" class="form-control" placeholder="e.g. Tuition Fee" required /></div>
          <div class="form-group"><label>Amount (INR)</label><input name="total_amount" type="number" class="form-control" value="1000" min="1" required /></div>
          <div class="form-group"><label>Discount (INR)</label><input name="discount_amount" type="number" class="form-control" value="0" min="0" /></div>
          <div class="form-group"><label>Due Date</label><input name="due_date" type="date" class="form-control" /></div>
          <div class="form-group"><button type="submit" class="btn btn-primary btn-full">Assign Fee</button></div>
        </form>
      </div>
    `
    : '';

  const rows = assignments
    .map((f) => {
      const pending = Math.max(0, Math.round((f.net_amount - f.paid_amount) * 100) / 100);
      const badgeCls = f.status === 'paid' ? 'badge-success' : f.status === 'partial' ? 'badge-warning' : 'badge-danger';
      const receipts = f.payments.filter(p => p.receipt).sort((a,b) => b.id - a.id);
      return `
        <tr data-status="${escapeHtml(f.status)}">
          <td><strong>${escapeHtml(f.student?.user?.name || '')}</strong></td>
          <td>${escapeHtml(f.title)}</td>
          <td>${f.net_amount} (Disc ${f.discount_amount})</td>
          <td>${f.paid_amount}</td>
          <td>${pending}</td>
          <td><span class="badge ${badgeCls}">${escapeHtml(f.status)}</span></td>
          <td>
            ${manual.waiting(f.id) ? '<span class="badge badge-warning">Under review</span>' : ''}
            <div class="row-action-wrap">
              <button type="button" class="card-text-link primary row-action-toggle">View</button>
              <div class="row-action-menu">
                ${manual.waiting(f.id) ? '' : manual.feeAction(f, pending)}
                ${canManage && !manual.waiting(f.id) && !f.paid_amount && !f.payments.length ? editButton('fees/assignments', f) : ''}
                ${canManage && !manual.waiting(f.id) && pending > 0 ? `<button type="button" class="row-action-item record-pay-btn" data-id="${f.id}" data-pending="${pending}">Pay</button>` : ''}
                ${receipts.map(p => `<a class="row-action-item" style="display:block;" href="/api/fees/receipts/${p.receipt.id}/pdf" target="_blank">Receipt PDF${receipts.length > 1 ? ' · ₹' + escapeHtml(p.amount) : ''}</a>`).join('')}
              </div>
            </div>
          </td>
        </tr>`;
    })
    .join('');

  const defaulterRows = defaulters
    .map((d) => {
      const pending = Number(d.pending_amount);
      return `
        <tr>
          <td><strong>${escapeHtml(d.student?.user?.name || 'N/A')}</strong></td>
          <td>${escapeHtml(d.title || 'N/A')}</td>
          <td>${d.net_amount ?? 0}</td>
          <td>${d.paid_amount ?? 0}</td>
          <td><span class="badge badge-danger">${pending}</span></td>
          <td>${d.due_date ? escapeHtml(String(d.due_date).slice(0, 10)) : 'N/A'}</td>
          <td>${manual.waiting(d.id) ? 'Under review' : `<button type="button" class="card-text-link primary record-pay-btn" data-id="${d.id}" data-pending="${pending}">Pay</button> ${manual.feeAction(d, pending, true)}`}</td>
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
        <td>${editButton('fees/structures', st, true)}<button type="button" class="card-text-link primary use-fee-struct-btn" data-gid="${st.group_id || ''}" data-title="${escapeHtml(st.title)}" data-amount="${st.amount}" data-due="${escapeHtml(st.due_date || '')}">Use in Assign</button></td>
      </tr>`
    )
    .join('');

  if (!manual.hasHistory() && state.feeSubTab === 'upi') state.feeSubTab = 'records';
  const subTab = canManage ? state.feeSubTab || 'records' : 'records';
  const salaries = salaryRes.items || [];
  const salTeachers = tchSalListRes.items || [];
  const curMonth = localDate().slice(0, 7);
  const salTeacherOpts = salTeachers.map((t) => `<option value="${t.id}">${escapeHtml(t.name)}</option>`).join('');
  const salRows = salaries
    .map(
      (s) => `
      <tr>
        <td><strong>${escapeHtml(s.month)}</strong></td>
        <td>${escapeHtml(s.teacher?.name || '')}</td>
        <td><strong>INR ${Number(s.net_salary).toLocaleString('en-IN')}</strong></td>
        <td><span class="badge ${s.status === 'paid' ? 'badge-success' : 'badge-warn'}">${escapeHtml(s.status)}</span></td>
        <td>
          <div class="row-action-wrap">
            <button type="button" class="card-text-link primary row-action-toggle">View</button>
            <div class="row-action-menu">
              ${s.status === 'pending' ? editButton('salaries', s) : ''}
              <button type="button" class="row-action-item sal-info-btn" data-id="${s.id}">Info</button>
              ${s.status !== 'paid' ? `<button type="button" class="row-action-item pay-sal-btn" data-id="${s.id}" data-name="${escapeHtml(s.teacher?.name || '')}" data-net="${s.net_salary}">Mark Paid</button>` : ''}
              <a class="row-action-item" style="display:block;" href="/api/salaries/${s.id}/slip/pdf" target="_blank">Slip PDF</a>
            </div>
          </div>
        </td>
      </tr>`
    )
    .join('');

  const subTabsBar = canManage
    ? `
      <div class="sub-tabs">
        <button type="button" class="sub-tab-btn ${subTab === 'records' ? 'active' : ''}" data-fee-tab="records">Fee Records (${assignments.length})</button>
        ${manual.hasHistory() ? `<button type="button" class="sub-tab-btn ${subTab === 'upi' ? 'active' : ''}" data-fee-tab="upi">Payment verification (${manual.count()})</button>` : ''}
        <button type="button" class="sub-tab-btn ${subTab === 'assign' ? 'active' : ''}" data-fee-tab="assign">Assign Fee</button>
        <button type="button" class="sub-tab-btn ${subTab === 'structures' ? 'active' : ''}" data-fee-tab="structures">Fee Structures (${structures.length})</button>
        <button type="button" class="sub-tab-btn ${subTab === 'defaulters' ? 'active' : ''}" data-fee-tab="defaulters">Defaulters (${defaulters.length})</button>
        ${canSalary ? `<button type="button" class="sub-tab-btn ${subTab === 'salary' ? 'active' : ''}" data-fee-tab="salary">Teacher Salary (${salaries.length})</button>` : ''}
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
                 <div class="form-group"><label>Amount (INR)</label><input name="amount" type="number" class="form-control" value="1000" min="1" required /></div>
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
               <button type="button" id="sendFeeRemindBtn" class="card-text-link primary">Send Reminders (${defaulters.length})</button>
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
    ${manual.history(subTab)}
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
    ${
      canSalary
        ? `<div id="feeSalaryPane" style="display:${subTab === 'salary' ? 'block' : 'none'};">
             <div class="card">
               <div class="card-header"><h3>Set or Update Teacher Salary</h3></div>
               <form id="upsertSalaryForm" class="form-grid salary-form-grid" style="align-items:start;">
                 <div class="form-group"><label>Teacher</label><select id="salTeacherSel" name="teacher_id" class="form-control" required>${salTeacherOpts}</select></div>
                 <div class="form-group"><label>Month</label><input id="salMonthInp" name="month" type="month" class="form-control" value="${curMonth}" required /></div>
                 <div class="form-group"><label>Base Salary (INR)</label><input id="salBaseInp" name="base_salary" type="number" class="form-control" value="30000" min="0" required /></div>
                 <div class="form-group"><label>Bonus (INR)</label><input name="bonus" type="number" class="form-control" value="0" min="0" /></div>
                 <div class="form-group">
                   <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                     <label style="margin-bottom:0;">Deductions (INR)</label>
                     <button type="button" id="salCalcDeductBtn" class="card-text-link primary" style="font-size:12px;">Auto</button>
                   </div>
                   <input id="salDeductInp" name="deductions" type="number" class="form-control" value="0" min="0" />
                   <div id="salDeductInfo" class="muted" style="font-size:12px;margin-top:4px;white-space:nowrap;overflow:visible;"></div>
                 </div>
                 <div class="form-group" style="grid-column:span 2;"><label>Notes</label><input name="notes" class="form-control" placeholder="Optional note" /></div>
                 <div class="form-group" style="grid-column:1 / -1;"><button type="submit" class="btn btn-primary">Save Salary</button></div>
               </form>
             </div>
             <div class="card">
               <div class="card-header"><h3>Teacher Salary Records</h3></div>
               <div class="table-wrap">
                 <table>
                   <thead><tr><th>Month</th><th>Teacher</th><th>Net Salary</th><th>Status</th><th>Action</th></tr></thead>
                   <tbody>${salRows || '<tr><td colspan="5" class="empty-state">No salary records yet.</td></tr>'}</tbody>
                 </table>
               </div>
             </div>
           </div>`
        : ''
    }
  `;

  document.querySelectorAll('.sal-info-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const s = salaries.find((x) => x.id === Number(btn.dataset.id));
      if (!s) return;
      openInfoModal('Salary Details', [
        { label: 'Month', value: s.month },
        { label: 'Teacher', value: s.teacher?.name || 'N/A' },
        { label: 'Absent Days', value: String(s.absent_days || 0) },
        { label: 'Base Salary', value: `INR ${Number(s.base_salary).toLocaleString('en-IN')}` },
        { label: 'Bonus', value: `INR ${Number(s.bonus).toLocaleString('en-IN')}` },
        { label: 'Deductions', value: `INR ${Number(s.deductions).toLocaleString('en-IN')}` },
        { label: 'Net Salary', value: `INR ${Number(s.net_salary).toLocaleString('en-IN')}` },
        { label: 'Status', value: s.status },
        { label: 'Notes', value: s.notes || 'N/A' },
      ]);
    });
  });

  document.querySelectorAll('[data-fee-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.feeSubTab = btn.dataset.feeTab;
      document.querySelectorAll('[data-fee-tab]').forEach((b) => b.classList.toggle('active', b === btn));
      const pRec = document.getElementById('feeRecordsPane');
      const pAsg = document.getElementById('feeAssignPane');
      const pStr = document.getElementById('feeStructuresPane');
      const pDef = document.getElementById('feeDefaultersPane');
      const pSal = document.getElementById('feeSalaryPane');
      const history = document.getElementById('upiHistory');
      if (history) history.style.display = state.feeSubTab === 'upi' ? 'block' : 'none';
      if (pRec) pRec.style.display = state.feeSubTab === 'records' ? 'block' : 'none';
      if (pAsg) pAsg.style.display = state.feeSubTab === 'assign' ? 'block' : 'none';
      if (pStr) pStr.style.display = state.feeSubTab === 'structures' ? 'block' : 'none';
      if (pDef) pDef.style.display = state.feeSubTab === 'defaulters' ? 'block' : 'none';
      if (pSal) pSal.style.display = state.feeSubTab === 'salary' ? 'block' : 'none';
    });
  });

  const calcSalDeduction = async (fillInput = true) => {
    const tid = document.getElementById('salTeacherSel')?.value;
    const month = document.getElementById('salMonthInp')?.value;
    const base = document.getElementById('salBaseInp')?.value;
    const infoEl = document.getElementById('salDeductInfo');
    const dedEl = document.getElementById('salDeductInp');
    if (!tid || !month || base === '' || Number(base) < 0) {
      if (infoEl) infoEl.textContent = '';
      return;
    }
    try {
      const res = await apiRequest(`/api/salaries/calculate-deduction?teacher_id=${encodeURIComponent(tid)}&month=${encodeURIComponent(month)}&base_salary=${encodeURIComponent(base)}`);
      if (fillInput && dedEl) dedEl.value = res.suggested_deduction;
      if (infoEl) {
        const msg = `${res.absent_days} absent day(s) of ${res.working_days_in_month} working days (INR ${res.per_day}/day)`;
        infoEl.textContent = msg;
        infoEl.title = msg;
      }
    } catch {
      if (infoEl) infoEl.textContent = '';
    }
  };
  document.getElementById('salTeacherSel')?.addEventListener('change', () => calcSalDeduction(true));
  document.getElementById('salMonthInp')?.addEventListener('change', () => calcSalDeduction(true));
  document.getElementById('salBaseInp')?.addEventListener('input', () => calcSalDeduction(true));
  document.getElementById('salCalcDeductBtn')?.addEventListener('click', () => calcSalDeduction(true));

  document.getElementById('upsertSalaryForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const fd = Object.fromEntries(new FormData(e.target).entries());
      const res = await apiRequest('/api/salaries', { method: 'POST', body: JSON.stringify(fd) });
      showFeedback(res.message);
      loadActiveTab();
    } catch (err) {
      showFeedback(err.message, 'error');
    }
  });

  document.querySelectorAll('.pay-sal-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const today = localDate();
      openModal(
        `Pay Salary | ${btn.dataset.name}`,
        `<form id="paySalaryForm" style="display:flex;flex-direction:column;gap:12px;">
          <div class="muted">Net Amount INR ${Number(btn.dataset.net).toLocaleString('en-IN')}</div>
          <div class="form-group"><label>Payment Date</label><input name="paid_date" type="date" class="form-control" value="${today}" required /></div>
          <div class="form-group"><label>Method</label>
            <select name="payment_method" class="form-control">
              <option value="bank_transfer">Bank Transfer</option>
              <option value="upi">UPI</option>
              <option value="cash">Cash</option>
              <option value="cheque">Cheque</option>
            </select>
          </div>
          <div class="form-group"><label>Reference No</label><input name="reference_no" class="form-control" placeholder="Transaction or reference ID" /></div>
          <div class="modal-actions">
            <button type="button" id="cancelPaySal" class="btn btn-accent">Cancel</button>
            <button type="submit" class="btn btn-primary">Confirm Payment</button>
          </div>
        </form>`
      );
      document.getElementById('cancelPaySal')?.addEventListener('click', closeModal);
      document.getElementById('paySalaryForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          const res = await apiRequest(`/api/salaries/${btn.dataset.id}/pay`, {
            method: 'PUT',
            body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())),
          });
          showFeedback(res.message);
          closeModal();
          loadActiveTab();
        } catch (err) {
          showFeedback(err.message, 'error');
        }
      });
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
            <div class="form-group"><label>Amount (Max ${btn.dataset.pending})</label><input name="amount" type="number" class="form-control" max="${btn.dataset.pending}" min="0.01" step="0.01" value="${btn.dataset.pending}" required /></div>
            <div class="form-group">
              <label>Method</label>
              <select name="method" class="form-control">
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="online">Online</option>
              </select>
            </div>
            <div class="form-group"><label>Reference No (required for UPI)</label><input name="reference_no" class="form-control" placeholder="e.g. TXN123456" /></div>
            <div class="form-group" style="grid-column:1 / -1;">
              <div class="modal-actions">
                <button type="button" id="cancelPayBtn" class="btn btn-accent">Cancel</button>
                <button type="submit" class="btn btn-primary">Record Payment</button>
              </div>
            </div>
          </form>
        `;
        openModal('Record Fee Payment', html);
        const fields = document.getElementById('payFeeForm').elements;
        fields.method.addEventListener('change', () => {
          fields.reference_no.required = fields.method.value === 'upi';
          fields.reference_no.pattern = fields.method.value === 'upi' ? '[A-Za-z0-9]{8,35}' : '.*';
        });
        const paymentKey = Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, '0')).join('');
        document.getElementById('cancelPayBtn')?.addEventListener('click', closeModal);
        document.getElementById('payFeeForm')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          try {
            const fd = Object.fromEntries(new FormData(e.target).entries());
            fd.fee_assignment_id = btn.dataset.id;
            fd.request_key = paymentKey;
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

async function renderCertificatesTab(subMode = 'issue') {
  const viewId = activeViewId;
  const canTemplate = hasPerm('certificates:template_manage');
  const canApprove = hasPerm('certificates:approve');
  const canRequest = hasPerm('certificates:request');
  const today = localDate();

  setHeader('Certificates & QR Verification', 'Design coordinate templates, issue single/bulk PDF certificates & verify via QR');

  const [tplRes, certRes, stuRes] = await Promise.all([
    apiRequest('/api/certificates/templates'),
    apiRequest('/api/certificates'),
    canApprove || canRequest ? apiList('/api/users/students?limit=100') : Promise.resolve({ items: [] }),
  ]);
  if (viewId !== activeViewId) return;

  const templates = tplRes.items || [];
  const certs = certRes.items || [];
  const students = stuRes.items || [];
  const defPos = tplRes.defaultPositions;

  const tplOpts = templates.map((t) => `<option value="${t.id}">${escapeHtml(t.name)}</option>`).join('');
  const stuOpts = students.map((s) => `<option value="${s.id}">${escapeHtml(s.user?.name)} (${escapeHtml(s.roll_number)})</option>`).join('');

  const tplCard = canTemplate
    ? `
      <div class="card">
        <div class="card-header"><h3>Create Template</h3></div>
        <form id="createTplForm" class="form-grid">
          <div class="form-group"><label>Template Name</label><input name="name" class="form-control" placeholder="e.g. Course Completion" required /></div>
          <div class="form-group"><label>Background Image (Optional)</label><input name="background_image" type="file" accept="image/png,image/jpeg" class="form-control" /></div>
          <div class="form-group"><label>Signature Image (Optional)</label><input name="signature" type="file" accept="image/png,image/jpeg" class="form-control" /></div>
          <div class="form-group"><label>Min Attendance %</label><input name="min_attendance_pct" type="number" class="form-control" value="75" min="0" max="100" /></div>
          <div class="form-group"><label>Min Marks %</label><input name="min_marks_pct" type="number" class="form-control" value="40" min="0" max="100" /></div>
          <div class="form-group" style="grid-column:1 / -1;"><button type="submit" class="btn btn-primary">Create Template</button></div>
        </form>
      </div>

      <div class="card">
        <div class="card-header"><h3>Edit Template Fields</h3></div>
        ${
          templates.length
            ? `<form id="editTplFieldsForm" class="form-grid">
                <div class="form-group" style="grid-column:1 / -1;"><div style="max-width:300px;"><label>Select Template</label><select id="editFieldsTplSelect" class="form-control">${tplOpts}</select></div></div>
                <div class="form-group" style="grid-column:1 / -1;"><label for="editTemplateName">Template name</label><input id="editTemplateName" class="form-control" maxlength="150" required /></div>
                <div class="form-group"><label for="editTemplateAttendance">Minimum attendance (%)</label><input id="editTemplateAttendance" type="number" class="form-control" min="0" max="100" required /></div>
                <div class="form-group"><label for="editTemplateMarks">Minimum marks (%)</label><input id="editTemplateMarks" type="number" class="form-control" min="0" max="100" required /></div>
                <div class="form-group" style="grid-column:1 / -1;">
                  <label>Fields to Show on Certificate (tick what you want to include)</label>
                  <div class="role-check-group">
                    <label class="role-check-pill"><input type="checkbox" class="cert-field-toggle" data-field="title" checked /><span>Title</span></label>
                    <label class="role-check-pill"><input type="checkbox" class="cert-field-toggle" data-field="studentName" checked /><span>Student Name</span></label>
                    <label class="role-check-pill"><input type="checkbox" class="cert-field-toggle" data-field="body" checked /><span>Body Text</span></label>
                    <label class="role-check-pill"><input type="checkbox" class="cert-field-toggle" data-field="issueDate" checked /><span>Date</span></label>
                    <label class="role-check-pill"><input type="checkbox" class="cert-field-toggle" data-field="certId" checked /><span>Certificate ID</span></label>
                    <label class="role-check-pill"><input type="checkbox" class="cert-field-toggle" data-field="signature" checked /><span>Signature</span></label>
                    <label class="role-check-pill"><input type="checkbox" class="cert-field-toggle" data-field="qr" checked /><span>QR Code</span></label>
                    <div style="display:inline-flex;align-items:center;gap:8px;">
                      <label class="role-check-pill"><input type="checkbox" id="simpleTextToggle" /><span>Simple Text</span></label>
                      <span id="simpleTextNumWrap" style="display:none;"><input type="number" id="simpleTextNumInput" class="form-control" min="1" max="10" value="1" style="width:72px;padding:6px 8px;" /></span>
                    </div>
                  </div>
                </div>
                <div class="form-group" data-cert-section="body" style="grid-column:1 / -1;"><label>Body Text (Placeholders: {{student_name}}, {{course_title}}, {{issue_date}}, {{cert_id}})</label><input id="editFieldsBodyText" class="form-control" value="This is to certify that {{student_name}} has successfully completed {{course_title}}." /></div>
                <div id="simpleTextInputsWrap" style="grid-column:1 / -1;display:none;flex-direction:column;gap:12px;margin-bottom:16px;"></div>
                <div class="form-group"><button type="submit" class="btn btn-primary btn-full">Save Fields</button></div>
              </form>`
            : '<div class="empty-state">Create a template above first to edit its fields.</div>'
        }
      </div>

      <div class="card">
        <div class="card-header"><h3>Edit Template Canvas</h3></div>
        ${
          templates.length
            ? `<form id="editTplCanvasForm" class="form-grid">
                <div class="form-group" style="grid-column:1 / -1;"><div style="max-width:300px;"><label>Select Template</label><select id="editCanvasTplSelect" class="form-control">${tplOpts}</select></div></div>
                <div class="form-group" data-cert-section="title"><label>Title (X, Y, Size pt)</label><div style="display:flex;gap:6px;"><input id="posTitleX" type="number" class="form-control" value="${defPos.title.x}" title="X" /><input id="posTitleY" type="number" class="form-control" value="${defPos.title.y}" title="Y" /><input id="posTitleSize" type="number" class="form-control" min="8" max="72" value="${defPos.title.fontSize}" title="Font Size (pt)" /></div></div>
                <div class="form-group" data-cert-section="studentName"><label>Student Name (X, Y, Size pt)</label><div style="display:flex;gap:6px;"><input id="posNameX" type="number" class="form-control" value="${defPos.studentName.x}" title="X" /><input id="posNameY" type="number" class="form-control" value="${defPos.studentName.y}" title="Y" /><input id="posNameSize" type="number" class="form-control" min="8" max="72" value="${defPos.studentName.fontSize}" title="Font Size (pt)" /></div></div>
                <div class="form-group" data-cert-section="body"><label>Body Text (X, Y, Size pt)</label><div style="display:flex;gap:6px;"><input id="posBodyX" type="number" class="form-control" value="${defPos.body.x}" title="X" /><input id="posBodyY" type="number" class="form-control" value="${defPos.body.y}" title="Y" /><input id="posBodySize" type="number" class="form-control" min="8" max="48" value="${defPos.body.fontSize}" title="Font Size (pt)" /></div></div>
                <div class="form-group" data-cert-section="issueDate"><label>Date (X, Y, Size pt)</label><div style="display:flex;gap:6px;"><input id="posDateX" type="number" class="form-control" value="${defPos.issueDate.x}" title="X" /><input id="posDateY" type="number" class="form-control" value="${defPos.issueDate.y}" title="Y" /><input id="posDateSize" type="number" class="form-control" min="8" max="48" value="${defPos.issueDate.fontSize}" title="Font Size (pt)" /></div></div>
                <div class="form-group" data-cert-section="certId"><label>Certificate ID (X, Y, Size pt)</label><div style="display:flex;gap:6px;"><input id="posCertIdX" type="number" class="form-control" value="${defPos.certId?.x ?? 421}" title="X" /><input id="posCertIdY" type="number" class="form-control" value="${defPos.certId?.y ?? 482}" title="Y" /><input id="posCertIdSize" type="number" class="form-control" min="8" max="36" value="${defPos.certId?.fontSize ?? 11}" title="Font Size (pt)" /></div></div>
                <div class="form-group" data-cert-section="signature"><label>Signature (X, Y, Size px)</label><div style="display:flex;gap:6px;"><input id="posSigX" type="number" class="form-control" value="${defPos.signature.x}" title="X" /><input id="posSigY" type="number" class="form-control" value="${defPos.signature.y}" title="Y" /><input id="posSigSize" type="number" class="form-control" min="30" max="400" value="${defPos.signature.width}" title="Size (px)" /></div></div>
                <div class="form-group" data-cert-section="qr"><label>QR Code (X, Y, Size px)</label><div style="display:flex;gap:6px;"><input id="posQrX" type="number" class="form-control" value="${defPos.qr.x}" title="X" /><input id="posQrY" type="number" class="form-control" value="${defPos.qr.y}" title="Y" /><input id="posQrSize" type="number" class="form-control" min="40" max="200" value="${defPos.qr.size}" title="QR Size" /></div></div>
                <div class="form-group" style="grid-column:1 / -1;">
                  <label>Visual Placement Preview (842 &times; 595) &mdash; Select a field, then click on the canvas to place it</label>
                  <div id="certFieldTabs" class="sub-tabs" style="margin-bottom:8px;">
                    <button type="button" class="sub-tab-btn active" data-cert-field="title">Title</button>
                    <button type="button" class="sub-tab-btn" data-cert-field="studentName">Student Name</button>
                    <button type="button" class="sub-tab-btn" data-cert-field="body">Body Text</button>
                    <button type="button" class="sub-tab-btn" data-cert-field="issueDate">Date</button>
                    <button type="button" class="sub-tab-btn" data-cert-field="certId">Cert ID</button>
                    <button type="button" class="sub-tab-btn" data-cert-field="signature">Signature</button>
                    <button type="button" class="sub-tab-btn" data-cert-field="qr">QR Code</button>
                  </div>
                  <div id="certPreviewBox" class="cert-preview-box" style="background-image:url('/images/default-certificate-bg.jpg');background-size:100% 100%;background-position:center;">
                    <div id="certMarker_title" class="cert-marker">Title</div>
                    <div id="certMarker_studentName" class="cert-marker">Student Name</div>
                    <div id="certMarker_body" class="cert-marker">This is to certify that...</div>
                    <div id="certMarker_issueDate" class="cert-marker">2026-12-09</div>
                    <div id="certMarker_certId" class="cert-marker">CERT-2026-XXXXXX</div>
                    <div id="certMarker_signature" class="cert-marker">Signature</div>
                    <div id="certMarker_qr" class="cert-marker">QR Code</div>
                  </div>
                </div>
                <div class="form-group"><button type="submit" class="btn btn-primary btn-full">Save Canvas</button></div>
              </form>`
            : '<div class="empty-state">Create a template above first to edit its canvas.</div>'
        }
      </div>
    `
    : '';

  const issueCard = canApprove || canRequest
    ? `
      <div class="card">
        <div class="card-header">
          <h3>${canApprove ? 'Issue Certificate' : 'Request Certificate'}</h3>
          ${canApprove ? `<button type="button" id="openBulkCertBtn" class="card-text-link primary">Bulk Generate (100+)</button>` : ''}
        </div>
        <form id="issueCertForm" class="form-grid">
          <div class="form-group"><label>Template</label><select id="issueTplSelect" name="template_id" class="form-control" required>${tplOpts}</select></div>
          <div class="form-group" data-issue-field="studentName"><label>Student (optional if custom name)</label><select name="student_id" class="form-control"><option value="">Custom Name</option>${stuOpts}</select></div>
          <div class="form-group" data-issue-field="studentName"><label>Recipient Name (if custom)</label><input name="student_name" class="form-control" placeholder="e.g. Aashutosh Kumar" /></div>
          <div class="form-group" data-issue-field="title"><label>Title</label><input name="course_title" class="form-control" placeholder="e.g. Node.js Bootcamp" required /></div>
          <div class="form-group" data-issue-field="issueDate"><label>Issue Date</label><input name="issue_date" type="date" class="form-control" value="${today}" required /></div>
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
            <div class="row-action-wrap">
              <button type="button" class="card-text-link primary row-action-toggle">View</button>
              <div class="row-action-menu">
                ${c.status === 'approved' ? `<a class="row-action-item" style="display:block;" href="/api/certificates/${c.id}/pdf" target="_blank">Download PDF</a>` : ''}
                ${c.status === 'approved' ? `<button type="button" class="row-action-item print-cert-btn" data-url="/api/certificates/${c.id}/pdf">Print</button>` : ''}
                ${c.status === 'approved' ? `<a class="row-action-item" style="display:block;" href="/verify/${encodeURIComponent(c.cert_id)}" target="_blank">Verify QR</a>` : ''}
                ${c.status === 'requested' && (canApprove || c.requested_by === state.user.id) ? editButton('certificates', c) : ''}
                ${canApprove && c.status === 'requested' ? `<button type="button" class="row-action-item approve-cert-btn" data-id="${c.id}">Approve</button>` : ''}
                ${canApprove && c.status === 'approved' ? `<button type="button" class="row-action-item reissue-cert-btn" data-id="${c.id}">Re-issue (${c.reissue_count})</button>` : ''}
              </div>
            </div>
          </td>
        </tr>`;
    })
    .join('');

  const certSubTab = canTemplate && subMode === 'templates' ? 'templates' : 'issue';

  document.getElementById('viewContainer').innerHTML = `
    <div id="certTemplatesPane" style="display:${canTemplate && certSubTab === 'templates' ? 'block' : 'none'};">
      ${tplCard}
    </div>
    <div id="certIssuePane" style="display:${!canTemplate || certSubTab === 'issue' ? 'block' : 'none'};">
      ${issueCard}
      <div class="card">
        <div class="card-header"><h3>Issued &amp; Requested Certificates</h3></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Cert ID</th><th>Recipient</th><th>Title</th><th>Date</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>${rows || '<tr><td colspan="6" class="empty-state">No certificates yet.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  if (canTemplate) {
    let activeCertField = 'title';
    const fieldMap = {
      title: { x: 'posTitleX', y: 'posTitleY', size: 'posTitleSize', marker: 'certMarker_title', kind: 'text' },
      studentName: { x: 'posNameX', y: 'posNameY', size: 'posNameSize', marker: 'certMarker_studentName', kind: 'text' },
      body: { x: 'posBodyX', y: 'posBodyY', size: 'posBodySize', marker: 'certMarker_body', kind: 'text' },
      issueDate: { x: 'posDateX', y: 'posDateY', size: 'posDateSize', marker: 'certMarker_issueDate', kind: 'text' },
      certId: { x: 'posCertIdX', y: 'posCertIdY', size: 'posCertIdSize', marker: 'certMarker_certId', kind: 'text' },
      signature: { x: 'posSigX', y: 'posSigY', size: 'posSigSize', marker: 'certMarker_signature', kind: 'box' },
      qr: { x: 'posQrX', y: 'posQrY', size: 'posQrSize', marker: 'certMarker_qr', kind: 'square' },
    };

    const isFieldEnabled = (key) => {
      const cb = document.querySelector(`.cert-field-toggle[data-field="${key}"]`);
      return cb ? cb.checked : true;
    };

    const syncEnabledFields = () => {
      Object.keys(fieldMap).forEach((key) => {
        const on = isFieldEnabled(key);
        document.querySelectorAll(`[data-cert-section="${key}"]`).forEach((el) => {
          el.style.display = on ? '' : 'none';
        });
        const tabBtn = document.querySelector(`[data-cert-field="${key}"]`);
        if (tabBtn) tabBtn.style.display = on ? '' : 'none';
        const marker = document.getElementById(fieldMap[key].marker);
        if (marker) marker.style.display = on ? '' : 'none';
      });
      if (!isFieldEnabled(activeCertField)) {
        const firstOn = Object.keys(fieldMap).find((k) => isFieldEnabled(k));
        if (firstOn) activeCertField = firstOn;
      }
      document.querySelectorAll('[data-cert-field]').forEach((b) => b.classList.toggle('active', b.dataset.certField === activeCertField));
    };

    document.querySelectorAll('.cert-field-toggle').forEach((cb) => {
      cb.addEventListener('change', () => {
        syncEnabledFields();
        syncCertMarkers();
      });
    });
    syncEnabledFields();

    const syncCertMarkers = () => {
      const box = document.getElementById('certPreviewBox');
      if (box) box._syncMarkers = syncCertMarkers;
      const scale = (box?.clientWidth || 720) / 842;

      Object.entries(fieldMap).forEach(([key, cfg]) => {
        const marker = document.getElementById(cfg.marker);
        if (!marker) return;
        const xv = Number(document.getElementById(cfg.x)?.value || 0);
        const yv = Number(document.getElementById(cfg.y)?.value || 0);
        marker.style.left = `${Math.min(98, Math.max(0, (xv / 842) * 100))}%`;
        marker.style.top = `${Math.min(96, Math.max(0, (yv / 595) * 100))}%`;

        if (cfg.kind === 'text') {
          const fs = Number(document.getElementById(cfg.size)?.value || 14);
          marker.style.fontSize = `${Math.max(8, Math.round(fs * scale * 10) / 10)}px`;
          marker.style.padding = `${Math.max(2, Math.round(3 * scale))}px ${Math.max(6, Math.round(8 * scale))}px`;
          marker.style.transform = 'translate(-50%, -50%)';
        } else if (cfg.kind === 'box') {
          const w = Number(document.getElementById(cfg.size)?.value || 145);
          const h = Math.round(w * ((defPos.signature.height || 55) / (defPos.signature.width || 145)));
          marker.style.width = `${Math.min(60, Math.max(4, (w / 842) * 100))}%`;
          marker.style.height = `${Math.min(50, Math.max(4, (h / 595) * 100))}%`;
          marker.style.display = isFieldEnabled(key) ? 'inline-flex' : 'none';
          marker.style.alignItems = 'center';
          marker.style.justifyContent = 'center';
          marker.style.transform = 'translate(0, 0)';
          marker.style.padding = '0';
          marker.style.boxSizing = 'border-box';
        } else if (cfg.kind === 'square') {
          const sz = Number(document.getElementById(cfg.size)?.value || 88);
          marker.style.width = `${Math.min(40, Math.max(4, (sz / 842) * 100))}%`;
          marker.style.height = `${Math.min(50, Math.max(4, (sz / 595) * 100))}%`;
          marker.style.display = isFieldEnabled(key) ? 'inline-flex' : 'none';
          marker.style.alignItems = 'center';
          marker.style.justifyContent = 'center';
          marker.style.transform = 'translate(0, 0)';
          marker.style.padding = '0';
          marker.style.boxSizing = 'border-box';
          marker.style.fontSize = `${Math.max(9, Math.round(11 * scale))}px`;
        }
        marker.classList.toggle('active', key === activeCertField);
      });

      customTexts.forEach((ct, idx) => {
        const marker = document.getElementById(`certMarker_custom_${idx}`);
        if (!marker) return;
        marker.textContent = ct.text || `Text ${idx + 1}`;
        marker.style.left = `${Math.min(98, Math.max(0, (ct.x / 842) * 100))}%`;
        marker.style.top = `${Math.min(96, Math.max(0, (ct.y / 595) * 100))}%`;
        marker.style.fontSize = `${Math.max(8, Math.round(ct.fontSize * scale * 10) / 10)}px`;
        marker.style.padding = `${Math.max(2, Math.round(3 * scale))}px ${Math.max(6, Math.round(8 * scale))}px`;
        marker.style.transform = 'translate(-50%, -50%)';
        marker.classList.toggle('active', activeCertField === `custom_${idx}`);
      });
    };

    const customTexts = [];
    const renderCustomTexts = () => {
      const countEl = document.getElementById('simpleTextCount');
      const pillEl = document.getElementById('simpleTextPill');
      const wrap = document.getElementById('simpleTextInputsWrap');
      const tabsWrap = document.getElementById('certFieldTabs');
      const box = document.getElementById('certPreviewBox');
      if (countEl) countEl.textContent = String(customTexts.length);
      if (pillEl) pillEl.classList.toggle('active', customTexts.length > 0);

      if (wrap) {
        wrap.style.display = customTexts.length > 0 ? 'flex' : 'none';
        wrap.innerHTML = customTexts
          .map(
            (ct, idx) => `
          <div style="display:flex;gap:16px;align-items:flex-end;flex-wrap:wrap;">
            <div class="form-group" style="flex:1;min-width:220px;margin-bottom:0;"><label>Text ${idx + 1}</label><input type="text" class="form-control ct-text" data-idx="${idx}" value="${escapeHtml(ct.text)}" placeholder="Enter custom text" /></div>
            <div class="form-group" style="width:calc((100% - 48px) / 4);min-width:220px;flex-shrink:0;margin-bottom:0;"><label>Text ${idx + 1} (X, Y, Size pt)</label>
              <div style="display:flex;gap:6px;">
                <input type="number" class="form-control ct-x" data-idx="${idx}" value="${ct.x}" title="X" />
                <input type="number" class="form-control ct-y" data-idx="${idx}" value="${ct.y}" title="Y" />
                <input type="number" class="form-control ct-size" data-idx="${idx}" min="8" max="72" value="${ct.fontSize}" title="Font Size (pt)" />
              </div>
            </div>
          </div>`
          )
          .join('');
        enhanceNumberInputs(wrap);
      }

      document.querySelectorAll('.ct-tab-btn').forEach((el) => el.remove());
      document.querySelectorAll('.ct-marker').forEach((el) => el.remove());

      customTexts.forEach((ct, idx) => {
        if (tabsWrap) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `sub-tab-btn ct-tab-btn ${activeCertField === `custom_${idx}` ? 'active' : ''}`;
          btn.dataset.certField = `custom_${idx}`;
          btn.textContent = `Text ${idx + 1}`;
          btn.addEventListener('click', () => {
            activeCertField = `custom_${idx}`;
            document.querySelectorAll('[data-cert-field]').forEach((b) => b.classList.toggle('active', b === btn));
            syncCertMarkers();
          });
          tabsWrap.appendChild(btn);
        }
        if (box) {
          const mk = document.createElement('div');
          mk.id = `certMarker_custom_${idx}`;
          mk.className = 'cert-marker ct-marker';
          mk.textContent = ct.text || `Text ${idx + 1}`;
          box.appendChild(mk);
        }
      });

      wrap?.querySelectorAll('.ct-text').forEach((inp) => {
        inp.addEventListener('input', (e) => {
          customTexts[Number(e.target.dataset.idx)].text = e.target.value;
          syncCertMarkers();
        });
      });
      wrap?.querySelectorAll('.ct-x').forEach((inp) => {
        inp.addEventListener('input', (e) => {
          customTexts[Number(e.target.dataset.idx)].x = Number(e.target.value || 0);
          syncCertMarkers();
        });
      });
      wrap?.querySelectorAll('.ct-y').forEach((inp) => {
        inp.addEventListener('input', (e) => {
          customTexts[Number(e.target.dataset.idx)].y = Number(e.target.value || 0);
          syncCertMarkers();
        });
      });
      wrap?.querySelectorAll('.ct-size').forEach((inp) => {
        inp.addEventListener('input', (e) => {
          customTexts[Number(e.target.dataset.idx)].fontSize = Number(e.target.value || 14);
          syncCertMarkers();
        });
      });

      syncCertMarkers();
    };

    const setCustomTextCount = (targetCount) => {
      const n = Math.max(0, Math.min(10, Number(targetCount) || 0));
      const defaultYs = [75, 175, 360, 410, 455];
      while (customTexts.length < n) {
        const idx = customTexts.length;
        customTexts.push({
          text: `Text ${idx + 1}`,
          x: 421,
          y: defaultYs[idx % defaultYs.length],
          fontSize: 15,
          color: '#0f172a',
        });
      }
      while (customTexts.length > n) customTexts.pop();
      if (n > 0) activeCertField = `custom_${n - 1}`;
      else if (activeCertField.startsWith('custom_')) activeCertField = 'title';
      renderCustomTexts();
      document.querySelectorAll('[data-cert-field]').forEach((b) => b.classList.toggle('active', b.dataset.certField === activeCertField));
    };

    const stToggle = document.getElementById('simpleTextToggle');
    const stNumWrap = document.getElementById('simpleTextNumWrap');
    const stNumInput = document.getElementById('simpleTextNumInput');
    stToggle?.addEventListener('change', () => {
      if (stToggle.checked) {
        if (stNumWrap) stNumWrap.style.display = 'inline-block';
        const val = Math.max(1, Math.min(10, Number(stNumInput?.value) || 1));
        if (stNumInput) stNumInput.value = String(val);
        setCustomTextCount(val);
      } else {
        if (stNumWrap) stNumWrap.style.display = 'none';
        setCustomTextCount(0);
      }
    });
    stNumInput?.addEventListener('input', () => {
      if (!stToggle?.checked) return;
      const val = Math.max(1, Math.min(10, Number(stNumInput.value) || 1));
      setCustomTextCount(val);
    });

    syncCertMarkers();

    document.querySelectorAll('[data-cert-field]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeCertField = btn.dataset.certField;
        document.querySelectorAll('[data-cert-field]').forEach((b) => b.classList.toggle('active', b === btn));
        syncCertMarkers();
      });
    });

    Object.values(fieldMap).forEach((cfg) => {
      ['x', 'y', 'size', 'w', 'h'].forEach((prop) => {
        if (cfg[prop]) document.getElementById(cfg[prop])?.addEventListener('input', syncCertMarkers);
      });
    });

    document.getElementById('certPreviewBox')?.addEventListener('click', (e) => {
      const box = e.currentTarget;
      const rect = box.getBoundingClientRect();
      const x = Math.round(((e.clientX - rect.left) / rect.width) * 842);
      const y = Math.round(((e.clientY - rect.top) / rect.height) * 595);
      const cx = Math.max(0, Math.min(842, x));
      const cy = Math.max(0, Math.min(595, y));
      if (activeCertField.startsWith('custom_')) {
        const idx = Number(activeCertField.split('_')[1]);
        if (customTexts[idx]) {
          customTexts[idx].x = cx;
          customTexts[idx].y = cy;
          const xInp = document.querySelector(`.ct-x[data-idx="${idx}"]`);
          const yInp = document.querySelector(`.ct-y[data-idx="${idx}"]`);
          if (xInp) xInp.value = cx;
          if (yInp) yInp.value = cy;
          syncCertMarkers();
        }
        return;
      }
      const cfg = fieldMap[activeCertField];
      if (cfg) {
        document.getElementById(cfg.x).value = cx;
        document.getElementById(cfg.y).value = cy;
        syncCertMarkers();
      }
    });

    document.getElementById('createTplForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const fd = new FormData(e.target);
        fd.set('positions', JSON.stringify(defPos));
        await apiRequest('/api/certificates/templates', { method: 'POST', body: fd });
        showFeedback('Certificate template created');
        loadActiveTab();
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });

    const loadTemplateIntoEditors = (tplId, source = 'both') => {
      const tpl = templates.find((t) => String(t.id) === String(tplId));
      if (!tpl) return;
      const fieldsSel = document.getElementById('editFieldsTplSelect');
      const canvasSel = document.getElementById('editCanvasTplSelect');
      if (source !== 'fields' && fieldsSel && fieldsSel.value !== String(tpl.id)) {
        fieldsSel.value = String(tpl.id);
        fieldsSel.dispatchEvent(new Event('change', { bubbles: true }));
      }
      if (source !== 'canvas' && canvasSel && canvasSel.value !== String(tpl.id)) {
        canvasSel.value = String(tpl.id);
        canvasSel.dispatchEvent(new Event('change', { bubbles: true }));
      }

      let pos = defPos;
      try {
        const parsed = typeof tpl.positions_json === 'string' ? JSON.parse(tpl.positions_json) : tpl.positions_json;
        if (parsed) pos = { ...defPos, ...parsed };
      } catch {}

      document.querySelectorAll('.cert-field-toggle').forEach((cb) => {
        const k = cb.dataset.field;
        cb.checked = pos[k]?.enabled !== false;
      });
      document.getElementById('editTemplateName').value = tpl.name;
      document.getElementById('editTemplateAttendance').value = tpl.min_attendance_pct;
      document.getElementById('editTemplateMarks').value = tpl.min_marks_pct;
      const bodyInp = document.getElementById('editFieldsBodyText');
      if (bodyInp) bodyInp.value = tpl.body_text || '';

      customTexts.length = 0;
      (Array.isArray(pos.customTexts) ? pos.customTexts : []).forEach((ct) => customTexts.push({ ...ct }));
      if (stToggle && stNumWrap && stNumInput) {
        stToggle.checked = customTexts.length > 0;
        stNumWrap.style.display = customTexts.length > 0 ? 'inline-block' : 'none';
        stNumInput.value = String(Math.max(1, customTexts.length));
      }

      const setVal = (id, v) => { const el = document.getElementById(id); if (el && v !== undefined) el.value = v; };
      setVal('posTitleX', pos.title?.x ?? defPos.title.x);
      setVal('posTitleY', pos.title?.y ?? defPos.title.y);
      setVal('posTitleSize', pos.title?.fontSize ?? defPos.title.fontSize);
      setVal('posNameX', pos.studentName?.x ?? defPos.studentName.x);
      setVal('posNameY', pos.studentName?.y ?? defPos.studentName.y);
      setVal('posNameSize', pos.studentName?.fontSize ?? defPos.studentName.fontSize);
      setVal('posBodyX', pos.body?.x ?? defPos.body.x);
      setVal('posBodyY', pos.body?.y ?? defPos.body.y);
      setVal('posBodySize', pos.body?.fontSize ?? defPos.body.fontSize);
      setVal('posDateX', pos.issueDate?.x ?? defPos.issueDate.x);
      setVal('posDateY', pos.issueDate?.y ?? defPos.issueDate.y);
      setVal('posDateSize', pos.issueDate?.fontSize ?? defPos.issueDate.fontSize);
      setVal('posCertIdX', pos.certId?.x ?? defPos.certId?.x ?? 421);
      setVal('posCertIdY', pos.certId?.y ?? defPos.certId?.y ?? 482);
      setVal('posCertIdSize', pos.certId?.fontSize ?? defPos.certId?.fontSize ?? 11);
      setVal('posSigX', pos.signature?.x ?? defPos.signature.x);
      setVal('posSigY', pos.signature?.y ?? defPos.signature.y);
      setVal('posSigSize', pos.signature?.width ?? defPos.signature.width);
      setVal('posQrX', pos.qr?.x ?? defPos.qr.x);
      setVal('posQrY', pos.qr?.y ?? defPos.qr.y);
      setVal('posQrSize', pos.qr?.size ?? defPos.qr.size);

      const box = document.getElementById('certPreviewBox');
      if (box) {
        const bgUrl = tpl.background_image_path || '/images/default-certificate-bg.jpg';
        box.style.backgroundImage = `url("${bgUrl}")`;
        box.style.backgroundSize = '100% 100%';
        box.style.backgroundPosition = 'center';
      }
      const sigMarker = document.getElementById('certMarker_signature');
      if (sigMarker) {
        if (tpl.signature_path) {
          sigMarker.innerHTML = `<img src="${escapeHtml(tpl.signature_path)}" alt="Signature" style="width:100%;height:100%;display:block;object-fit:contain;" />`;
        } else {
          sigMarker.textContent = 'Signature';
        }
      }

      renderCustomTexts();
      syncEnabledFields();
      syncCertMarkers();
    };

    const collectPositionsFromUI = () => {
      const sigSize = Number(document.getElementById('posSigSize')?.value || defPos.signature.width || 145);
      return {
        ...defPos,
        title: {
          ...defPos.title,
          enabled: isFieldEnabled('title'),
          x: Number(document.getElementById('posTitleX')?.value ?? defPos.title.x),
          y: Number(document.getElementById('posTitleY')?.value ?? defPos.title.y),
          fontSize: Number(document.getElementById('posTitleSize')?.value || defPos.title.fontSize),
        },
        studentName: {
          ...defPos.studentName,
          enabled: isFieldEnabled('studentName'),
          x: Number(document.getElementById('posNameX')?.value ?? defPos.studentName.x),
          y: Number(document.getElementById('posNameY')?.value ?? defPos.studentName.y),
          fontSize: Number(document.getElementById('posNameSize')?.value || defPos.studentName.fontSize),
        },
        body: {
          ...defPos.body,
          enabled: isFieldEnabled('body'),
          x: Number(document.getElementById('posBodyX')?.value ?? defPos.body.x),
          y: Number(document.getElementById('posBodyY')?.value ?? defPos.body.y),
          fontSize: Number(document.getElementById('posBodySize')?.value || defPos.body.fontSize),
        },
        issueDate: {
          ...defPos.issueDate,
          enabled: isFieldEnabled('issueDate'),
          x: Number(document.getElementById('posDateX')?.value ?? defPos.issueDate.x),
          y: Number(document.getElementById('posDateY')?.value ?? defPos.issueDate.y),
          fontSize: Number(document.getElementById('posDateSize')?.value || defPos.issueDate.fontSize),
        },
        certId: {
          ...(defPos.certId || {}),
          enabled: isFieldEnabled('certId'),
          x: Number(document.getElementById('posCertIdX')?.value ?? 421),
          y: Number(document.getElementById('posCertIdY')?.value ?? 482),
          fontSize: Number(document.getElementById('posCertIdSize')?.value || 11),
        },
        signature: {
          ...defPos.signature,
          enabled: isFieldEnabled('signature'),
          x: Number(document.getElementById('posSigX')?.value ?? defPos.signature.x),
          y: Number(document.getElementById('posSigY')?.value ?? defPos.signature.y),
          width: sigSize,
          height: Math.round(sigSize * ((defPos.signature.height || 55) / (defPos.signature.width || 145))),
        },
        qr: {
          ...defPos.qr,
          enabled: isFieldEnabled('qr'),
          x: Number(document.getElementById('posQrX')?.value ?? defPos.qr.x),
          y: Number(document.getElementById('posQrY')?.value ?? defPos.qr.y),
          size: Number(document.getElementById('posQrSize')?.value || defPos.qr.size),
        },
        customTexts: customTexts.map((ct) => ({ ...ct })),
      };
    };

    if (templates.length > 0) {
      loadTemplateIntoEditors(templates[0].id);
    }

    document.getElementById('editFieldsTplSelect')?.addEventListener('change', (e) => {
      loadTemplateIntoEditors(e.target.value, 'fields');
    });
    document.getElementById('editCanvasTplSelect')?.addEventListener('change', (e) => {
      loadTemplateIntoEditors(e.target.value, 'canvas');
    });

    document.getElementById('editTplFieldsForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const tplId = document.getElementById('editFieldsTplSelect')?.value;
      if (!tplId) return;
      try {
        const positions = collectPositionsFromUI();
        const bodyText = document.getElementById('editFieldsBodyText')?.value || '';
        const res = await apiRequest(`/api/certificates/templates/${tplId}`, {
          method: 'PUT',
          body: JSON.stringify({
            body_text: bodyText, positions,
            name: document.getElementById('editTemplateName').value,
            min_attendance_pct: document.getElementById('editTemplateAttendance').value,
            min_marks_pct: document.getElementById('editTemplateMarks').value,
          }),
        });
        const idx = templates.findIndex((t) => String(t.id) === String(tplId));
        if (idx !== -1 && res.item) templates[idx] = res.item;
        for (const select of document.querySelectorAll('#editFieldsTplSelect, #editCanvasTplSelect')) {
          const option = Array.from(select.options).find((o) => o.value === tplId);
          if (option) option.textContent = res.item.name;
        }
        showFeedback('Template fields updated');
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });

    document.getElementById('editTplCanvasForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const tplId = document.getElementById('editCanvasTplSelect')?.value;
      if (!tplId) return;
      try {
        const positions = collectPositionsFromUI();
        const res = await apiRequest(`/api/certificates/templates/${tplId}`, {
          method: 'PUT',
          body: JSON.stringify({ positions }),
        });
        const idx = templates.findIndex((t) => String(t.id) === String(tplId));
        if (idx !== -1 && res.item) templates[idx] = res.item;
        showFeedback('Template canvas saved');
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });
  }

  const syncIssueFormFields = () => {
    const tplId = Number(document.getElementById('issueTplSelect')?.value || 0);
    const tpl = templates.find((t) => t.id === tplId);
    let pos = defPos;
    if (tpl && tpl.positions_json) {
      try { pos = { ...defPos, ...JSON.parse(tpl.positions_json) }; } catch {}
    }
    const showTitle = pos.title?.enabled !== false;
    const showName = pos.studentName?.enabled !== false;
    const showDate = pos.issueDate?.enabled !== false;

    document.querySelectorAll('[data-issue-field="title"]').forEach((el) => {
      el.style.display = showTitle ? '' : 'none';
      const inp = el.querySelector('input');
      if (inp) {
        if (showTitle) inp.setAttribute('required', '');
        else inp.removeAttribute('required');
      }
    });
    document.querySelectorAll('[data-issue-field="studentName"]').forEach((el) => {
      el.style.display = showName ? '' : 'none';
    });
    document.querySelectorAll('[data-issue-field="issueDate"]').forEach((el) => {
      el.style.display = showDate ? '' : 'none';
      const inp = el.querySelector('input');
      if (inp) {
        if (showDate) inp.setAttribute('required', '');
        else inp.removeAttribute('required');
      }
    });
  };

  document.getElementById('issueTplSelect')?.addEventListener('change', syncIssueFormFields);
  syncIssueFormFields();

  document.getElementById('issueCertForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const fd = new FormData(e.target);
      const tpl = templates.find((t) => t.id === Number(fd.get('template_id')));
      let pos = defPos;
      if (tpl && tpl.positions_json) {
        try { pos = { ...defPos, ...JSON.parse(tpl.positions_json) }; } catch {}
      }
      const payload = {
        template_id: fd.get('template_id'),
        student_id: fd.get('student_id') ? Number(fd.get('student_id')) : null,
        student_name: fd.get('student_name') || (pos.studentName?.enabled === false ? 'Recipient' : undefined),
        course_title: fd.get('course_title') || (pos.title?.enabled === false ? (tpl?.name || 'Certificate') : ''),
        issue_date: fd.get('issue_date') || today,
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
        <div class="form-group"><label>Certification Title / Course</label><input name="course_title" class="form-control" placeholder="e.g. Full Stack Web Development" required /></div>
        <div class="form-group"><label>Issue Date</label><input name="issue_date" type="date" class="form-control" value="${today}" required /></div>
        <div class="form-group"><label>Recipient Names (one per line)</label><textarea name="names" class="form-control" rows="6" placeholder="Aashutosh Kumar\nPriya Patel\nRohan Verma" required></textarea></div>
        <div class="modal-actions">
          <button type="button" id="cancelBulkCert" class="btn btn-accent">Cancel</button>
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
  const viewId = activeViewId;
  const gLabel = L('group', 'Group');
  const sLabel = L('subject', 'Subject');
  const canManage = hasPerm('documents:manage');

  setHeader('Study Documents', 'Notes, syllabus, and question papers with group access control');

  const [docsRes, groupsRes, subjectsRes] = await Promise.all([
    apiRequest('/api/documents'),
    canManage ? apiList('/api/groups?limit=100') : Promise.resolve({ items: [] }),
    canManage ? apiList('/api/subjects?limit=100') : Promise.resolve({ items: [] }),
  ]);
  if (viewId !== activeViewId) return;

  const gOpts = (groupsRes.items || []).map((g) => `<option value="${g.id}">${escapeHtml(g.name)} ${g.section ? `(${escapeHtml(g.section)})` : ''}</option>`).join('');
  const sOpts = (subjectsRes.items || []).map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('');

  const uploadCard = canManage
    ? `
      <div class="card">
        <div class="card-header"><h3>Upload Study Material</h3></div>
        <form id="uploadStudyDocForm" class="form-grid">
          <div class="form-group"><label>Title</label><input name="title" class="form-control" placeholder="e.g. Mid-Term Examination" required /></div>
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
          <div class="row-action-wrap">
            <button type="button" class="card-text-link primary row-action-toggle">View</button>
            <div class="row-action-menu">
              <a class="row-action-item" style="display:block;" href="${escapeHtml(d.file_path)}" target="_blank">Download</a>
              ${manual.share('Study material: ' + d.title, d.group_id)}
              ${canManage && (hasPerm('users:manage') || d.uploaded_by === state.user.id) ? editButton('documents', d) : ''}
              ${canManage && (hasPerm('users:manage') || d.uploaded_by === state.user.id) ? `<button type="button" class="row-action-item danger del-sdoc-btn" data-id="${d.id}">Delete</button>` : ''}
            </div>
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
  const viewId = activeViewId;
  setHeader('Reports, Exports & Activity Log', 'Export CSV/PDF reports, download data exports, and audit changes');

  const logsRes = hasPerm('activity:read')
    ? await apiRequest('/api/reports/activity-logs?limit=50')
    : { items: [] };
  if (viewId !== activeViewId) return;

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
    return `${dd} ${mon} ${yyyy} | ${hh}.${mm} ${ap}`;
  };

  const fmtLogDetails = (raw) => {
    if (!raw) return 'N/A';
    try {
      const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (obj && typeof obj === 'object') {
        const parts = Object.entries(obj).map(([k, v]) => `${k} (${Array.isArray(v) ? v.join(' | ') : v})`);
        return parts.join('\n') || 'N/A';
      }
      return String(raw);
    } catch {
      return String(raw);
    }
  };

  const logs = logsRes.items || [];
  const logRows = logs
    .map(
      (l, idx) => `
      <tr>
        <td>${escapeHtml(fmtLogTime(l.createdAt || l.created_at))}</td>
        <td><strong>${escapeHtml(l.actor?.name || 'System')}</strong></td>
        <td><span class="badge badge-info">${escapeHtml(l.action)}</span></td>
        <td>${escapeHtml(l.entity_type)} ${l.entity_id ? `#${escapeHtml(l.entity_id)}` : ''}</td>
        <td><button type="button" class="card-text-link primary log-info-btn" data-idx="${idx}">Info</button></td>
      </tr>`
    )
    .join('');

  document.getElementById('viewContainer').innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h3>Data Exports</h3>
          <p style="font-size:13px;color:var(--muted);margin-top:2px;">Download spreadsheet CSVs, printable summary PDFs, or a full JSON backup of your institute data.</p>
        </div>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:18px;align-items:center;">
        ${hasPerm('backup:export') ? `<a class="btn btn-primary" href="/api/reports/backup">Download JSON Export</a>` : ''}
        <a class="card-text-link primary" href="/api/reports/export/csv?type=students">Export Students CSV</a>
        <a class="card-text-link primary" href="/api/reports/export/csv?type=attendance">Export Attendance CSV</a>
        <a class="card-text-link primary" href="/api/reports/export/csv?type=fees">Export Fees CSV</a>
        <a class="card-text-link primary" href="/api/reports/export/pdf" target="_blank">Summary PDF</a>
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

  document.querySelectorAll('.log-info-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const l = logs[Number(btn.dataset.idx)];
      if (!l) return;
      openInfoModal('Activity Details', [
        { label: 'Timestamp', value: fmtLogTime(l.createdAt || l.created_at) },
        { label: 'User', value: l.actor?.name || 'System' },
        { label: 'Action', value: l.action },
        { label: 'Target', value: `${l.entity_type}${l.entity_id ? ` #${l.entity_id}` : ''}` },
        { label: 'Details', value: fmtLogDetails(l.details_json) },
      ]);
    });
  });
}

async function renderCalendarTab() {
  const viewId = activeViewId;
  const canManageEvents = hasPerm('calendar:manage');
  const canToggleHoliday = hasPerm('settings:write');
  const gLabel = L('group', 'Group');
  setHeader('Academic Calendar', 'View holidays, exams, assignments, quizzes, fee dues, and institute events');

  const [calData, groupsRes] = await Promise.all([
    apiRequest('/api/calendar'),
    canManageEvents ? apiList('/api/groups?limit=100') : Promise.resolve({ items: [] }),
  ]);
  if (viewId !== activeViewId) return;

  const gOpts = (groupsRes.items || [])
    .map((g) => `<option value="${g.id}">${escapeHtml(g.name)} ${g.section ? `(${escapeHtml(g.section)})` : ''}</option>`)
    .join('');

  const allItems = [];
  (calData.holidays || []).forEach((d) => {
    allItems.push({ date: d, kind: 'holiday', title: 'Holiday', meta: 'Institute Holiday' });
  });
  (calData.events || []).forEach((ev) => {
    allItems.push({
      id: ev.id,
      date: ev.event_date,
      kind: 'event',
      title: ev.title,
      meta: `${ev.event_type.toUpperCase()}${ev.group ? ` | ${ev.group.name}` : ' | Institute Wide'}${ev.description ? ` | ${ev.description}` : ''}`,
      record: ev,
      canDelete: canManageEvents && (hasPerm('users:manage') || ev.created_by === state.user.id),
    });
  });
  (calData.exams || []).forEach((ex) => {
    allItems.push({
      date: ex.exam_date,
      kind: 'exam',
      title: ex.title,
      meta: `Exam | ${ex.subject?.name || ''} | ${ex.group?.name || ''}`,
    });
  });
  (calData.assignments || []).forEach((a) => {
    allItems.push({
      date: a.deadline,
      kind: 'assignment',
      title: a.title,
      meta: `Assignment Due | ${a.subject?.name || ''} | ${a.group?.name || ''}`,
    });
  });
  (calData.quizzes || []).forEach((q) => {
    const dt = String(q.closes_at || '').slice(0, 10);
    if (dt) {
      allItems.push({
        date: dt,
        kind: 'quiz',
        title: q.title,
        meta: `Quiz Closes | ${q.subject?.name || ''} | ${q.group?.name || ''}`,
      });
    }
  });
  (calData.fees || []).forEach((f) => {
    allItems.push({
      date: String(f.due_date || '').slice(0, 10),
      kind: 'fee',
      title: `${f.title} (INR ${Math.max(0, (f.net_amount || 0) - (f.paid_amount || 0))})`,
      meta: `Fee Due${f.student?.user?.name ? ` | ${f.student.user.name}` : ''}`,
    });
  });
  (calData.leaves || []).forEach((lv) => {
    const start = new Date(`${lv.from_date}T12:00:00Z`);
    const end = new Date(`${lv.to_date}T12:00:00Z`);
    for (let d = new Date(start), c = 0; d <= end && c < 30; d.setUTCDate(d.getUTCDate() + 1), c++) {
      allItems.push({
        date: d.toISOString().slice(0, 10),
        kind: 'event',
        title: `Leave | ${lv.student?.user?.name || 'Student'}`,
        meta: `Approved Leave | ${lv.reason}`,
      });
    }
  });
  (calData.ptmSlots || []).forEach((ptm) => {
    allItems.push({
      date: ptm.slot_date,
      kind: 'event',
      title: `${ptm.slot_type === 'ptm' ? 'PTM' : 'Doubt'} | ${ptm.title} (${ptm.start_time})`,
      meta: `${ptm.teacher?.name || 'Teacher'} | ${ptm.status === 'booked' ? (ptm.bookedStudent?.user?.name || 'Booked') : 'Open Slot'}`,
    });
  });

  const now = new Date();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  let viewYear = now.getFullYear();
  let viewMonth = now.getMonth();
  let selectedIso = todayIso;
  let activeFilter = 'all';

  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const workingSet = new Set(calData.workingDays || []);
  const toIso = (y, m, d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

  document.getElementById('viewContainer').innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:16px;">
      <div id="calFilterRow" class="cal-filter-row" style="margin-bottom:0;">
        <button type="button" class="cal-filter-chip active" data-cal-filter="all">All</button>
        <button type="button" class="cal-filter-chip" data-cal-filter="holiday">Holidays</button>
        <button type="button" class="cal-filter-chip" data-cal-filter="event">Events</button>
        <button type="button" class="cal-filter-chip" data-cal-filter="exam">Exams</button>
        <button type="button" class="cal-filter-chip" data-cal-filter="assignment">Assignments</button>
        <button type="button" class="cal-filter-chip" data-cal-filter="quiz">Quizzes</button>
        <button type="button" class="cal-filter-chip" data-cal-filter="fee">Fee Dues</button>
      </div>
      ${canManageEvents ? `<button type="button" id="openAddCalEventBtn" class="btn btn-primary btn-sm">+ Add Event</button>` : ''}
    </div>
    <div class="cal-page-grid">
      <div class="card" style="margin-bottom:0;">
        <div class="card-header">
          <h3 id="calMonthTitle"></h3>
          <div style="display:inline-flex;align-items:center;gap:6px;">
            <button type="button" id="calPrevMonth" class="cal-top-arrow" aria-label="Previous month"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg></button>
            <button type="button" id="calTodayBtn" class="card-text-link primary" style="padding:0 6px;">Today</button>
            <button type="button" id="calNextMonth" class="cal-top-arrow" aria-label="Next month"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg></button>
          </div>
        </div>
        <div class="cal-board-scroll">
          <div class="cal-board-weekdays"><span>Sun</span><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span></div>
          <div id="calBoardGrid" class="cal-board-grid"></div>
        </div>
      </div>

      <div>
        <div class="card">
          <div class="card-header">
            <h3 id="calDayTitle">Selected Day</h3>
            ${canToggleHoliday ? `<button type="button" id="calToggleHolidayBtn" class="card-text-link primary">Mark Holiday</button>` : ''}
          </div>
          <div id="calDayAgenda"></div>
        </div>
        <div class="card" style="margin-bottom:0;">
          <div class="card-header"><h3>Upcoming 14 Days</h3></div>
          <div id="calUpcomingList"></div>
        </div>
      </div>
    </div>
  `;

  const getFilteredItems = () => (activeFilter === 'all' ? allItems : allItems.filter((it) => it.kind === activeFilter));
  const shortPill = (it) => {
    if (it.kind === 'holiday') return 'Holiday';
    if (it.kind === 'exam') return 'Exam';
    if (it.kind === 'assignment') return 'Task';
    if (it.kind === 'quiz') return 'Quiz';
    if (it.kind === 'fee') return 'Fee Due';
    if (String(it.title || '').startsWith('Leave |')) return 'Leave';
    if (String(it.title || '').startsWith('PTM |')) return 'PTM';
    if (String(it.title || '').startsWith('Doubt |')) return 'Doubt';
    return 'Event';
  };

  const renderBoard = () => {
    const titleEl = document.getElementById('calMonthTitle');
    const gridEl = document.getElementById('calBoardGrid');
    if (titleEl) titleEl.textContent = `${months[viewMonth]} ${viewYear}`;
    if (!gridEl) return;

    const items = getFilteredItems();
    const firstDay = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const prevDays = new Date(viewYear, viewMonth, 0).getDate();

    const cells = [];
    for (let i = firstDay - 1; i >= 0; i--) {
      const d = prevDays - i;
      const pm = viewMonth === 0 ? 11 : viewMonth - 1;
      const py = viewMonth === 0 ? viewYear - 1 : viewYear;
      cells.push({ iso: toIso(py, pm, d), day: d, outside: true });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ iso: toIso(viewYear, viewMonth, d), day: d, outside: false });
    }
    const trail = (7 - (cells.length % 7)) % 7;
    for (let d = 1; d <= trail; d++) {
      const nm = viewMonth === 11 ? 0 : viewMonth + 1;
      const ny = viewMonth === 11 ? viewYear + 1 : viewYear;
      cells.push({ iso: toIso(ny, nm, d), day: d, outside: true });
    }

    gridEl.innerHTML = cells
      .map((c) => {
        const dayObj = new Date(`${c.iso}T12:00:00`);
        const dayName = weekdays[dayObj.getDay()];
        const isWorking = workingSet.size === 0 || workingSet.has(dayName);
        const dayItems = items.filter((it) => it.date === c.iso);
        const isHoliday = (calData.holidays || []).includes(c.iso);
        const cls = ['cal-cell'];
        if (c.outside) cls.push('outside');
        if (!isWorking) cls.push('off-day');
        if (isHoliday) cls.push('holiday');
        if (c.iso === todayIso) cls.push('today');
        if (c.iso === selectedIso) cls.push('selected');

        const pills = dayItems
          .slice(0, 2)
          .map((it) => `<span class="cal-pill ${it.kind}" title="${escapeHtml(it.title)}">${shortPill(it)}</span>`)
          .join('');
        const more = dayItems.length > 2 ? `<span class="cal-more" style="font-size:10px;color:var(--muted);font-weight:600;">+${dayItems.length - 2} more</span>` : '';
        const mobileMore = dayItems.length > 1 ? `<span class="cal-more-mobile">+${dayItems.length - 1} more</span>` : '';

        return `
          <button type="button" class="${cls.join(' ')}" data-cell-iso="${c.iso}">
            <span class="cal-cell-num">${c.day}</span>
            <div class="cal-cell-pills">${pills}${more}${mobileMore}</div>
          </button>`;
      })
      .join('');

    gridEl.querySelectorAll('[data-cell-iso]').forEach((cell) => {
      cell.addEventListener('click', () => {
        selectedIso = cell.dataset.cellIso;
        renderBoard();
        renderDayAgenda();
      });
    });
  };

  const renderDayAgenda = () => {
    const dayObj = new Date(`${selectedIso}T12:00:00`);
    const dayName = weekdays[dayObj.getDay()];
    const titleEl = document.getElementById('calDayTitle');
    if (titleEl) titleEl.textContent = `${dayName}, ${selectedIso}`;

    const isHol = (calData.holidays || []).includes(selectedIso);
    const holBtn = document.getElementById('calToggleHolidayBtn');
    if (holBtn) holBtn.textContent = isHol ? 'Remove Holiday' : 'Mark Holiday';

    const dayItems = getFilteredItems().filter((it) => it.date === selectedIso);
    const dayClasses = (calData.timetable || []).filter((t) => t.day_of_week === dayName && !isHol);

    const agendaEl = document.getElementById('calDayAgenda');
    if (!agendaEl) return;

    const eventsHtml = dayItems.length
      ? dayItems
          .map(
            (it) => `
          <div class="cal-agenda-item">
            <div>
              <span class="cal-pill ${it.kind}" style="display:inline-block;margin-bottom:4px;">${escapeHtml(it.kind.toUpperCase())}</span>
              <div style="font-size:13.5px;font-weight:700;color:var(--text);">${escapeHtml(it.title)}</div>
              <div style="font-size:12px;color:var(--muted);margin-top:2px;">${escapeHtml(it.meta)}</div>
            </div>
            ${it.kind === 'event' && it.canDelete ? editButton('calendar/events', it.record, true) : ''}
            ${it.kind === 'event' && it.canDelete ? `<button type="button" class="card-text-link del-cal-ev-btn" style="color:var(--danger-text);" data-id="${it.id}">Delete</button>` : ''}
          </div>`
          )
          .join('')
      : '<div style="font-size:13px;color:var(--muted);padding:6px 0;">No events or deadlines on this date.</div>';

    const classesHtml = dayClasses.length
      ? `<div style="margin:12px -22px 0;padding:14px 22px 0;border-top:1px solid var(--border);">
           <div style="font-size:12px;font-weight:500;color:var(--muted);margin-bottom:8px;">Scheduled Classes (${dayName})</div>
           ${dayClasses
             .map(
               (c) => `
             <div class="mobile-stack-row" style="font-size:13px;padding:6px 0;display:flex;justify-content:space-between;flex-wrap:wrap;gap:4px 12px;">
               <span><strong>${escapeHtml(c.subject?.name || '')}</strong> (${escapeHtml(c.group?.name || '')})</span>
               <span style="color:var(--primary);font-weight:600;">${escapeHtml(c.period_time || '')}</span>
             </div>`
             )
             .join('')}
         </div>`
      : '';

    agendaEl.innerHTML = `<div class="cal-agenda-list">${eventsHtml}</div>${classesHtml}`;

    agendaEl.querySelectorAll('.del-cal-ev-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        openConfirmModal('Delete this calendar event?', async () => {
          try {
            await apiRequest(`/api/calendar/events/${btn.dataset.id}`, { method: 'DELETE' });
            showFeedback('Event deleted');
            loadActiveTab();
          } catch (err) {
            showFeedback(err.message, 'error');
          }
        });
      });
    });
  };

  const renderUpcoming = () => {
    const upEl = document.getElementById('calUpcomingList');
    if (!upEl) return;
    const endDate = new Date(now.getTime() + 14 * 86400000);
    const endIso = `${endDate.getFullYear()}-${String(endDate.getMonth() + 1).padStart(2, '0')}-${String(endDate.getDate()).padStart(2, '0')}`;
    const upcoming = getFilteredItems()
      .filter((it) => it.date >= todayIso && it.date <= endIso)
      .sort((a, b) => a.date.localeCompare(b.date));

    upEl.innerHTML = upcoming.length
      ? upcoming
          .slice(0, 10)
          .map(
            (it) => `
          <div class="cal-agenda-item" style="cursor:pointer;" data-jump-iso="${escapeHtml(it.date)}">
            <div>
              <div style="font-size:13px;font-weight:700;color:var(--text);">${escapeHtml(it.title)}</div>
              <div style="font-size:12px;color:var(--muted);">${escapeHtml(it.date)} | ${escapeHtml(it.meta)}</div>
            </div>
            <span class="cal-pill ${it.kind}" style="flex-shrink:0;">${shortPill(it)}</span>
          </div>`
          )
          .join('')
      : '<div style="font-size:13px;color:var(--muted);">No upcoming events in the next 14 days.</div>';

    upEl.querySelectorAll('[data-jump-iso]').forEach((el) => {
      el.addEventListener('click', () => {
        selectedIso = el.dataset.jumpIso;
        const [y, m] = selectedIso.split('-').map(Number);
        viewYear = y;
        viewMonth = m - 1;
        renderBoard();
        renderDayAgenda();
      });
    });
  };

  renderBoard();
  renderDayAgenda();
  renderUpcoming();

  document.getElementById('calPrevMonth')?.addEventListener('click', () => {
    const d = new Date(viewYear, viewMonth - 1, 1);
    viewYear = d.getFullYear();
    viewMonth = d.getMonth();
    renderBoard();
  });

  document.getElementById('calNextMonth')?.addEventListener('click', () => {
    const d = new Date(viewYear, viewMonth + 1, 1);
    viewYear = d.getFullYear();
    viewMonth = d.getMonth();
    renderBoard();
  });

  document.getElementById('calTodayBtn')?.addEventListener('click', () => {
    viewYear = now.getFullYear();
    viewMonth = now.getMonth();
    selectedIso = todayIso;
    renderBoard();
    renderDayAgenda();
  });

  document.querySelectorAll('[data-cal-filter]').forEach((chip) => {
    chip.addEventListener('click', () => {
      activeFilter = chip.dataset.calFilter;
      document.querySelectorAll('[data-cal-filter]').forEach((c) => c.classList.toggle('active', c === chip));
      renderBoard();
      renderDayAgenda();
      renderUpcoming();
    });
  });

  document.getElementById('calToggleHolidayBtn')?.addEventListener('click', async () => {
    try {
      const res = await apiRequest('/api/calendar/holidays/toggle', {
        method: 'POST',
        body: JSON.stringify({ date: selectedIso }),
      });
      state.config.holidays = res.holidays;
      showFeedback(res.message);
      loadActiveTab();
    } catch (err) {
      showFeedback(err.message, 'error');
    }
  });

  document.getElementById('openAddCalEventBtn')?.addEventListener('click', () => {
    const html = `
      <form id="addCalEventForm" class="form-grid">
        <div class="form-group"><label>Event Title</label><input name="title" class="form-control" placeholder="e.g. Parent Teacher Meeting" required /></div>
        <div class="form-group"><label>Date</label><input name="event_date" type="date" class="form-control" value="${selectedIso}" required /></div>
        <div class="form-group">
          <label>Event Type</label>
          <select name="event_type" class="form-control">
            <option value="event">General Event</option>
            <option value="ptm">PTM</option>
            <option value="workshop">Workshop</option>
            <option value="sports">Sports / Activity</option>
            <option value="other">Other</option>
          </select>
        </div>
        <div class="form-group"><label>${escapeHtml(gLabel)} (optional)</label><select name="group_id" class="form-control"><option value="">Institute Wide</option>${gOpts}</select></div>
        <div class="form-group" style="grid-column:1 / -1;"><label>Description (optional)</label><input name="description" class="form-control" placeholder="Details or venue" /></div>
        <div class="form-group" style="grid-column:1 / -1;">
          <div class="modal-actions">
            <button type="button" id="cancelCalEv" class="btn btn-accent">Cancel</button>
            <button type="submit" class="btn btn-primary">Save Event</button>
          </div>
        </div>
      </form>
    `;
    openModal('Add Calendar Event', html, { wide: true });
    document.getElementById('cancelCalEv')?.addEventListener('click', closeModal);
    document.getElementById('addCalEventForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const fd = Object.fromEntries(new FormData(e.target).entries());
        if (!fd.group_id) delete fd.group_id;
        const res = await apiRequest('/api/calendar/events', { method: 'POST', body: JSON.stringify(fd) });
        closeModal();
        showFeedback(res.message);
        loadActiveTab();
      } catch (err) {
        showFeedback(err.message, 'error');
      }
    });
  });
}

function prependSubTabs(tabs, activeId, stateKey) {
  if (!tabs || tabs.length <= 1) return;
  const container = document.getElementById('viewContainer');
  if (!container) return;
  const bar = document.createElement('div');
  bar.className = 'sub-tabs';
  bar.innerHTML = tabs
    .map((t) => `<button type="button" class="sub-tab-btn ${t.id === activeId ? 'active' : ''}" data-sub-tab="${t.id}">${escapeHtml(t.label)}</button>`)
    .join('');
  container.prepend(bar);
  bar.querySelectorAll('[data-sub-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state[stateKey] = btn.dataset.subTab;
      loadActiveTab();
    });
  });
}

// Ignore late responses when another sidebar or sub-tab selection has taken over.
let activeViewId = 0;
async function loadActiveTab() {
  const viewId = ++activeViewId;
  const container = document.getElementById('viewContainer');
  container.setAttribute('aria-busy', 'true');
  recordEditors.clear();
  manual.start();
  try {
    if (state.activeTab === 'overview') {
      await renderOverview();
    } else if (state.activeTab === 'people' || state.activeTab === 'students' || state.activeTab === 'users' || state.activeTab === 'teachers' || state.activeTab === 'admins') {
      const subTabs = [];
      if (hasPerm('users:read') || hasPerm('users:read_assigned')) subTabs.push({ id: 'students', label: 'Students' });
      if (hasPerm('users:manage')) {
        subTabs.push({ id: 'teachers', label: 'Teachers' });
        subTabs.push({ id: 'admins', label: 'Admins' });
      }
      const activeSub = subTabs.some((t) => t.id === state.peopleSubTab) ? state.peopleSubTab : subTabs[0]?.id;
      if (activeSub === 'teachers') await renderUsersTab('teacher');
      else if (activeSub === 'admins') await renderUsersTab('admin');
      else await renderStudentsTab();
      if (viewId !== activeViewId) return;
      prependSubTabs(subTabs, activeSub, 'peopleSubTab');
    } else if (state.activeTab === 'academics' || state.activeTab === 'groups' || state.activeTab === 'subjects' || state.activeTab === 'timetable' || state.activeTab === 'syllabus') {
      const subTabs = [];
      if (hasPerm('groups:read')) {
        subTabs.push({ id: 'groups', label: L('groupPlural', 'Groups') });
        subTabs.push({ id: 'subjects', label: L('subjectPlural', 'Subjects') });
      }
      if (hasPerm('timetable:read')) subTabs.push({ id: 'timetable', label: 'Timetable' });
      if (hasPerm('syllabus:read')) subTabs.push({ id: 'syllabus', label: 'Syllabus' });
      if (manual.enabled() && (hasPerm('groups:read') || state.user.roles.includes('student'))) subTabs.push({ id: 'whatsapp', label: 'WhatsApp groups' });
      const activeSub = subTabs.some((t) => t.id === state.academicsSubTab) ? state.academicsSubTab : subTabs[0]?.id;
      if (activeSub === 'whatsapp') { setHeader('WhatsApp groups', hasPerm('groups:read') ? 'Class and parent chats' : 'Join groups shared with you'); await manual.refresh(); if (viewId !== activeViewId) return; manual.groupPage(); }
      else if (activeSub === 'subjects') await renderGroupsTab('subjects');
      else if (activeSub === 'timetable') await renderTimetableTab();
      else if (activeSub === 'syllabus') await renderSyllabusTab();
      else await renderGroupsTab('groups');
      if (viewId !== activeViewId) return;
      prependSubTabs(subTabs, activeSub, 'academicsSubTab');
    } else if (state.activeTab === 'calendar') {
      await renderCalendarTab();
    } else if (state.activeTab === 'slots' || state.activeTab === 'ptm' || state.activeTab === 'doubt') {
      const subTabs = [
        { id: 'ptm', label: 'PTM (Parents)' },
        { id: 'doubt', label: 'Doubt Slots (Students)' },
      ];
      const activeSub = subTabs.some((t) => t.id === state.slotsSubTab) ? state.slotsSubTab : 'ptm';
      await renderPtmTab(activeSub);
      if (viewId !== activeViewId) return;
      prependSubTabs(subTabs, activeSub, 'slotsSubTab');
    } else if (state.activeTab === 'attendance') {
      await renderAttendanceTab();
    } else if (state.activeTab === 'tasks' || state.activeTab === 'assignments' || state.activeTab === 'quizzes') {
      const subTabs = [];
      if (isModuleOn('assignments') && (hasPerm('assignments:manage') || hasPerm('assignments:submit'))) subTabs.push({ id: 'assignments', label: 'Assignments' });
      if (isModuleOn('quizzes') && (hasPerm('quizzes:manage') || hasPerm('quizzes:attempt'))) subTabs.push({ id: 'quizzes', label: 'Quizzes' });
      const activeSub = subTabs.some((t) => t.id === state.tasksSubTab) ? state.tasksSubTab : subTabs[0]?.id;
      if (activeSub === 'quizzes') await renderQuizzesTab();
      else await renderAssignmentsTab();
      if (viewId !== activeViewId) return;
      prependSubTabs(subTabs, activeSub, 'tasksSubTab');
    } else if (state.activeTab === 'results' || state.activeTab === 'exams') {
      const subTabs = [
        { id: 'exams', label: 'Exams' },
        { id: 'results', label: 'Results & Ranks' },
      ];
      const activeSub = subTabs.some((t) => t.id === state.resultsSubTab) ? state.resultsSubTab : 'exams';
      await renderResultsTab(activeSub);
      if (viewId !== activeViewId) return;
      prependSubTabs(subTabs, activeSub, 'resultsSubTab');
    } else if (state.activeTab === 'communication' || state.activeTab === 'notices' || state.activeTab === 'documents' || state.activeTab === 'certificates') {
      const subTabs = [];
      if (isModuleOn('notices') && hasPerm('notices:read')) subTabs.push({ id: 'notices', label: 'Notices' });
      if (isModuleOn('documents') && hasPerm('documents:read')) subTabs.push({ id: 'documents', label: 'Study Documents' });
      if (isModuleOn('certificates') && (hasPerm('certificates:approve') || hasPerm('certificates:request') || hasPerm('certificates:read_own'))) {
        subTabs.push({ id: 'certificates', label: 'Certificates' });
      }
      if (isModuleOn('certificates') && hasPerm('certificates:template_manage')) {
        subTabs.push({ id: 'cert_templates', label: 'Cert Templates' });
      }
      const activeSub = subTabs.some((t) => t.id === state.communicationSubTab) ? state.communicationSubTab : subTabs[0]?.id;
      if (activeSub === 'documents') await renderDocumentsTab();
      else if (activeSub === 'certificates') await renderCertificatesTab('issue');
      else if (activeSub === 'cert_templates') await renderCertificatesTab('templates');
      else await renderNoticesTab();
      if (viewId !== activeViewId) return;
      prependSubTabs(subTabs, activeSub, 'communicationSubTab');
    } else if (state.activeTab === 'fees') {
      await renderFeesTab();
    } else if (state.activeTab === 'salary') {
      await renderMySalaryTab();
    } else if (state.activeTab === 'reports') {
      await renderReportsTab();
    } else if (state.activeTab === 'account' || state.activeTab === 'settings') {
      const subTabs = [{ id: 'account', label: 'My Account' }];
      if (hasPerm('settings:write')) subTabs.push({ id: 'settings', label: 'Institute Settings' });
      if (hasPerm('settings:write')) subTabs.push({ id: 'integrations', label: 'Integrations' });
      const activeSub = subTabs.some((t) => t.id === state.accountSubTab) ? state.accountSubTab : subTabs[0]?.id;
      if (activeSub === 'integrations') { setHeader('Integrations', 'WhatsApp and manual UPI payments'); await manual.refresh(); if (viewId !== activeViewId) return; manual.settings(); }
      else if (activeSub === 'settings') await renderSettings();
      else await renderAccount();
      if (viewId !== activeViewId) return;
      prependSubTabs(subTabs, activeSub, 'accountSubTab');
    }
    if (viewId !== activeViewId) return;
    container.setAttribute('aria-busy', 'false');
    manual.extras();
    enhanceSelects(container);
    enhanceFileInputs(container);
    enhancePasswordInputs(container);
    enhanceDateInputs(container);
    enhanceAllTables(container);
  } catch (err) {
    if (viewId !== activeViewId) return;
    container.innerHTML = '<div class="card" role="alert"><p>Could not load this page.</p><button class="card-text-link primary" type="button">Try again</button></div>';
    container.querySelector('button').addEventListener('click', loadActiveTab);
    showFeedback(err.message || 'Failed to load view', 'error');
  } finally {
    if (viewId === activeViewId) container.setAttribute('aria-busy', 'false');
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  try {
    const [data] = await Promise.all([
      apiRequest('/api/auth/me'),
      manual.refresh().catch(() => showFeedback('Manual integrations unavailable', 'error')),
    ]);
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
  const userAvatarBtn = document.querySelector('.user-pill');
  const sidebar = document.getElementById('sidebar');
  const backdrop = document.getElementById('sidebarBackdrop');

  if (sidebar && backdrop) {
    const toggleDrawer = () => {
      sidebar.classList.toggle('open');
      backdrop.classList.toggle('show');
    };
    mobileMenuBtn?.addEventListener('click', toggleDrawer);
    userAvatarBtn?.addEventListener('click', () => {
      if (window.innerWidth <= 900) toggleDrawer();
      else navigateToTab('account');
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

  document.addEventListener('click', (e) => {
    const toggleBtn = e.target.closest('.row-action-toggle');
    if (toggleBtn) {
      e.stopPropagation();
      const wrap = toggleBtn.closest('.row-action-wrap');
      const menu = wrap?.querySelector('.row-action-menu');
      const wasOpen = menu?.classList.contains('open');
      document.querySelectorAll('.row-action-menu.open').forEach((m) => m.classList.remove('open'));
      if (menu && !wasOpen) {
        menu.classList.add('open');
        const rect = toggleBtn.getBoundingClientRect();
        const menuRect = menu.getBoundingClientRect();
        const top = rect.bottom + 6 + menuRect.height > window.innerHeight ? Math.max(8, rect.top - menuRect.height - 6) : rect.bottom + 6;
        const left = Math.max(8, Math.min(window.innerWidth - menuRect.width - 8, rect.right - menuRect.width));
        menu.style.top = `${top}px`;
        menu.style.left = `${left}px`;
      }
      return;
    }
    if (!e.target.closest('.row-action-menu') || e.target.closest('.row-action-item')) {
      document.querySelectorAll('.row-action-menu.open').forEach((m) => m.classList.remove('open'));
    }
  });
});
