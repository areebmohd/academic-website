const path = require('path');
const express = require('express');
const session = require('express-session');
const { getDb, initializeDatabase } = require('./db/database');

const authRoutes = require('./routes/auth');
const studentRoutes = require('./routes/student');
const teacherRoutes = require('./routes/teacher');
const adminRoutes = require('./routes/admin');

const app = express();
const PORT = process.env.PORT || 3000;

// Initialize SQLite tables and seed demo data if empty
initializeDatabase();

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(
  session({
    secret: process.env.SESSION_SECRET || 'academic-portal-dev-secret-key',
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 1000 * 60 * 60 * 8, // 8 hours
    },
  })
);

app.use((req, res, next) => {
  req.db = getDb(req.session?.mode);
  next();
});

// Serve static frontend files
app.use(express.static(path.join(__dirname, 'public')));

// Public school info for login page & logged-in dashboards
app.get('/api/school', (req, res) => {
  const mode = req.query.mode === 'demo' || req.session?.mode === 'demo' ? 'demo' : 'real';
  const activeDb = getDb(mode);
  const school = activeDb.prepare('SELECT * FROM school_settings WHERE id = 1').get();
  return res.json({ school });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/student', studentRoutes);
app.use('/api/teacher', teacherRoutes);
app.use('/api/admin', adminRoutes);

app.listen(PORT, () => {
  console.log(`School Portal server running at http://localhost:${PORT} (Real: db/academic.db | Demo: db/demo.db)`);
});
