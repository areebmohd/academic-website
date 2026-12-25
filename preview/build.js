const fs = require('node:fs');
const path = require('node:path');
const portal = new URL(process.env.PORTAL_URL);
if (portal.protocol !== 'https:' || !/^[a-z0-9-]+\.onrender\.com$/.test(portal.hostname)) {
  throw new Error('Set PORTAL_URL to the HTTPS address of the demo web service');
}
const out = path.join(__dirname, 'dist');
for (const file of ['css/style.css', 'fonts/plus-jakarta-sans-latin-wght-normal.woff2',
  'images/auth-hero-bg.jpg', 'images/campus.svg']) {
  fs.mkdirSync(path.dirname(path.join(out, file)), { recursive: true });
  fs.copyFileSync(path.join('public', file), path.join(out, file));
}
const login = fs.readFileSync('public/index.html', 'utf8');
const header = login.split('<div class="auth-card">')[0];
const panel = fs.readFileSync(path.join(__dirname, 'panel.html'), 'utf8');
fs.writeFileSync(path.join(out, 'index.html'), header + panel.replaceAll('PORTAL_ORIGIN', portal.origin));
