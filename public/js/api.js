let cachedCsrfToken = null;

async function getCsrfToken(forceRefresh = false) {
  if (cachedCsrfToken && !forceRefresh) return cachedCsrfToken;
  const res = await fetch('/api/auth/csrf', { credentials: 'same-origin' });
  const data = await res.json();
  cachedCsrfToken = data.csrfToken;
  return cachedCsrfToken;
}

// Reuse only short-lived lookup lists in this dashboard. Never cache marks or fees.
const lookupLists = new Map();
const lookupUrls = new Set(['/api/groups?limit=100', '/api/subjects?limit=100', '/api/teacher-attendance/teachers']);

async function apiRequest(url, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  if (method !== 'GET') {
    lookupLists.clear();
    try { return await fetchApi(url, options); }
    finally { lookupLists.clear(); }
  }
  if (!lookupUrls.has(url) || Object.keys(options).length) return fetchApi(url, options);
  let entry = lookupLists.get(url);
  if (!entry || entry.expires <= Date.now()) {
    entry = { expires: Date.now() + 20000, result: fetchApi(url, options) };
    lookupLists.set(url, entry);
  }
  try { return structuredClone(await entry.result); }
  catch (error) {
    if (lookupLists.get(url) === entry) lookupLists.delete(url);
    throw error;
  }
}
window.addEventListener('pagehide', () => lookupLists.clear());

async function fetchApi(url, options) {
  const method = (options.method || 'GET').toUpperCase();
  const headers = { ...(options.headers || {}) };

  const isFormData = options.body instanceof FormData;
  if (!isFormData && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    headers['X-CSRF-Token'] = await getCsrfToken();
  }

  const res = await fetch(url, {
    credentials: 'same-origin',
    ...options,
    method,
    headers,
  });

  if (res.status === 401 && !url.includes('/api/auth/login') && !url.includes('/api/auth/change-password')) {
    window.location.href = '/';
    throw new Error('Authentication required');
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.message || data?.error || 'Request failed';
    const err = new Error(msg);
    err.code = data?.error?.code;
    err.status = res.status;
    throw err;
  }
  return data;
}

async function apiList(url) {
  const first = await apiRequest(url);
  if (!first.pagination) return first;
  const { total, limit } = first.pagination;
  const query = new URL(url, window.location.origin);
  for (let page = 2; (page - 1) * limit < total; page += 1) {
    query.searchParams.set('page', page);
    const next = await apiRequest(query.pathname + query.search);
    if (!next.items.length) break;
    first.items.push(...next.items);
  }
  return first;
}

function localDate(date = new Date()) {
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 10);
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

function enhanceFileInputs(root) {
  if (!root) return;
  const uploadIcon = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>';
  root.querySelectorAll('input[type="file"]').forEach((input) => {
    if (input.dataset.enhanced === '1') return;
    input.dataset.enhanced = '1';

    const label = document.createElement('label');
    label.className = 'custom-file';

    input.parentNode.insertBefore(label, input);
    input.classList.add('custom-file-input');
    label.appendChild(input);

    const btn = document.createElement('span');
    btn.className = 'custom-file-btn';
    btn.innerHTML = `${uploadIcon}<span>Upload File</span>`;

    const nameSpan = document.createElement('span');
    nameSpan.className = 'custom-file-name';
    nameSpan.textContent = 'No file selected';

    label.appendChild(btn);
    label.appendChild(nameSpan);

    input.addEventListener('change', () => {
      const file = input.files && input.files[0];
      nameSpan.textContent = file ? file.name : 'No file selected';
      nameSpan.style.color = file ? 'var(--text)' : 'var(--muted)';
    });
  });

  enhanceMonthInputs(root);
  enhanceNumberInputs(root);
}

