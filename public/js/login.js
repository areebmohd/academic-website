document.addEventListener('DOMContentLoaded', async () => {
  const loginForm = document.getElementById('loginForm');
  const emailInput = document.getElementById('email');
  const passwordInput = document.getElementById('password');
  const errorBox = document.getElementById('loginError');
  const loginBtn = document.getElementById('loginBtn');
  const demoBox = document.getElementById('demoBox');
  const modeSubtitle = document.getElementById('modeSubtitle');
  const modeButtons = document.querySelectorAll('.mode-btn');

  let selectedMode = 'real';

  // If already logged in, redirect straight to dashboard
  try {
    const meRes = await fetch('/api/auth/me');
    if (meRes.ok) {
      window.location.href = '/dashboard.html';
      return;
    }
  } catch {
    // Ignore network check error on initial load
  }

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.add('show');
  }

  function clearError() {
    errorBox.textContent = '';
    errorBox.classList.remove('show');
  }

  async function refreshSchoolBranding(mode) {
    try {
      const res = await fetch(`/api/school?mode=${encodeURIComponent(mode)}`);
      if (!res.ok) return;
      const { school } = await res.json();
      if (!school) return;

      document.title = `${school.school_name} — Sign In`;
      document.getElementById('heroLogo').textContent = school.short_code || 'SC';
      document.getElementById('heroSchoolName').textContent = school.school_name;
      if (school.academic_session) {
        document.getElementById('heroSession').textContent = school.academic_session;
      }
      const footerParts = [school.school_name, school.tagline].filter(Boolean);
      document.getElementById('heroFooter').textContent = footerParts.join(' • ');
    } catch {
      // Ignore branding fetch error
    }
  }

  function setMode(mode) {
    selectedMode = mode === 'demo' ? 'demo' : 'real';
    modeButtons.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === selectedMode);
    });

    if (selectedMode === 'demo') {
      demoBox.style.display = 'block';
      modeSubtitle.textContent = 'Testing in Demo Sandbox (separate demo database)';
    } else {
      demoBox.style.display = 'none';
      modeSubtitle.textContent = 'Sign in to your live school account (real database)';
      emailInput.value = '';
      passwordInput.value = '';
    }
    refreshSchoolBranding(selectedMode);
    clearError();
  }

  refreshSchoolBranding(selectedMode);

  modeButtons.forEach((btn) => {
    btn.addEventListener('click', () => setMode(btn.dataset.mode));
  });

  document.querySelectorAll('.demo-buttons button').forEach((btn) => {
    btn.addEventListener('click', () => {
      emailInput.value = btn.dataset.email;
      passwordInput.value = btn.dataset.pass;
      clearError();
    });
  });

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearError();

    loginBtn.disabled = true;
    loginBtn.textContent = 'Signing in...';

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: emailInput.value.trim(),
          password: passwordInput.value,
          mode: selectedMode,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        showError(data.error || 'Login failed');
        return;
      }

      window.location.href = '/dashboard.html';
    } catch {
      showError('Unable to reach server. Make sure Node.js server is running.');
    } finally {
      loginBtn.disabled = false;
      loginBtn.textContent = 'Sign In to School Portal';
    }
  });
});
