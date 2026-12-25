const fs = require('node:fs');
const path = require('node:path');
const portal = new URL(process.env.PORTAL_URL);
if (portal.origin !== 'https://academic-website-demo-11b0.onrender.com') throw new Error('Unexpected demo portal URL');
const out = path.join(__dirname, 'dist');
const login = fs.readFileSync('public/index.html', 'utf8');
const header = login.split('<div class="auth-card">')[0];
const panel = fs.readFileSync(path.join(__dirname, 'panel.html'), 'utf8');

// The branded page wakes the service. Keep API calls on the faster direct origin.
const host = process.env.RENDER_EXTERNAL_HOSTNAME;
if (host && host !== 'demo-academic-portal.onrender.com') {
  // Older shared links still point visitors at the canonical public site.
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'index.html'), '<!doctype html><meta http-equiv="refresh" content="0;url=https://demo-academic-portal.onrender.com/"><a href="https://demo-academic-portal.onrender.com/">Open portal</a>');
  process.exit(0);
}
for (const dir of ['css', 'fonts', 'images']) {
  fs.cpSync(path.join('public', dir), path.join(out, dir), { recursive: true });
}
fs.writeFileSync(path.join(out, 'index.html'), header + panel.replaceAll('PORTAL_ORIGIN', portal.origin));
for (const page of ['signin.html', 'dashboard.html']) {
  const url = portal.origin + (page === 'dashboard.html' ? '/dashboard.html' : '/');
  fs.writeFileSync(path.join(out, page), '<!doctype html><meta http-equiv="refresh" content="0;url=' + url + '"><a href="' + url + '">Open portal</a>');
}
