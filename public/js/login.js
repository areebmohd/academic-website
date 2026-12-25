document.addEventListener('DOMContentLoaded', async () => {
  const loginForm = document.getElementById('loginForm');
  const identifierInput = document.getElementById('identifier');
  const passwordInput = document.getElementById('password');
  const errorBox = document.getElementById('loginError');
  const successBox = document.getElementById('loginSuccess');
  const loginBtn = document.getElementById('loginBtn');
  let instituteType = 'tuition';
  enhancePasswordInputs(document.body);

  try {
    const status = await apiRequest('/api/setup/status');
    if (!status.isSetupComplete) {
      window.location.href = '/setup.html';
      return;
    }

    const cfg = status.config;
    if (cfg) {
      instituteType = cfg.instituteType || 'tuition';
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
      const sessionEl = document.getElementById('heroSession');
      if (sessionEl) sessionEl.textContent = `${cfg.labels?.session || 'Session'} ${cfg.academicSession}`;
      document.getElementById('heroFooter').textContent = `${cfg.instituteName} • ${cfg.instituteType === 'tuition' ? 'Coaching' : cfg.instituteType.toUpperCase()} Portal`;
      const gPlural = (cfg.labels?.groupPlural || 'groups').toLowerCase();
      document.getElementById('heroDesc').textContent = `Sign in to access your ${gPlural}, live timetable, attendance, fee receipts, exam results, and academic records.`;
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

  const roles = document.querySelectorAll('.demo-role-btn');
  function markRole(selected) {
    roles.forEach(btn => btn.setAttribute('aria-pressed', String(btn === selected)));
  }
  identifierInput.addEventListener('input', () => markRole(null));
  roles.forEach((btn) => {
    btn.addEventListener('click', () => {
      markRole(btn);
      const role = btn.dataset.demoRole;
      identifierInput.value = `${role}@${instituteType}.edu`;
      passwordInput.type = 'password';
      passwordInput.value = 'ApexDemo2026';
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

  // Forgot password modal (2-step)
  const forgotModal = document.getElementById('forgotModal');
  const forgotError = document.getElementById('forgotError');
  const forgotInfo = document.getElementById('forgotInfo');
  const forgotRequestForm = document.getElementById('forgotRequestForm');
  const forgotResetForm = document.getElementById('forgotResetForm');
  const forgotModalTitle = forgotModal?.querySelector('.modal-header h3');

  const resetForgotToStep1 = () => {
    forgotError.classList.remove('show');
    forgotInfo.classList.remove('show');
    if (forgotModalTitle) forgotModalTitle.textContent = 'Forgot Password';
    if (forgotRequestForm) {
      forgotRequestForm.style.display = 'block';
      forgotRequestForm.reset();
    }
    if (forgotResetForm) {
      forgotResetForm.style.display = 'none';
      forgotResetForm.reset();
    }
  };

  document.getElementById('forgotBtn').addEventListener('click', () => {
    resetForgotToStep1();
    forgotModal.classList.add('show');
  });

  document.getElementById('closeForgotModal').addEventListener('click', () => {
    forgotModal.classList.remove('show');
  });
  document.getElementById('cancelForgotStep1')?.addEventListener('click', () => {
    forgotModal.classList.remove('show');
  });
  document.getElementById('cancelForgotStep2')?.addEventListener('click', () => {
    forgotModal.classList.remove('show');
  });

  forgotRequestForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    forgotError.classList.remove('show');
    forgotInfo.classList.remove('show');
    const sendBtn = document.getElementById('sendOtpBtn');
    if (sendBtn) { sendBtn.disabled = true; sendBtn.textContent = 'Sending...'; }
    try {
      const email = document.getElementById('forgotEmail').value.trim();
      await apiRequest('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      if (forgotModalTitle) forgotModalTitle.textContent = 'Enter OTP & New Password';
      forgotRequestForm.style.display = 'none';
      forgotResetForm.style.display = 'block';
    } catch (err) {
      forgotError.textContent = err.message;
      forgotError.classList.add('show');
    } finally {
      if (sendBtn) { sendBtn.disabled = false; sendBtn.textContent = 'Send OTP'; }
    }
  });

  forgotResetForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    forgotError.classList.remove('show');
    forgotInfo.classList.remove('show');
    try {
      const email = document.getElementById('forgotEmail').value.trim();
      const otp = document.getElementById('resetOtp').value.trim();
      const new_password = document.getElementById('resetNewPassword').value;
      const confirm_password = document.getElementById('resetConfirmPassword').value;
      if (new_password !== confirm_password) {
        forgotError.textContent = 'New password and confirm password do not match.';
        forgotError.classList.add('show');
        return;
      }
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