function enhanceMonthInputs(root) {
  if (!root) return;
  const calSvg = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color:var(--muted);flex-shrink:0;"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>';
  const prevSvg = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="15 18 9 12 15 6"/></svg>';
  const nextSvg = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="9 18 15 12 9 6"/></svg>';
  const fullMonths = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const shortMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  root.querySelectorAll('input[type="month"]').forEach((input) => {
    if (input.dataset.monthEnhanced === '1') return;
    input.dataset.monthEnhanced = '1';

    const wrapper = document.createElement('div');
    wrapper.className = 'custom-date';
    input.parentNode.insertBefore(wrapper, input);
    wrapper.appendChild(input);
    input.classList.add('custom-date-native');

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'custom-date-trigger';
    const labelSpan = document.createElement('span');
    trigger.appendChild(labelSpan);
    trigger.insertAdjacentHTML('beforeend', calSvg);

    const popover = document.createElement('div');
    popover.className = 'custom-date-popover';
    popover.addEventListener('click', (e) => e.stopPropagation());

    const now = new Date();
    let viewYear = now.getFullYear();

    const syncTrigger = () => {
      if (input.value && /^\d{4}-\d{2}$/.test(input.value)) {
        const [y, m] = input.value.split('-').map(Number);
        labelSpan.textContent = `${fullMonths[m - 1]} ${y}`;
        labelSpan.className = '';
      } else {
        labelSpan.textContent = 'Select month';
        labelSpan.className = 'custom-date-placeholder';
      }
    };

    const renderMonths = () => {
      const curYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      const selYm = input.value || '';
      const cells = shortMonths
        .map((mName, idx) => {
          const ym = `${viewYear}-${String(idx + 1).padStart(2, '0')}`;
          const cls = ['cal-day'];
          if (ym === curYm) cls.push('today');
          if (ym === selYm) cls.push('selected');
          return `<button type="button" class="${cls.join(' ')}" data-ym="${ym}" style="height:36px;">${mName}</button>`;
        })
        .join('');

      popover.innerHTML = `
        <div class="cal-header">
          <div class="cal-title">${viewYear}</div>
          <div class="cal-nav-group">
            <button type="button" class="cal-nav-btn" data-ynav="-1" title="Previous year">${prevSvg}</button>
            <button type="button" class="cal-nav-btn" data-ynav="1" title="Next year">${nextSvg}</button>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;">${cells}</div>
        <div class="cal-footer">
          <button type="button" class="cal-foot-btn clear" data-mact="clear">Clear</button>
          <button type="button" class="cal-foot-btn" data-mact="now">This month</button>
        </div>
      `;

      popover.querySelectorAll('[data-ynav]').forEach((b) => {
        b.addEventListener('click', () => {
          viewYear += Number(b.dataset.ynav);
          renderMonths();
        });
      });

      popover.querySelectorAll('[data-ym]').forEach((b) => {
        b.addEventListener('click', () => {
          input.value = b.dataset.ym;
          syncTrigger();
          wrapper.classList.remove('open');
          input.dispatchEvent(new Event('change', { bubbles: true }));
        });
      });

      popover.querySelector('[data-mact="clear"]')?.addEventListener('click', () => {
        input.value = '';
        syncTrigger();
        wrapper.classList.remove('open');
        input.dispatchEvent(new Event('change', { bubbles: true }));
      });

      popover.querySelector('[data-mact="now"]')?.addEventListener('click', () => {
        viewYear = now.getFullYear();
        input.value = curYm;
        syncTrigger();
        wrapper.classList.remove('open');
        input.dispatchEvent(new Event('change', { bubbles: true }));
      });
    };

    syncTrigger();
    wrapper.appendChild(trigger);
    wrapper.appendChild(popover);

    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const wasOpen = wrapper.classList.contains('open');
      closeAllSelects();
      document.querySelectorAll('.custom-date.open').forEach((el) => el.classList.remove('open'));
      if (!wasOpen) {
        if (input.value && /^\d{4}-\d{2}$/.test(input.value)) {
          viewYear = Number(input.value.split('-')[0]);
        }
        renderMonths();
        const rect = trigger.getBoundingClientRect();
        const popW = Math.min(272, window.innerWidth - 24);
        const clampedLeft = Math.max(12, Math.min(rect.left, window.innerWidth - popW - 12));
        const spaceBelow = window.innerHeight - rect.bottom - 12;
        const openAbove = spaceBelow < 260 && rect.top > spaceBelow;
        popover.style.width = `${popW}px`;
        popover.style.left = `${clampedLeft}px`;
        if (openAbove) {
          popover.style.top = 'auto';
          popover.style.bottom = `${window.innerHeight - rect.top + 6}px`;
        } else {
          popover.style.bottom = 'auto';
          popover.style.top = `${rect.bottom + 6}px`;
        }
        wrapper.classList.add('open');
      }
    });
  });
}

