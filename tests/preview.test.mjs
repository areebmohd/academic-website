import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('publishes a role picker and dashboard with all scripts on the same site', () => {
  execFileSync(process.execPath, ['preview/build.js']);
  const read = name => readFileSync('preview/dist/' + name, 'utf8');
  const home = read('index.html');
  expect(read('signin.html')).toBe(home);
  expect(home).not.toMatch(/<input\b|onrender\.com/i);
  expect([...home.matchAll(/data-role="(\w+)"/g)].map(match => match[1]))
    .toEqual(['admin', 'teacher', 'student']);
  const dashboard = read('dashboard.html');
  expect(dashboard).toContain('id="viewContainer"');
  for (const [, src] of (home + dashboard).matchAll(/<script src="([^"]+)"/g)) {
    expect(src).toMatch(/^\/js\//);
    expect(read(src.slice(1).split('?')[0]).length).toBeGreaterThan(0);
  }
});
