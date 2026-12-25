const { execFileSync } = require('node:child_process');

// The published Linux binary requires a newer glibc than Render provides.
if (process.platform === 'linux' && process.env.RENDER === 'true') {
  execFileSync(process.execPath, [process.env.npm_execpath, 'rebuild', 'sqlite3'], {
    env: { ...process.env, npm_config_build_from_source: 'true' },
    stdio: 'inherit',
  });
  require('sqlite3');
}
