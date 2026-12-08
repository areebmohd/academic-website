let cachedCsrfToken = null;

async function getCsrfToken(forceRefresh = false) {
  if (cachedCsrfToken && !forceRefresh) return cachedCsrfToken;
  const res = await fetch('/api/auth/csrf', { credentials: 'same-origin' });
  const data = await res.json();
  cachedCsrfToken = data.csrfToken;
  return cachedCsrfToken;
}

async function apiRequest(url, options = {}) {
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
}
