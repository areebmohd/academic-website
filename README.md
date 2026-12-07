# School Management Portal

A simple, modern web portal for schools built with **Node.js**, **Express**, **SQLite**, and **HTML/CSS/JavaScript**.  
It supports **3 roles**: **Student**, **Teacher**, and **Admin**, with separate **Real School** and **Demo Sandbox** modes.

---

## How to Run the Site

### 1. Requirements
- [Node.js](https://nodejs.org/) (v22 or newer; tested on Node v24)

### 2. Install Dependencies (First Time Only)
Open a terminal in this project folder and run:
```bash
npm install
```

### 3. Start the Server
```bash
npm start
```
Then open your browser and go to:
**http://localhost:3000**

---

## Real Mode vs. Demo Mode (On the Login Page)

At the top of the sign-in card, you can switch between two completely separate modes:

1. **Real School** (`db/academic.db`)
   - Starts clean with **no demo students or sample data**.
   - **First-Time Admin Login:**
     - **Email:** `admin@school.edu`
     - **Password:** `admin123`
   - Once logged in, go to **Admin Account** to change your school name/details and update your admin email & password.

2. **Demo Sandbox** (`db/demo.db`)
   - Pre-loaded with sample students, teachers, attendance, fees, exams, timetable, homework, and announcements so you can test everything right away.
   - Click the **Student**, **Teacher**, or **Admin** quick-fill buttons on the login screen to try each role:
     - **Student:** `student@academy.edu` / `student123`
     - **Teacher:** `teacher@academy.edu` / `teacher123`
     - **Admin:** `admin@academy.edu` / `admin123`

> Real School data and Demo Sandbox data are stored in two separate database files, so testing in Demo mode never mixes with your real school records.

---

## Features of the Site

### For Students
- **Dashboard Overview:** See attendance percentage, school fees paid vs. pending, upcoming exams, and latest school notices.
- **Timetable:** View weekly class schedule by day and subject.
- **Homework:** Check assigned homework, instructions, and due dates.
- **My Attendance:** View daily subject-wise attendance with search and filters.
- **School Fees:** Check total fees, paid amount, pending balance, and payment status (`Paid`, `Partial`, `Pending`).
- **Exams & Marks:** View upcoming exams, past exam attendance (`Appeared` / `Absent`), and marks.
- **Report Card:** View overall percentage and grade (`A+` to `F`) with a **Print Report Card** button.
- **Announcements:** Read school circulars and notices.

### For Teachers
- **Dashboard Overview:** View student count, attendance entries marked, exam stats, and latest notices.
- **Bulk Class Attendance:** Mark all students **Present** or **Absent** in one click, toggle individual exceptions, and save the whole class at once.
- **Timetable & Homework:** Add class timetable periods and post or delete homework assignments.
- **School Exams & Marks:** Schedule exams and open **Manage Marks** to record which students appeared, their marks, and remarks.
- **Report Cards:** View and print any student's report card.
- **Student & Teacher Info:** Browse the school directory and click **Info** to view full contact and guardian details.
- **Announcements:** Publish notices for students or everyone.

### For Administrators (Admin)
- **School Overview:** Institution-wide summary of total students, teachers, overall attendance %, total fees collected vs. pending, and exams.
- **Students & Staff:** Create Student, Teacher, and additional Admin accounts; view full details (**Info**), update profiles (**Edit**), or remove accounts (**Delete** with confirmation).
- **Attendance, Timetable & Homework:** Bulk mark attendance, manage class timetables, and manage homework.
- **Fees & Payments:** Assign fee items to students and update paid amounts (status updates automatically).
- **Exams & Report Cards:** Schedule school exams and view/print any student's report card.
- **Announcements:** Publish and delete school-wide notices.
- **Admin Account:** Set your custom **School Name**, **Short Code**, **Session**, and **Contact Info** (shown across all pages and accounts), and change your Admin email and password.

### Built-In Extras
- **Mobile Responsive:** Works smoothly on phones, tablets, and desktops with a slide-in navigation menu.
- **Search & Filters:** Quickly search and filter tables by name, subject, role, day, or status.
- **Safe Modals & Confirmations:** Clean popups for viewing details, editing profiles, managing exam marks, and confirming deletions.
