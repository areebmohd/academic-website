# Multi-Institute Academic Management Platform

A single, configurable Node.js codebase that runs as a **School**, **Tuition / Coaching**, or **College** portal—controlled entirely by `institute.config.json`, database `settings`, and module feature flags.

---

## Quick Start (Local Development)

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment (Optional for Local Dev)
Copy `.env.example` to `.env` if you want custom values. By default, local dev uses **SQLite** (`db/platform.sqlite`), local `./uploads/`, and console email/OTP previews:
```bash
cp .env.example .env
```

### 3. Run Database Migrations
```bash
npm run migrate
```

### 4. Option A — First-Run Setup Wizard (Clean Start)
Start the server and open `http://localhost:3000`:
```bash
npm start
```
You will be guided through the **First-Run Setup Wizard** to choose your institute type (`school`, `tuition`, or `college`), customize labels, toggle modules, upload logo/signature, and create the first Admin account. Once completed, the setup wizard locks permanently.

### 4. Option B — Seed Demo Data for a Preset
Before starting the server on a fresh database, you can seed a complete demo dataset (2 admins, 4 teachers, 10 students) for any preset:
```bash
npm run seed:school    # OR: npm run seed:tuition  |  npm run seed:college
npm start
```
Default seeded accounts (password: `Password123`):
- **Admin:** `admin@school.edu, admin2@school.edu` (or `@tuition.edu` / `@college.edu`)
- **Teachers:** `teacher@school.edu`, `teacher2@school.edu, teacher3@school.edu, teacher4@school.edu`
- **Students:** `student@school.edu` through `student10@school.edu`

---

## Key Features
- **Config & Feature Flags:** Presets for School (`Class` / `Section`), Tuition (`Batch` / `Timing`), and College (`Semester` / `Course` / `CGPA`). Disabled modules disappear from the sidebar and return `404` on API routes.
- **Central RBAC & Multi-Role Auth:** Email or phone login, OTP password reset, change password, logout all sessions, account enable/disable, soft-delete/restore, CSRF protection, Zod validation, and login/OTP rate limiting.
- **Groups, Subjects & Timetable:** Create/archive groups, link subjects, assign teachers, single & bulk CSV student enrollment, promote/transfer students, profile & document uploads.
- **Attendance & Notices:** Daily or subject-wise bulk attendance (`present`, `absent`, `late`, `leave`), percentage reports with low-attendance alerts, targeted notices with read/unread tracking and attachments.
- **Assignments, Quizzes & Results:** Assignment submissions & grading, MCQ auto-scoring quizzes with configurable result-release time, exams, CSV marks import, automatic grading/CGPA, tie-handled rank lists, and PDF Result Cards.
- **Fees & PDF Receipts:** Fee structures, student/group assignments with discounts, payment recording (`cash`, `upi`, `bank_transfer`, `online`), PDF receipts, and defaulter reports/reminders.
- **Certificates & QR Verification:** Pre-designed template image upload with exact `(x, y)` coordinate placement, eligibility checks, teacher request → admin approve, bulk PDF generation (100+ certificates), QR codes linking to public `/verify/:certId`, and re-issue audit.
- **Reports, Audit & Backup:** Live role-scoped dashboard metrics, CSV/PDF exports, activity audit logs, and a JSON data export via the dashboard and native recovery snapshots via npm run backup. See the deployment guide.

---

## Running Automated Tests
```bash
npm test
```
Tests cover RBAC permission rules, config & presets, feature flag `404` blocking, setup wizard lock, auth/OTP/logout-all, teacher group isolation, student isolation, fee & grade calculations, quiz auto-scoring, certificate eligibility, bulk PDFs, QR verification, and reporting/backups.

---

## Production Deployment & Updates
See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for:
- **Docker Compose** (`Dockerfile` + `docker-compose.yml` with PostgreSQL)
- **VPS Deployment** (PostgreSQL + PM2 + Nginx + Let's Encrypt SSL)
- **Backup and Update Procedure**

---

## Architectural Decisions & Defaults
- **UI Language & Theme:** Kept English-only and Light theme per client instruction.
- **Frontend:** Kept a clean HTML/CSS/Vanilla JS SPA (no build step required) + standalone `/verify/:certId` page.
- **ORM & Migrations:** Sequelize with a custom `SequelizeMeta` migration runner (`src/db/migrate.js`) supporting both SQLite (local) and PostgreSQL (production) with zero raw SQL differences.
- **PDF Engine:** PDFKit + `qrcode` for lightweight, fast server-side PDFs without Chromium overhead.
