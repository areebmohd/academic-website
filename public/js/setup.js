document.addEventListener('DOMContentLoaded', async () => {
  const errorBox = document.getElementById('setupError');
  const typeSelect = document.getElementById('instituteType');
  const gradingSelect = document.getElementById('gradingSelect');
  const modulesGrid = document.getElementById('modulesGrid');
  const setupForm = document.getElementById('setupForm');
  const submitBtn = document.getElementById('setupSubmitBtn');

  let presets = {};
  enhanceFileInputs(document.body);

  try {
    const status = await apiRequest('/api/setup/status');
    if (status.isSetupComplete) {
      window.location.href = '/';
      return;
    }
    presets = status.presets || {};
    applyPreset(typeSelect.value);
  } catch (err) {
    errorBox.textContent = err.message;
    errorBox.classList.add('show');
  }

  function applyPreset(type) {
    const p = presets[type];
    if (!p) return;

    document.getElementById('labelGroup').value = p.labels.group;
    document.getElementById('labelGroupPlural').value = p.labels.groupPlural;
    document.getElementById('labelSection').value = p.labels.section;
    document.getElementById('labelSubject').value = p.labels.subject;
    gradingSelect.value = p.grading;

    const moduleLabels = {
      attendance: 'Attendance Tracking',
      fees: 'Fees & PDF Receipts',
      results: 'Exams & Results',
      certificates: 'Certificates & QR Verify',
      notices: 'Notice Board',
      assignments: 'Assignments',
      quizzes: 'Quizzes (MCQ & Short)',
      documents: 'Study Documents',
    };

    modulesGrid.innerHTML = Object.entries(moduleLabels)
      .map(([key, label]) => {
        const checked = p.modules[key] ? 'checked' : '';
        return `
          <label class="profile-field" style="display:flex;align-items:center;gap:10px;cursor:pointer;">
            <input type="checkbox" class="module-checkbox" data-mod="${key}" ${checked} style="width:18px;height:18px;" />
            <strong style="margin:0;">${escapeHtml(label)}</strong>
          </label>`;
      })
      .join('');
  }

  typeSelect.addEventListener('change', () => applyPreset(typeSelect.value));

  setupForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorBox.classList.remove('show');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Setting up institute...';

    try {
      const fd = new FormData(setupForm);
      const preset = presets[typeSelect.value] || {};
      const labels = {
        ...(preset.labels || {}),
        group: document.getElementById('labelGroup').value.trim(),
        groupPlural: document.getElementById('labelGroupPlural').value.trim(),
        section: document.getElementById('labelSection').value.trim(),
        subject: document.getElementById('labelSubject').value.trim(),
      };
      const modules = {};
      document.querySelectorAll('.module-checkbox').forEach((cb) => {
        modules[cb.dataset.mod] = cb.checked;
      });

      fd.set('labels', JSON.stringify(labels));
      fd.set('modules', JSON.stringify(modules));

      await apiRequest('/api/setup/complete', {
        method: 'POST',
        body: fd,
      });

      window.location.href = '/';
    } catch (err) {
      errorBox.textContent = err.message || 'Setup failed';
      errorBox.classList.add('show');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Complete Setup & Launch Portal';
    }
  });
});