function enhanceNumberInputs(root) {
  if (!root) return;
  const upSvg = '<svg width="11" height="8" viewBox="0 0 24 16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="18 12 12 6 6 12"/></svg>';
  const downSvg = '<svg width="11" height="8" viewBox="0 0 24 16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 4 12 10 18 4"/></svg>';
  root.querySelectorAll('input[type="number"]').forEach((input) => {
    if (input.dataset.numEnhanced === '1') return;
    input.dataset.numEnhanced = '1';
    const wrap = document.createElement('div');
    wrap.className = 'custom-num-wrap';
    if (input.style.width) wrap.style.width = input.style.width;
    if (input.style.minWidth) wrap.style.minWidth = input.style.minWidth;
    if (input.style.maxWidth) wrap.style.maxWidth = input.style.maxWidth;
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);
    if (input.style.width) input.style.width = '100%';

    const arrows = document.createElement('div');
    arrows.className = 'custom-num-arrows';
    const upBtn = document.createElement('button');
    upBtn.type = 'button';
    upBtn.className = 'custom-num-btn';
    upBtn.tabIndex = -1;
    upBtn.setAttribute('aria-label', 'Increase');
    upBtn.innerHTML = upSvg;
    const downBtn = document.createElement('button');
    downBtn.type = 'button';
    downBtn.className = 'custom-num-btn';
    downBtn.tabIndex = -1;
    downBtn.setAttribute('aria-label', 'Decrease');
    downBtn.innerHTML = downSvg;

    const step = (dir) => {
      const s = Number(input.step) || 1;
      const cur = Number(input.value) || 0;
      let next = cur + dir * s;
      if (input.min !== '' && next < Number(input.min)) next = Number(input.min);
      if (input.max !== '' && next > Number(input.max)) next = Number(input.max);
      input.value = String(next);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    };
    upBtn.addEventListener('click', () => step(1));
    downBtn.addEventListener('click', () => step(-1));
    arrows.appendChild(upBtn);
    arrows.appendChild(downBtn);
    wrap.appendChild(arrows);
  });
}

function enhanceSelects(root) {
  if (!root) return;
  const chevronSvg = '<svg class="custom-select-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"/></svg>';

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
        item.textContent = opt.textContent;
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

    select._syncCustom = syncOptions;
    select.addEventListener('change', syncOptions);
    syncOptions();
    wrapper.appendChild(trigger);
    wrapper.appendChild(menu);

    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const wasOpen = wrapper.classList.contains('open');
      document.querySelectorAll('.custom-select.open').forEach((el) => el.classList.remove('open'));
      if (!wasOpen) {
        const rect = trigger.getBoundingClientRect();
        const isTime = Boolean(wrapper.closest('.time-picker-row'));
        const minW = isTime ? 76 : 160;
        const menuWidth = Math.min(Math.max(rect.width, minW), window.innerWidth - 24);
        const clampedLeft = Math.max(12, Math.min(rect.left, window.innerWidth - menuWidth - 12));
        const spaceBelow = window.innerHeight - rect.bottom - 12;
        const openAbove = spaceBelow < 160 && rect.top > spaceBelow;
        menu.style.left = `${clampedLeft}px`;
        menu.style.width = `${menuWidth}px`;
        if (openAbove) {
          menu.style.top = 'auto';
          menu.style.bottom = `${window.innerHeight - rect.top + 6}px`;
          menu.style.maxHeight = `${Math.min(240, rect.top - 16)}px`;
        } else {
          menu.style.bottom = 'auto';
          menu.style.top = `${rect.bottom + 6}px`;
          menu.style.maxHeight = `${Math.min(240, Math.max(120, spaceBelow))}px`;
        }
        wrapper.classList.add('open');
      }
    });
  });

  enhanceMonthInputs(root);
  enhanceNumberInputs(root);
}

