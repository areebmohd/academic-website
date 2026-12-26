const roleButtons = document.querySelectorAll('[data-role]');
const statusLine = document.getElementById('demoStatus');
roleButtons.forEach(button => button.addEventListener('click', async () => {
  roleButtons.forEach(btn => { btn.disabled = true; });
  statusLine.textContent = 'Opening demo...';
  try {
    await apiRequest('/api/auth/login', {
      method: 'POST', body: JSON.stringify({ role: button.dataset.role }),
    });
    window.location.assign('/dashboard.html');
  } catch (error) {
    statusLine.textContent = error.message || 'Please try again.';
    roleButtons.forEach(btn => { btn.disabled = false; });
  }
}));
