const roleButtons = document.querySelectorAll('[data-role]');
const statusLine = document.getElementById('demoStatus');

// A sleeping Render service can return a temporary gateway or HTML response.
async function waitForServer() {
  const deadline = Date.now() + 90000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch('/healthz', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
      if (response.ok && (await response.json()).ready) return;
    } catch {
      // Only retry the health check, never the login POST.
    }
    await new Promise(resolve => setTimeout(resolve, 3000));
  }
  throw new Error('The demo is taking longer than usual. Please select your role again.');
}

function setBusy(busy) {
  roleButtons.forEach(btn => { btn.disabled = busy; });
  statusLine.classList.toggle('demo-loading', busy);
}

window.addEventListener('pageshow', event => {
  if (event.persisted) {
    setBusy(false);
    statusLine.textContent = '';
  }
});

roleButtons.forEach(button => button.addEventListener('click', async () => {
  setBusy(true);
  statusLine.textContent = 'Opening demo...';
  const timer = setTimeout(() => { statusLine.textContent = 'Starting server...'; }, 800);
  try {
    await waitForServer();
    clearTimeout(timer);
    statusLine.textContent = 'Opening demo...';
    await getCsrfToken(true);
    await apiRequest('/api/auth/login', {
      method: 'POST', body: JSON.stringify({ role: button.dataset.role }),
    });
    window.location.assign('/dashboard.html');
  } catch (error) {
    clearTimeout(timer);
    statusLine.textContent = error.message || 'Please try again.';
    setBusy(false);
  }
}));