function enhanceMonthInputs(root) {
  if (!root) return;
  const calSvg = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color:var(--muted);flex-shrink:0;"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>';
  const prevSvg = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="15 18 9 12 15 6"/></svg>';
  const nextSvg = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="9 18 15 12 9 6"/></svg>';
  const fullMonths = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const shortMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  root.querySelectorAll('input[type="month"]').forEach((input) => {
    if (input.dataset.monthEnhanced === '1') return;
    input.dataset.monthEnhanced = '1';

    const wrapper = document.createElement('div');
    wrapper.className = 'custom-date';
    input.parentNode.insertBefore(wrapper, input);
    wrapper.appendChild(input);
    input.classList.add('custom-date-native');

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'custom-date-trigger';
    const labelSpan = document.createElement('span');
    trigger.appendChild(labelSpan);
    trigger.insertAdjacentHTML('beforeend', calSvg);

    const popover = document.createElement('div');
    popover.className = 'custom-date-popover';
    popover.addEventListener('click', (e) => e.stopPropagation());

    const now = new Date();
    let viewYear = now.getFullYear();

    const syncTrigger = () => {
      if (input.value && /^\d{4}-\d{2}$/.test(input.value)) {
        const [y, m] = input.value.split('-').map(Number);
        labelSpan.textContent = `${fullMonths[m - 1]} ${y}`;
        labelSpan.className = '';
      } else {
        labelSpan.textContent = 'Select month';
        labelSpan.className = 'custom-date-placeholder';
      }
    };

    const renderMonths = () => {
      const curYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      const selYm = input.value || '';
      const cells = shortMonths
        .map((mName, idx) => {
          const ym = `${viewYear}-${String(idx + 1).padStart(2, '0')}`;
          const cls = ['cal-day'];
          if (ym === curYm) cls.push('today');
          if (ym === selYm) cls.push('selected');
          return `<button type="button" class="${cls.join(' ')}" data-ym="${ym}" style="height:36px;">${mName}</button>`;
        })
        .join('');

      popover.innerHTML = `
        <div class="cal-header">
          <div class="cal-title">${viewYear}</div>
          <div class="cal-nav-group">
            <button type="button" class="cal-nav-btn" data-ynav="-1" title="Previous year">${prevSvg}</button>
            <button type="button" class="cal-nav-btn" data-ynav="1" title="Next year">${nextSvg}</button>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;">${cells}</div>
        <div class="cal-footer">
          <button type="button" class="cal-foot-btn clear" data-mact="clear">Clear</button>
          <button type="button" class="cal-foot-btn" data-mact="now">This month</button>
        </div>
      `;

      popover.querySelectorAll('[data-ynav]').forEach((b) => {
        b.addEventListener('click', () => {
          viewYear += Number(b.dataset.ynav);
          renderMonths();
        });
      });

      popover.querySelectorAll('[data-ym]').forEach((b) => {
        b.addEventListener('click', () => {
          input.value = b.dataset.ym;
          syncTrigger();
          wrapper.classList.remove('open');
          input.dispatchEvent(new Event('change', { bubbles: true }));
        });
      });

      popover.querySelector('[data-mact="clear"]')?.addEventListener('click', () => {
        input.value = '';
        syncTrigger();
        wrapper.classList.remove('open');
        input.dispatchEvent(new Event('change', { bubbles: true }));
      });

      popover.querySelector('[data-mact="now"]')?.addEventListener('click', () => {
        viewYear = now.getFullYear();
        input.value = curYm;
        syncTrigger();
        wrapper.classList.remove('open');
        input.dispatchEvent(new Event('change', { bubbles: true }));
      });
    };

    syncTrigger();
    wrapper.appendChild(trigger);
    wrapper.appendChild(popover);

    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const wasOpen = wrapper.classList.contains('open');
      closeAllSelects();
      document.querySelectorAll('.custom-date.open').forEach((el) => el.classList.remove('open'));
      if (!wasOpen) {
        if (input.value && /^\d{4}-\d{2}$/.test(input.value)) {
          viewYear = Number(input.value.split('-')[0]);
        }
        renderMonths();
        const rect = trigger.getBoundingClientRect();
        const popW = Math.min(272, window.innerWidth - 24);
        const clampedLeft = Math.max(12, Math.min(rect.left, window.innerWidth - popW - 12));
        const spaceBelow = window.innerHeight - rect.bottom - 12;
        const openAbove = spaceBelow < 260 && rect.top > spaceBelow;
        popover.style.width = `${popW}px`;
        popover.style.left = `${clampedLeft}px`;
        if (openAbove) {
          popover.style.top = 'auto';
          popover.style.bottom = `${window.innerHeight - rect.top + 6}px`;
        } else {
          popover.style.bottom = 'auto';
          popover.style.top = `${rect.bottom + 6}px`;
        }
        wrapper.classList.add('open');
      }
    });
  });
}

