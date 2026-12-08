# Multi-Institute Academic Management Platform — Master Specification

> Saved reference document. Every phase of development follows this specification.

## Goal
Build **ONE codebase** that can be configured and deployed for different institute types: **School**, **Tuition/Coaching**, **College**. Each client gets a separate deployment (own server or own database). The owner configures the institute type and modules during first-run setup. No per-client code forks. All differences come from configuration and feature flags.

## Decisions & Defaults
- **UI Language & Theme:** English-only and Light theme for now (per client instruction; multi-language and dark theme deferred to a future release).
- **Frontend:** Clean HTML/CSS/Vanilla JS SPA + standalone `/verify/:certId` & print/PDF views (preserving the modern responsive sidebar, custom dropdowns, modals, and card layout).
- **Database & ORM:** **Sequelize** with migrations (`npm run migrate`) — **SQLite** for local development (`DB_DIALECT=sqlite`) and **PostgreSQL** for production (`DB_DIALECT=postgres`).
- **PDF & Certificates:** **PDFKit** + **qrcode** — includes the client's coordinate-based certificate template workflow (pre-designed certificate image upload + exact `(x, y)` placement for Certification Title, Student Name, Issue Date, and Signature + bulk generation of 100+ certificates).

## Tech Stack
- **Runtime:** Node.js 20+ (v24), Express
- **Database & ORM:** PostgreSQL (prod) / SQLite (local dev) via Sequelize + custom migration runner
- **Auth & Security:** `bcryptjs`, `express-session` (`httpOnly`, `secure` in prod), CSRF protection, `express-rate-limit`
- **Validation & Logging:** `zod`, `pino`, `pino-http`
- **PDF, QR, Email, Uploads:** `pdfkit`, `qrcode`, `nodemailer`, `multer` (local + S3-compatible option)
- **Tests:** `vitest` + `supertest`

## Configuration System
1. `institute.config.json` + `settings` table in the database.
2. **First-Run Setup Wizard** (runs only when no admin exists; locked permanently afterwards):
   - Institute type: `school` | `tuition` | `college` (loads preset)
   - Institute name, logo, address, phone, email, signature image
   - Editable labels: `group` (Class / Batch / Semester), `section` (Section / Group / Timing), `subject` (Subject / Course), `session` (Academic Session / Batch Session / Academic Year)
   - Grading: `percentage` | `letter` | `cgpa`
   - Academic session (e.g. `2026-27`), working days, holidays
   - Feature flags (modules on/off): `attendance`, `fees`, `results`, `certificates`, `notices`, `assignments`, `quizzes`, `documents`
   - First admin account creation
3. **Feature Flags:** Disabled modules do not show in the UI and return `404` on their API routes.
4. **Zero Hardcoded Labels:** All UI labels come from config.

## Roles & Permissions
- **Admin:** Full access to everything.
- **Teacher:** Only assigned groups/courses and their students.
- **Student:** Only their own data.
- **Multi-role support:** Users can hold multiple roles (e.g., Teacher + Admin) via `user_roles`.
- **Central Permission Map:** `role -> allowed actions`, checked on every route and covered by tests.

## 8-Phase Build Order
- **Phase 1:** Config system, setup wizard, auth (email/phone, OTP reset, change password, logout all), roles, central permission map, CSRF, rate limit, Phase 1 tests
- **Phase 2:** Groups, subjects, teacher assignments, timetable, students, teachers, single & CSV enrollment, promote, transfer, profile & document upload
- **Phase 3:** Attendance (present/absent/late/leave, bulk mark, reports, low attendance alert), notices (targeted, read/unread, attachments)
- **Phase 4:** Assignments & quizzes (MCQ auto-score + short answer), exams, marks (single + CSV), automatic grading/CGPA, result card PDF, rank list
- **Phase 5:** Fees (structures, discounts, payments, PDF receipts, due list & defaulter report)
- **Phase 6:** Certificates (template with background image + exact coordinate placement + logo + signature, eligibility rules, teacher request / admin approve, single & bulk PDF, QR code + public `/verify/:certId`, re-issue audit)
- **Phase 7:** Reports, CSV/PDF export, activity log, soft delete, DB backup dump
- **Phase 8:** Docker (`Dockerfile` + `docker-compose.yml`), `.env.example`, seed scripts (`seed:school`, `seed:tuition`, `seed:college`), VPS deployment guide, update procedure, full README

## Acceptance Criteria
- Same codebase runs as school, tuition, or college only by changing config, with no code change.
- Disabling a module removes it from the menu and blocks its routes (`404`).
- A teacher cannot see a student or group that is not assigned to them.
- A student cannot see another student's marks, fees, or attendance.
- Certificates generate as PDF with a working QR verification link (`/verify/:certId`).
- Setup wizard runs once; after that it is locked.
- App starts with `npm install`, `npm run migrate`, `npm run seed:school` (or `tuition`/`college`), `npm start`.
