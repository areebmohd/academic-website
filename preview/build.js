const fs = require('node:fs');
const path = require('node:path');

// The existing Render rewrites handle API, health, upload and verification requests.
// Publish only the demo UI. Never publish setup or server files.
const out = path.join(__dirname, 'dist');
const source = path.join(__dirname, '..', 'public');
fs.mkdirSync(path.join(out, 'js'), { recursive: true });
for (const dir of ['css', 'fonts', 'images']) {
  fs.cpSync(path.join(source, dir), path.join(out, dir), { recursive: true });
}
for (const file of ['index.html', 'dashboard.html', 'js/api.js', 'js/login.js',
  'js/edit.js', 'js/manual.js', 'js/app.js']) {
  fs.copyFileSync(path.join(source, file), path.join(out, file));
}
fs.copyFileSync(path.join(source, 'index.html'), path.join(out, 'signin.html'));