function enhanceNumberInputs(root) {
  if (!root) return;
  const upSvg = '<svg width="11" height="8" viewBox="0 0 24 16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="18 12 12 6 6 12"/></svg>';
  const downSvg = '<svg width="11" height="8" viewBox="0 0 24 16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 4 12 10 18 4"/></svg>';
  root.querySelectorAll('input[type="number"]').forEach((input) => {
    if (input.dataset.numEnhanced === '1') return;
    input.dataset.numEnhanced = '1';
    const wrap = document.createElement('div');
    wrap.className = 'custom-num-wrap';
    if (input.style.width) wrap.style.width = input.style.width;
    if (input.style.minWidth) wrap.style.minWidth = input.style.minWidth;
    if (input.style.maxWidth) wrap.style.maxWidth = input.style.maxWidth;
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);
    if (input.style.width) input.style.width = '100%';

    const arrows = document.createElement('div');
    arrows.className = 'custom-num-arrows';
    const upBtn = document.createElement('button');
    upBtn.type = 'button';
    upBtn.className = 'custom-num-btn';
    upBtn.tabIndex = -1;
    upBtn.setAttribute('aria-label', 'Increase');
    upBtn.innerHTML = upSvg;
    const downBtn = document.createElement('button');
    downBtn.type = 'button';
    downBtn.className = 'custom-num-btn';
    downBtn.tabIndex = -1;
    downBtn.setAttribute('aria-label', 'Decrease');
    downBtn.innerHTML = downSvg;

    const step = (dir) => {
      const s = Number(input.step) || 1;
      const cur = Number(input.value) || 0;
      let next = cur + dir * s;
      if (input.min !== '' && next < Number(input.min)) next = Number(input.min);
      if (input.max !== '' && next > Number(input.max)) next = Number(input.max);
      input.value = String(next);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    };
    upBtn.addEventListener('click', () => step(1));
    downBtn.addEventListener('click', () => step(-1));
    arrows.appendChild(upBtn);
    arrows.appendChild(downBtn);
    wrap.appendChild(arrows);
  });
}

function closeAllSelects() {
  document.querySelectorAll('.custom-select.open').forEach((el) => el.classList.remove('open'));
}
document.addEventListener('click', closeAllSelects);
document.addEventListener(
  'scroll',
  (e) => {
    if (e.target && e.target.closest && e.target.closest('.custom-select-menu')) return;
    closeAllSelects();
  },
  true
);

function enhancePasswordInputs(root) {
  if (!root) return;
  const eyeOpen = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
  const eyeOff = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';

  root.querySelectorAll('input[type="password"]').forEach((input) => {
    if (input.dataset.pwEnhanced === '1') return;
    input.dataset.pwEnhanced = '1';

    const wrap = document.createElement('div');
    wrap.className = 'pw-wrap';
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pw-toggle-btn';
    btn.setAttribute('aria-label', 'Show password');
    btn.innerHTML = eyeOpen;

    btn.addEventListener('click', () => {
      const showing = input.type === 'text';
      input.type = showing ? 'password' : 'text';
      btn.innerHTML = showing ? eyeOpen : eyeOff;
      btn.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
    });

    wrap.appendChild(btn);
  });
}

