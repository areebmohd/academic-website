document.addEventListener('DOMContentLoaded', async () => {
  const errorBox = document.getElementById('setupError');
  const typeSelect = document.getElementById('instituteType');
  const gradingSelect = document.getElementById('gradingSelect');
  const modulesGrid = document.getElementById('modulesGrid');
  const setupForm = document.getElementById('setupForm');
  const submitBtn = document.getElementById('setupSubmitBtn');
  const backBtn = document.getElementById('wizardBackBtn');
  const nextBtn = document.getElementById('wizardNextBtn');
  const stepBadge = document.getElementById('wizardStepBadge');
  const panes = Array.from(document.querySelectorAll('.wizard-pane'));
  const steps = Array.from(document.querySelectorAll('.wizard-step'));

  let currentStep = 0;
  let presets = {};
  enhanceSelects(document.body);
  enhanceFileInputs(document.body);
  enhancePasswordInputs(document.body);

  function showStep(idx) {
    currentStep = Math.max(0, Math.min(panes.length - 1, idx));
    errorBox.classList.remove('show');
    panes.forEach((p, i) => p.classList.toggle('active', i === currentStep));
    steps.forEach((s, i) => {
      s.classList.toggle('active', i === currentStep);
      s.classList.toggle('done', i < currentStep);
    });
    if (stepBadge) stepBadge.textContent = `Step ${currentStep + 1} of ${panes.length}`;
    if (backBtn) backBtn.style.visibility = currentStep === 0 ? 'hidden' : 'visible';
    if (nextBtn) nextBtn.style.display = currentStep === panes.length - 1 ? 'none' : 'inline-flex';
    if (submitBtn) submitBtn.style.display = currentStep === panes.length - 1 ? 'inline-flex' : 'none';
  }

  function validateStep(idx) {
    const pane = panes[idx];
    if (!pane) return true;
    const fields = Array.from(pane.querySelectorAll('input, select, textarea'));
    for (const field of fields) {
      if (!field.checkValidity()) {
        field.reportValidity();
        return false;
      }
    }
    return true;
  }

  nextBtn?.addEventListener('click', () => {
    if (!validateStep(currentStep)) return;
    showStep(currentStep + 1);
  });

  backBtn?.addEventListener('click', () => {
    showStep(currentStep - 1);
  });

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
    gradingSelect._syncCustom?.();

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
          <label class="toggle-row" for="wizMod_${key}">
            <strong>${escapeHtml(label)}</strong>
            <span class="toggle-switch">
              <input id="wizMod_${key}" type="checkbox" class="module-checkbox" data-mod="${key}" ${checked} />
              <span class="toggle-slider"></span>
            </span>
          </label>`;
      })
      .join('');
  }

  typeSelect.addEventListener('change', () => applyPreset(typeSelect.value));
  showStep(0);

  setupForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!validateStep(currentStep)) return;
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
