const fs = require('node:fs');
const path = require('node:path');
const portal = new URL(process.env.PORTAL_URL);
if (portal.origin !== 'https://academic-website-demo-11b0.onrender.com') throw new Error('Unexpected demo portal URL');
const out = path.join(__dirname, 'dist');
const login = fs.readFileSync('public/index.html', 'utf8');
const header = login.split('<div class="auth-card">')[0];
const panel = fs.readFileSync(path.join(__dirname, 'panel.html'), 'utf8');

fs.mkdirSync(out, { recursive: true });
for (const dir of ['css', 'fonts', 'images']) {
  fs.cpSync(path.join('public', dir), path.join(out, dir), { recursive: true });
}
const page = header + panel.replaceAll('PORTAL_ORIGIN', portal.origin);
for (const name of ['index.html', 'signin.html', 'dashboard.html']) {
  fs.writeFileSync(path.join(out, name), page);
}