function enhanceDateInputs(root) {
  if (!root) return;
  const calSvg = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color:var(--muted);flex-shrink:0;"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>';
  const prevSvg = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="15 18 9 12 15 6"/></svg>';
  const nextSvg = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="9 18 15 12 9 6"/></svg>';
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const shortMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  const fmtDisplay = (iso) => {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
    const [y, m, d] = iso.split('-').map(Number);
    return `${String(d).padStart(2, '0')} ${shortMonths[m - 1]} ${y}`;
  };

  const toIso = (y, m, d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

  root.querySelectorAll('input[type="date"]').forEach((input) => {
    if (input.dataset.dateEnhanced === '1') return;
    input.dataset.dateEnhanced = '1';

    const wrapper = document.createElement('div');
    wrapper.className = 'custom-date';
    input.parentNode.insertBefore(wrapper, input);
    wrapper.appendChild(input);
    input.classList.add('custom-date-native');

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'custom-date-trigger';
    const labelSpan = document.createElement('span');
    trigger.appendChild(labelSpan);
    trigger.insertAdjacentHTML('beforeend', calSvg);

    const popover = document.createElement('div');
    popover.className = 'custom-date-popover';
    popover.addEventListener('click', (e) => e.stopPropagation());

    const now = new Date();
    let viewYear = now.getFullYear();
    let viewMonth = now.getMonth();

    const syncTrigger = () => {
      const disp = fmtDisplay(input.value);
      if (disp) {
        labelSpan.textContent = disp;
        labelSpan.className = '';
      } else {
        labelSpan.textContent = 'Select date';
        labelSpan.className = 'custom-date-placeholder';
      }
    };

    const renderCalendar = () => {
      const todayIso = toIso(now.getFullYear(), now.getMonth(), now.getDate());
      const firstDay = new Date(viewYear, viewMonth, 1).getDay();
      const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
      const prevDays = new Date(viewYear, viewMonth, 0).getDate();

      let cells = '';
      for (let i = firstDay - 1; i >= 0; i--) {
        const d = prevDays - i;
        const pm = viewMonth === 0 ? 11 : viewMonth - 1;
        const py = viewMonth === 0 ? viewYear - 1 : viewYear;
        const iso = toIso(py, pm, d);
        cells += `<button type="button" class="cal-day muted${iso === input.value ? ' selected' : ''}" data-iso="${iso}">${d}</button>`;
      }
      for (let d = 1; d <= daysInMonth; d++) {
        const iso = toIso(viewYear, viewMonth, d);
        const cls = ['cal-day'];
        if (iso === todayIso) cls.push('today');
        if (iso === input.value) cls.push('selected');
        cells += `<button type="button" class="${cls.join(' ')}" data-iso="${iso}">${d}</button>`;
      }
      const totalCells = firstDay + daysInMonth;
      const trail = (7 - (totalCells % 7)) % 7;
      for (let d = 1; d <= trail; d++) {
        const nm = viewMonth === 11 ? 0 : viewMonth + 1;
        const ny = viewMonth === 11 ? viewYear + 1 : viewYear;
        const iso = toIso(ny, nm, d);
        cells += `<button type="button" class="cal-day muted${iso === input.value ? ' selected' : ''}" data-iso="${iso}">${d}</button>`;
      }

      popover.innerHTML = `
        <div class="cal-header">
          <div class="cal-title">${months[viewMonth]} ${viewYear}</div>
          <div class="cal-nav-group">
            <button type="button" class="cal-nav-btn" data-cal-nav="-12" title="Previous year">&laquo;</button>
            <button type="button" class="cal-nav-btn" data-cal-nav="-1" title="Previous month">${prevSvg}</button>
            <button type="button" class="cal-nav-btn" data-cal-nav="1" title="Next month">${nextSvg}</button>
            <button type="button" class="cal-nav-btn" data-cal-nav="12" title="Next year">&raquo;</button>
          </div>
        </div>
        <div class="cal-weekdays"><span>Su</span><span>Mo</span><span>Tu</span><span>We</span><span>Th</span><span>Fr</span><span>Sa</span></div>
        <div class="cal-days">${cells}</div>
        <div class="cal-footer">
          <button type="button" class="cal-foot-btn clear" data-cal-clear>Clear</button>
          <button type="button" class="cal-foot-btn" data-cal-today>Today</button>
        </div>
      `;

      popover.querySelectorAll('[data-cal-nav]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const delta = Number(btn.dataset.calNav);
          const nextDate = new Date(viewYear, viewMonth + delta, 1);
          viewYear = nextDate.getFullYear();
          viewMonth = nextDate.getMonth();
          renderCalendar();
        });
      });

      popover.querySelectorAll('[data-iso]').forEach((btn) => {
        btn.addEventListener('click', () => {
          input.value = btn.dataset.iso;
          input.dispatchEvent(new Event('change', { bubbles: true }));
          input.addEventListener('change', syncTrigger);
    syncTrigger();
          wrapper.classList.remove('open');
        });
      });

      popover.querySelector('[data-cal-today]')?.addEventListener('click', () => {
        const t = new Date();
        input.value = toIso(t.getFullYear(), t.getMonth(), t.getDate());
        input.dispatchEvent(new Event('change', { bubbles: true }));
        input.addEventListener('change', syncTrigger);
    syncTrigger();
        wrapper.classList.remove('open');
      });

      popover.querySelector('[data-cal-clear]')?.addEventListener('click', () => {
        input.value = '';
        input.dispatchEvent(new Event('change', { bubbles: true }));
        input.addEventListener('change', syncTrigger);
    syncTrigger();
        wrapper.classList.remove('open');
      });
    };

    input.addEventListener('change', syncTrigger);
    syncTrigger();
    wrapper.appendChild(trigger);
    wrapper.appendChild(popover);

    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const wasOpen = wrapper.classList.contains('open');
      closeAllSelects();
      document.querySelectorAll('.custom-date.open').forEach((el) => el.classList.remove('open'));
      if (!wasOpen) {
        if (input.value && /^\d{4}-\d{2}-\d{2}$/.test(input.value)) {
          const [y, m] = input.value.split('-').map(Number);
          viewYear = y;
          viewMonth = m - 1;
        }
        renderCalendar();
        const rect = trigger.getBoundingClientRect();
        const popW = Math.min(288, window.innerWidth - 24);
        const clampedLeft = Math.max(12, Math.min(rect.left, window.innerWidth - popW - 12));
        const spaceBelow = window.innerHeight - rect.bottom - 12;
        const openAbove = spaceBelow < 320 && rect.top > spaceBelow;
        popover.style.width = `${popW}px`;
        popover.style.left = `${clampedLeft}px`;
        if (openAbove) {
          popover.style.top = 'auto';
          popover.style.bottom = `${window.innerHeight - rect.top + 6}px`;
        } else {
          popover.style.bottom = 'auto';
          popover.style.top = `${rect.bottom + 6}px`;
        }
        wrapper.classList.add('open');
      }
    });
  });

  enhanceMonthInputs(root);
  enhanceNumberInputs(root);
}

