const express = require('express');
const bcrypt = require('bcryptjs');
const { getDb } = require('../db/database');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

/**
 * POST /api/auth/login
 * Authenticate a user in either 'real' (academic.db) or 'demo' (demo.db) mode.
 */
router.post('/login', (req, res) => {
  const { email, password, mode } = req.body || {};
  const activeMode = mode === 'demo' ? 'demo' : 'real';

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  const activeDb = getDb(activeMode);
  const normalizedEmail = String(email).trim().toLowerCase();
  const user = activeDb.prepare(`
    SELECT id, name, email, password_hash, role, department_or_class, roll_or_emp_id
    FROM users
    WHERE LOWER(email) = ?
  `).get(normalizedEmail);

  if (!user || !bcrypt.compareSync(String(password), user.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  const safeUser = {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    department_or_class: user.department_or_class,
    roll_or_emp_id: user.roll_or_emp_id,
  };

  req.session.mode = activeMode;
  req.session.user = safeUser;
  return res.json({ user: safeUser, mode: activeMode });
});

/**
 * POST /api/auth/logout
 */
router.post('/logout', (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      return res.status(500).json({ error: 'Failed to log out' });
    }
    res.clearCookie('connect.sid');
    return res.json({ message: 'Logged out successfully' });
  });
});

/**
 * GET /api/auth/me
 */
router.get('/me', requireAuth, (req, res) => {
  const activeMode = req.session.mode === 'demo' ? 'demo' : 'real';
  const activeDb = getDb(activeMode);

  const user = activeDb.prepare(`
    SELECT id, name, email, role, department_or_class, roll_or_emp_id, created_at
    FROM users
    WHERE id = ?
  `).get(req.session.user.id);

  if (!user) {
    req.session.destroy(() => {});
    return res.status(401).json({ error: 'Session user no longer exists' });
  }

  req.session.user = {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    department_or_class: user.department_or_class,
    roll_or_emp_id: user.roll_or_emp_id,
  };

  return res.json({ user, mode: activeMode });
});

module.exports = router;
