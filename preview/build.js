const fs = require('node:fs');
const path = require('node:path');
const out = path.join(__dirname, 'dist');
const login = fs.readFileSync('public/index.html', 'utf8');
const header = login.split('<div class="auth-card">')[0];
const panel = fs.readFileSync(path.join(__dirname, 'panel.html'), 'utf8');

// Serve the dashboard and sign-in assets locally. Only dynamic requests use Render rewrites.
const host = process.env.RENDER_EXTERNAL_HOSTNAME;
if (host && host !== 'demo-academic-portal.onrender.com') {
  // Older shared links still point visitors at the canonical public site.
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'index.html'), '<!doctype html><meta http-equiv="refresh" content="0;url=https://demo-academic-portal.onrender.com/"><a href="https://demo-academic-portal.onrender.com/">Open portal</a>');
  process.exit(0);
}
fs.cpSync('public', out, { recursive: true });
fs.writeFileSync(path.join(out, 'signin.html'), login);
fs.writeFileSync(path.join(out, 'index.html'), header + panel);