function enhanceMonthInputs(root) {
  if (!root) return;
  const calSvg = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color:var(--muted);flex-shrink:0;"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>';
  const prevSvg = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="15 18 9 12 15 6"/></svg>';
  const nextSvg = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="9 18 15 12 9 6"/></svg>';
  const fullMonths = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const shortMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  root.querySelectorAll('input[type="month"]').forEach((input) => {
    if (input.dataset.monthEnhanced === '1') return;
    input.dataset.monthEnhanced = '1';

    const wrapper = document.createElement('div');
    wrapper.className = 'custom-date';
    input.parentNode.insertBefore(wrapper, input);
    wrapper.appendChild(input);
    input.classList.add('custom-date-native');

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'custom-date-trigger';
    const labelSpan = document.createElement('span');
    trigger.appendChild(labelSpan);
    trigger.insertAdjacentHTML('beforeend', calSvg);

    const popover = document.createElement('div');
    popover.className = 'custom-date-popover';
    popover.addEventListener('click', (e) => e.stopPropagation());

    const now = new Date();
    let viewYear = now.getFullYear();

    const syncTrigger = () => {
      if (input.value && /^\d{4}-\d{2}$/.test(input.value)) {
        const [y, m] = input.value.split('-').map(Number);
        labelSpan.textContent = `${fullMonths[m - 1]} ${y}`;
        labelSpan.className = '';
      } else {
        labelSpan.textContent = 'Select month';
        labelSpan.className = 'custom-date-placeholder';
      }
    };

    const renderMonths = () => {
      const curYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      const selYm = input.value || '';
      const cells = shortMonths
        .map((mName, idx) => {
          const ym = `${viewYear}-${String(idx + 1).padStart(2, '0')}`;
          const cls = ['cal-day'];
          if (ym === curYm) cls.push('today');
          if (ym === selYm) cls.push('selected');
          return `<button type="button" class="${cls.join(' ')}" data-ym="${ym}" style="height:36px;">${mName}</button>`;
        })
        .join('');

      popover.innerHTML = `
        <div class="cal-header">
          <div class="cal-title">${viewYear}</div>
          <div class="cal-nav-group">
            <button type="button" class="cal-nav-btn" data-ynav="-1" title="Previous year">${prevSvg}</button>
            <button type="button" class="cal-nav-btn" data-ynav="1" title="Next year">${nextSvg}</button>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;">${cells}</div>
        <div class="cal-footer">
          <button type="button" class="cal-foot-btn clear" data-mact="clear">Clear</button>
          <button type="button" class="cal-foot-btn" data-mact="now">This month</button>
        </div>
      `;

      popover.querySelectorAll('[data-ynav]').forEach((b) => {
        b.addEventListener('click', () => {
          viewYear += Number(b.dataset.ynav);
          renderMonths();
        });
      });

      popover.querySelectorAll('[data-ym]').forEach((b) => {
        b.addEventListener('click', () => {
          input.value = b.dataset.ym;
          syncTrigger();
          wrapper.classList.remove('open');
          input.dispatchEvent(new Event('change', { bubbles: true }));
        });
      });

      popover.querySelector('[data-mact="clear"]')?.addEventListener('click', () => {
        input.value = '';
        syncTrigger();
        wrapper.classList.remove('open');
        input.dispatchEvent(new Event('change', { bubbles: true }));
      });

      popover.querySelector('[data-mact="now"]')?.addEventListener('click', () => {
        viewYear = now.getFullYear();
        input.value = curYm;
        syncTrigger();
        wrapper.classList.remove('open');
        input.dispatchEvent(new Event('change', { bubbles: true }));
      });
    };

    syncTrigger();
    wrapper.appendChild(trigger);
    wrapper.appendChild(popover);

    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const wasOpen = wrapper.classList.contains('open');
      closeAllSelects();
      document.querySelectorAll('.custom-date.open').forEach((el) => el.classList.remove('open'));
      if (!wasOpen) {
        if (input.value && /^\d{4}-\d{2}$/.test(input.value)) {
          viewYear = Number(input.value.split('-')[0]);
        }
        renderMonths();
        const rect = trigger.getBoundingClientRect();
        const popW = Math.min(272, window.innerWidth - 24);
        const clampedLeft = Math.max(12, Math.min(rect.left, window.innerWidth - popW - 12));
        const spaceBelow = window.innerHeight - rect.bottom - 12;
        const openAbove = spaceBelow < 260 && rect.top > spaceBelow;
        popover.style.width = `${popW}px`;
        popover.style.left = `${clampedLeft}px`;
        if (openAbove) {
          popover.style.top = 'auto';
          popover.style.bottom = `${window.innerHeight - rect.top + 6}px`;
        } else {
          popover.style.bottom = 'auto';
          popover.style.top = `${rect.bottom + 6}px`;
        }
        wrapper.classList.add('open');
      }
    });
  });
}

