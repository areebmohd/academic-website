document.addEventListener('DOMContentLoaded', async () => {
  const loginForm = document.getElementById('loginForm');
  const identifierInput = document.getElementById('identifier');
  const passwordInput = document.getElementById('password');
  const errorBox = document.getElementById('loginError');
  const successBox = document.getElementById('loginSuccess');
  const loginBtn = document.getElementById('loginBtn');
  let instituteType = 'school';
  enhancePasswordInputs(document.body);

  try {
    const status = await apiRequest('/api/setup/status');
    if (!status.isSetupComplete) {
      window.location.href = '/setup.html';
      return;
    }

    const demoBox = document.getElementById('demoBox');
    if (demoBox) {
      demoBox.style.display = status.hasDemoUsers ? 'block' : 'none';
    }

    const cfg = status.config;
    if (cfg) {
      instituteType = cfg.instituteType || 'school';
      document.title = `${cfg.instituteName} | Sign In`;
      const heroLogoEl = document.getElementById('heroLogo');
      if (heroLogoEl) {
        if (cfg.logoPath) {
          heroLogoEl.innerHTML = `<img src="${escapeHtml(cfg.logoPath)}" alt="${escapeHtml(cfg.shortCode || 'Logo')}" style="width:100%;height:100%;object-fit:cover;border-radius:12px;display:block;" />`;
          heroLogoEl.style.background = 'transparent';
          heroLogoEl.style.overflow = 'hidden';
        } else {
          const rawCode = String(cfg.shortCode || cfg.instituteName || 'MI').replace(/[^a-zA-Z0-9]/g, '') || 'MI';
          heroLogoEl.textContent = rawCode.slice(0, 2).padEnd(2, rawCode[0] || 'I').toUpperCase();
        }
      }
      document.getElementById('heroSchoolName').textContent = cfg.instituteName;
      document.getElementById('heroSession').textContent = `${cfg.labels?.session || 'Session'} ${cfg.academicSession}`;
      document.getElementById('heroFooter').textContent = `${cfg.instituteName} • ${cfg.instituteType.toUpperCase()} Portal`;
      const gPlural = (cfg.labels?.groupPlural || 'groups').toLowerCase();
      document.getElementById('heroDesc').textContent = `Sign in to access your ${gPlural}, attendance, fees, exams, and academic records.`;
    }
  } catch {
    // Ignore initial status error
  }

  try {
    await fetch('/api/auth/me', { credentials: 'same-origin' }).then((r) => {
      if (r.ok) window.location.href = '/dashboard.html';
    });
  } catch {
    // Not logged in
  }

  function showError(msg) {
    errorBox.textContent = msg;
    errorBox.classList.add('show');
    successBox.classList.remove('show');
  }

  function showSuccess(msg) {
    successBox.textContent = msg;
    successBox.classList.add('show');
    errorBox.classList.remove('show');
  }

  document.querySelectorAll('.demo-role-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const role = btn.dataset.demoRole;
      identifierInput.value = `${role}@${instituteType}.edu`;
      passwordInput.value = 'Password123';
      errorBox.classList.remove('show');
      loginBtn.focus();
    });
  });

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorBox.classList.remove('show');
    loginBtn.disabled = true;
    loginBtn.textContent = 'Signing in...';

    try {
      await apiRequest('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          identifier: identifierInput.value.trim(),
          password: passwordInput.value,
        }),
      });
      window.location.href = '/dashboard.html';
    } catch (err) {
      showError(err.message || 'Invalid credentials');
    } finally {
      loginBtn.disabled = false;
      loginBtn.textContent = 'Sign In';
    }
  });

  // Forgot password modal
  const forgotModal = document.getElementById('forgotModal');
  const forgotError = document.getElementById('forgotError');
  const forgotInfo = document.getElementById('forgotInfo');

  document.getElementById('forgotBtn').addEventListener('click', () => {
    forgotError.classList.remove('show');
    forgotInfo.classList.remove('show');
    forgotModal.classList.add('show');
  });

  document.getElementById('closeForgotModal').addEventListener('click', () => {
    forgotModal.classList.remove('show');
  });

  document.getElementById('forgotRequestForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    forgotError.classList.remove('show');
    forgotInfo.classList.remove('show');
    try {
      const email = document.getElementById('forgotEmail').value.trim();
      const res = await apiRequest('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      forgotInfo.textContent = res.devOtp
        ? `${res.message} (Local Dev OTP ${res.devOtp})`
        : res.message;
      forgotInfo.classList.add('show');
    } catch (err) {
      forgotError.textContent = err.message;
      forgotError.classList.add('show');
    }
  });

  document.getElementById('forgotResetForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    forgotError.classList.remove('show');
    forgotInfo.classList.remove('show');
    try {
      const email = document.getElementById('forgotEmail').value.trim();
      const otp = document.getElementById('resetOtp').value.trim();
      const new_password = document.getElementById('resetNewPassword').value;
      await apiRequest('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ email, otp, new_password }),
      });
      forgotModal.classList.remove('show');
      showSuccess('Password reset successfully. You can now sign in.');
    } catch (err) {
      forgotError.textContent = err.message;
      forgotError.classList.add('show');
    }
  });
});
