const { AsyncLocalStorage } = require('node:async_hooks');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const bcrypt = require('bcryptjs');
const { Sequelize } = require('sequelize');
const { sendError } = require('./utils/errors');

const scope = new AsyncLocalStorage();
const currentDemo = () => scope.getStore();
const open = storage => new Sequelize({ dialect: 'sqlite', storage, logging: false });

async function createVisitorDemos(root, sequelize) {
  // Snapshot before the server accepts traffic. Never copy live sessions or private edits.
  const template = path.join(root, 'sample.sqlite');
  await sequelize.query('VACUUM INTO :file', { replacements: { file: template } });
  const sample = open(template);
  const roles = ['admin', 'teacher', 'student'];
  const emails = roles.map(role => role + '@tuition.edu');
  const password = 'ApexDemo2026';
  await sample.query("UPDATE users SET password_hash = ''");
  await sample.query('UPDATE users SET password_hash = :hash WHERE email IN (:emails)', {
    replacements: { hash: await bcrypt.hash(password, 10), emails },
  });
  await sample.close();

  // Models share their definitions, but queries and transactions use the active copy.
  // Session persistence uses an independent connection to the original session table.
  const original = sequelize.connectionManager;
  Object.defineProperty(sequelize, 'connectionManager', {
    get: () => currentDemo()?.db.connectionManager || original,
  });
  const visitors = new Map();
  function allocate() {
    const id = randomUUID();
    const dir = path.join(root, id);
    fs.mkdirSync(dir);
    const file = path.join(dir, 'sample.sqlite');
    fs.copyFileSync(template, file);
    const demo = { id, dir, db: open(file), active: 0, lastUsed: Date.now() };
    visitors.set(id, demo);
    return demo;
  }
  setInterval(() => {
    for (const demo of visitors.values()) {
      if (demo.active || Date.now() - demo.lastUsed < 60 * 60 * 1000) continue;
      visitors.delete(demo.id);
      demo.db.close().then(() => fs.promises.rm(demo.dir, { recursive: true, force: true }))
        .catch(() => console.warn('Could not clean up an expired visitor demo'));
    }
  }, 60000).unref();

  function run(demo, res, next) {
    demo.active++;
    res.once('close', () => { demo.active--; demo.lastUsed = Date.now(); });
    scope.run(demo, next);
  }
  return {
    sessionDb: open(process.env.DB_STORAGE),
    resume(req, res, next) {
      if (!req.session.demoId) return next();
      const demo = visitors.get(req.session.demoId);
      if (!demo) {
        req.session.destroy(() => {});
        return sendError(res, 401, 'DEMO_EXPIRED', 'Demo expired. Please sign in again.');
      }
      run(demo, res, next);
    },
    login(req, res, next) {
      const { identifier, email, password: entered } = req.validatedBody;
      if (currentDemo() || entered !== password || !emails.includes((identifier || email).toLowerCase())) return next();
      const cookie = req.headers.cookie?.match(/(?:^|;\s*)__Host-preview=([a-f0-9-]{36})(?:;|$)/);
      let demo = visitors.get(cookie?.[1]);
      if (!demo) {
        if (visitors.size >= 40) return sendError(res, 503, 'BUSY', 'All demo spaces are busy. Please try later.');
        demo = allocate();
      }
      res.cookie('__Host-preview', demo.id, { httpOnly: true, secure: true, sameSite: 'lax', path: '/' });
      run(demo, res, next);
    },
  };
}

module.exports = { createVisitorDemos, currentDemo };