function enhanceNumberInputs(root) {
  if (!root) return;
  const upSvg = '<svg width="11" height="8" viewBox="0 0 24 16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="18 12 12 6 6 12"/></svg>';
  const downSvg = '<svg width="11" height="8" viewBox="0 0 24 16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 4 12 10 18 4"/></svg>';
  root.querySelectorAll('input[type="number"]').forEach((input) => {
    if (input.dataset.numEnhanced === '1') return;
    input.dataset.numEnhanced = '1';
    const wrap = document.createElement('div');
    wrap.className = 'custom-num-wrap';
    if (input.style.width) wrap.style.width = input.style.width;
    if (input.style.minWidth) wrap.style.minWidth = input.style.minWidth;
    if (input.style.maxWidth) wrap.style.maxWidth = input.style.maxWidth;
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);
    if (input.style.width) input.style.width = '100%';

    const arrows = document.createElement('div');
    arrows.className = 'custom-num-arrows';
    const upBtn = document.createElement('button');
    upBtn.type = 'button';
    upBtn.className = 'custom-num-btn';
    upBtn.tabIndex = -1;
    upBtn.setAttribute('aria-label', 'Increase');
    upBtn.innerHTML = upSvg;
    const downBtn = document.createElement('button');
    downBtn.type = 'button';
    downBtn.className = 'custom-num-btn';
    downBtn.tabIndex = -1;
    downBtn.setAttribute('aria-label', 'Decrease');
    downBtn.innerHTML = downSvg;

    const step = (dir) => {
      const s = Number(input.step) || 1;
      const cur = Number(input.value) || 0;
      let next = cur + dir * s;
      if (input.min !== '' && next < Number(input.min)) next = Number(input.min);
      if (input.max !== '' && next > Number(input.max)) next = Number(input.max);
      input.value = String(next);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    };
    upBtn.addEventListener('click', () => step(1));
    downBtn.addEventListener('click', () => step(-1));
    arrows.appendChild(upBtn);
    arrows.appendChild(downBtn);
    wrap.appendChild(arrows);
  });
}

document.addEventListener('click', () => {
  document.querySelectorAll('.custom-date.open').forEach((el) => el.classList.remove('open'));
});
document.addEventListener(
  'scroll',
  (e) => {
    if (e.target && e.target.closest && e.target.closest('.custom-date-popover')) return;
    document.querySelectorAll('.custom-date.open').forEach((el) => el.classList.remove('open'));
  },
  true
);
