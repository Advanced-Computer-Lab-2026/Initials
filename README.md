# University Schedule Management System

**University:** German University in Cairo (GUC)
**Course:** Advanced Computer Lab (CSEN 704 / DMET 706)
**Team:** Initials
**Submission:** Sprint 2 — November 2026
**GitHub:** [Advanced-Computer-Lab-2026/Initials](https://github.com/Advanced-Computer-Lab-2026/Initials)
**Final Branch:** `Financial-records-dashboard`

A web application that helps GUC students and staff manage schedules, academic advising, course requests, and payments in one place.

## Team Members

- **61-1681** — Jana Medhat Dogheim
- **61-4845** — Mohamed Ahmed Dewan
- **61-30120** — Omar Mohamed Badie
- **61-4411** — Mariam Ahmed Eltahan
- **61-4068** — Sama Tamer Maged
- **61-15919** — Razan Mohamed Ismail
- **61-29513** — Jana Shady Beshry
- **61-13069** — Adham Mohamed El Hagrasy
- **62-41089** — Ali Osman
- **61-10959** — Mohamed Sayed

## Contents

1. [Motivation](#1-motivation)
2. [Build Status](#2-build-status)
3. [Code Style](#3-code-style)
4. [Screenshots](#4-screenshots)
5. [Technologies and Frameworks](#5-technologies-and-frameworks)
6. [Features](#6-features)
7. [Code Examples](#7-code-examples)
8. [Installation](#8-installation)
9. [API References](#9-api-references)
10. [Tests](#10-tests)
11. [Contribute](#11-contribute)
12. [Credits](#12-credits)
13. [License](#13-license)

## 1. Motivation

Managing schedules at university can be difficult, especially when students need academic advising, schedule changes, course approvals, or extra credit hours.

This project brings these tasks together in one system. Students can view their schedules and requests, while Advisors, Coordinators, and Administrators can manage academic processes more easily.

The goal is to save time, reduce errors, and make each student's progress easier to follow.

## 2. Build Status

The project includes the integrated Sprint 1 and Sprint 2 implementation.

The following results were reported from local checks on **November 27, 2026**, using Node.js 22.17.0.

- **Frontend production build:** Passed
- **Backend tests:** 405 passed, 0 failed, 2 skipped (407 total)
- **Frontend tests:** 43 passed, 0 failed
- **Frontend lint:** 61 warnings
- **Browser checks:** Login and selected Administrator, Coordinator, and student pages opened successfully.

### Known Issues and Limitations

- **Code quality:** Some frontend lint warnings remain, but the production build completes successfully.
- **Database testing:** Two optional tests requiring real MongoDB transactions were skipped. Other automated tests passed.
- **External services:** Gmail, Stripe sandbox, and Google Calendar require valid credentials and configuration. Their complete live workflows have not been verified in the reported testing run.
- **Academic data:** Eligibility calculations and schedule creation require complete and correct student and course records.
- **Course offerings:** Duplicated offerings may contain scheduling conflicts that must be resolved before publication.
- **Deployment:** The application is configured for local development. Production deployment requires additional setup.



## 3. Code Style

The project separates the React frontend from the Node.js/Express backend.

The backend is organized into routes, controllers, services, middleware, and models. The frontend uses reusable components and feature folders.

The following naming conventions are used:

- **camelCase:** Used for variables and functions, such as `studentId` and `calculateAllowance`.
- **PascalCase:** Used for React components and models, such as `StudentDetails` and `CourseOffering`.
- **UPPERCASE:** Used for constants, such as `PROBATION_GPA`.
- **Hyphenated names:** Used for CSS classes, such as `profile-account-details`.

We follow the existing style of each file when making changes. Comments explain important academic rules and scheduling operations.

Oxlint is used to check frontend code.


## 4. Screenshots

The following screenshots show the main pages and features of our system.

### Login Page

Users can log in using their GUC email and password.

![Login Page](docs/screenshots/01-login.png)

### Coordinator Dashboard

Coordinators can view and manage student requests and academic activities.

![Coordinator Dashboard](docs/screenshots/02-coordinator-home.png)

### Student List

Coordinators can search for students and view their information.

![Student List](docs/screenshots/03-student-list.png)

### Advising Schedule

Advisors can create and manage schedules for advising students.

![Advising Schedule](docs/screenshots/04-build-schedule.png)

### Groups and Tutorials

Coordinators can manage lecture groups and tutorial schedules.

![Groups and Tutorials](docs/screenshots/05-groups-and-tutorials.png)

### Course Offerings

Administrators can manage courses, available slots, and course offerings.

![Course Offerings](docs/screenshots/06-course-offerings.png)

### Academic Records

Students can view their completed courses, grades, and academic history.

![Academic Records](docs/screenshots/07-academic-records.png)


## 5. Technologies and Frameworks

The application uses the **MERN stack**, which consists of MongoDB, Express.js, React, and Node.js.

The following technologies are used:

- **MongoDB Atlas:** Stores university data in the database.
- **Mongoose:** Defines database models and validates data.
- **Express.js:** Handles backend API requests.
- **Node.js:** Runs the backend server.
- **React:** Builds the user interface.
- **React Router:** Handles navigation between pages.
- **Vite:** Runs the frontend development server and creates production builds.
- **Tailwind CSS and custom CSS:** Style the application.
- **JWT and bcrypt:** Handle authentication and password security.
- **Nodemailer:** Sends email notifications.
- **Google Calendar API:** Synchronizes student schedules with Google Calendar.
- **Stripe sandbox:** Provides test payment functionality.
- **PDFKit and jsPDF:** Generate PDF documents.
- **Git and GitHub:** Support teamwork and version control.
- **Node.js test runner:** Runs automated tests.
- **Oxlint:** Checks frontend code.

### Project Structure

```text
Initials/
  client/
    src/components/   Reusable components
    src/features/     Scheduling and academic features
    src/pages/        User pages
    tests/            Frontend tests

  server/
    models/           MongoDB models
    routes/           API routes
    controllers/      Request handlers
    services/         Business rules
    middleware/       Authentication and permissions
    tests/            Backend tests

  shared/             Shared academic options
  docs/screenshots/   README screenshots
```

## 6. Features

### Accounts and Administrators

- GUC email login and password reset.
- User profiles and role-based access.
- Account activation and deactivation.
- Academic term and course management.
- Course offerings, teaching groups, rooms, and capacities.
- Course offering duplication, validation, and publication.

### Advisors and Coordinators

- Search and filter advising students.
- View academic records and advising information.
- Calculate credit-hour allowances and bachelor-project eligibility.
- Create and edit advising schedule drafts.
- Select courses and assign lecture, tutorial, and lab slots.
- Check timetable clashes and remaining capacity.
- Validate schedules before processing.
- Release schedules for student review.
- Process and reopen schedules.
- Review mandatory-course removal, extra-hours, graduation-plan, and exit-exam requests.

### Normal Students

- View weekly schedules and registered courses.
- View registered credit hours.
- Compare eligible schedule groups.
- Submit, complete, and withdraw schedule swap requests.
- View swap request statuses.

### Advising Students

- View academic history and download transcripts.
- Submit scheduling preferences.
- Review advising schedules.
- Submit slot-change requests.
- View request statuses.
- View accepted graduation plans.
- View wallet balances and payment history.

### Other Features

- Bachelor-project eligibility checks.
- Extra credit-hour requests and approvals.
- Wallet payments and Stripe sandbox checkout.
- Payment deferment, receipts, refunds, and financial records.
- Notifications and advising reminders.
- Academic probation warning emails.
- Google Calendar synchronization.
- Pending-work dashboards and schedule activity history.

## 7. Code Examples

The following five examples demonstrate functions used in the project.

### Example 1 — Check GUC Email Format

This function checks whether an email follows the accepted GUC email format.

Source: [emailRules.js](server/utils/emailRules.js)

```javascript
function isGucEmail(email) {
  if (typeof email !== 'string') {
    return false;
  }
  return GUC_EMAIL_PATTERN.test(email.trim());
}
```

### Example 2 — Calculate Credit-Hour Allowance

This function calculates standard credit hours and applies the probation reduction when necessary.

Source: [advisingEligibility.js](server/services/advisingEligibility.js)

```javascript
function calculateAllowance(student) {
  const semester = student.currentSemester
  let standardHours = null

  if (Number.isInteger(semester)) {
    if (semester >= 8) standardHours = 24
    else if (semester === 7) standardHours = 28
    else if (semester >= 5) standardHours = 30
    else if (semester >= 3) standardHours = 34
  }

  const validGpa = Number.isFinite(student.gpa) &&
    student.gpa >= 0.7 && student.gpa <= 5

  let probation = null
  let increaseAllowed = null
  let allowedHours = null
  let explanation = 'Standard semester allowance.'

  if (validGpa) {
    probation = student.gpa >= PROBATION_GPA
    increaseAllowed = !probation
  }

  if (standardHours === null) {
    explanation = 'No allowance is specified for this semester.'
  } else if (!validGpa) {
    explanation = 'A valid GPA is required to calculate the allowance.'
  } else if (probation) {
    allowedHours = Math.ceil(standardHours * 0.75)
    explanation = 'Probation: 25% reduction, rounded up. No increase is allowed.'
  } else {
    allowedHours = standardHours
  }

  return {
    standardHours,
    probation,
    allowedHours,
    increaseAllowed,
    explanation
  }
}
```

### Example 3 — Get Workflow Status

This function determines a student's workflow status using the latest completed action.

Source: [workflowStatus.js](server/services/workflowStatus.js)

```javascript
function getWorkflowState(studentType, latestAction) {
  const workflow = WORKFLOWS[studentType];
  return workflow.actions[latestAction] || workflow.initial;
}
```

### Example 4 — Detect Overlapping Slots

This function finds two sessions with overlapping times on the same day.

Source: [groupRules.js](server/utils/groupRules.js)

```javascript
function findOverlap(slots) {
  for (let i = 0; i < slots.length; i++) {
    for (let j = i + 1; j < slots.length; j++) {
      const first = slots[i];
      const second = slots[j];

      if (
        first.day === second.day &&
        toMinutes(first.startTime) < toMinutes(second.endTime) &&
        toMinutes(second.startTime) < toMinutes(first.endTime)
      ) {
        return [first, second];
      }
    }
  }

  return null;
}
```

### Example 5 — Find Lecture Group for a Tutorial

This function determines which lecture group a tutorial belongs to.

Source: [groupRules.js](server/utils/groupRules.js)

```javascript
function groupForTutorial(tutorialNumber) {
  return Math.ceil(tutorialNumber / TUTORIALS_PER_GROUP);
}
```

## 8. Installation

### Prerequisites

Install the following:

- Node.js 22.12 or later
- npm
- Git
- A web browser
- Access to MongoDB Atlas or another transaction-capable MongoDB setup

Additional credentials are required for Gmail, Stripe sandbox, and Google Calendar features.

### Step 1 — Clone the Repository

Open a terminal and run:

```bash
git clone https://github.com/Advanced-Computer-Lab-2026/Initials.git
cd Initials
git switch Financial-records-dashboard
```

The `Financial-records-dashboard` branch contains the version prepared for Sprint 2 evaluation.

### Step 2 — Install Dependencies

Run the following commands from the project root:

```bash
npm --prefix server ci
npm --prefix client ci
```

### Step 3 — Configure Environment Variables

Create a `.env` file inside the `server` folder.

```dotenv
MONGODB_URI="mongodb+srv://samatamermaged_db_user:mPfx2NOvRnCkhjh4@cluster0.wgsc85h.mongodb.net/test?retryWrites=true&w=majority"
PORT=5000
JWT_SECRET=2a994d3380bc58820641a6d674c2fa1717155f33b31da024f43521415fe8993a
EMAIL_USER=samatamermaged@gmail.com
EMAIL_APP_PASSWORD=fzds idcx ywjj gocb
STRIPE_SECRET_KEY=rkcs_test_51UgPksRQDDbHivAwrNpoxX10GKSK097Kl2BNbyvqyOu5JENRdQUEY3YiU2iq9QI7GnnP8ZlEPBGphhCnaU7BG700QVFTnutD
STRIPE_WEBHOOK_SECRET=whsec_NyXXNxphVO6j5jLX4fHdPuHBir2uxbGN
PAYMENTS_RETURN_ORIGIN=http://localhost:3000
GOOGLE_CLIENT_ID=164224384031-vpgqqn3co6jbcts9upe9u4lusq2bd9hi.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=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
GOOGLE_REDIRECT_URI=http://localhost:5000/api/calendar/callback
CLIENT_URL=http://localhost:3000
PROBATION_STARTUP_TEST_EMAIL=jana.dogheim@student.guc.edu.eg

```

### Step 4 — Start the Backend

Open a terminal from the project root:

```bash
cd server
npm run dev
```

### Step 5 — Start the Frontend

Open another terminal from the project root:

```bash
cd client
npm run dev
```

### Step 6 — Open the Application

**Frontend:** [http://localhost:3000](http://localhost:3000)

**Backend API:** [http://localhost:5000/api](http://localhost:5000/api)

### Database Setup

The system uses MongoDB Atlas to store student information, courses, schedules, requests, and payment records.

To run the application, configure the MongoDB connection string in the `server/.env` file.

The team's existing evaluation database contains the academic and scheduling data used for testing.

No additional database seeding is required when using this existing database.

## 9. API References

The backend provides REST APIs for authentication, courses, students, schedules, payments, and other features.

**Base URL:** `http://localhost:5000/api`

Protected endpoints require a JWT:

```http
Authorization: Bearer <token>
```

### Authentication APIs

- **POST `/api/auth/login`** — User login.
- **GET `/api/auth/me`** — View the current user.

### Student and Academic APIs

- **GET `/api/students/search?q=...`** — Search students.
- **GET `/api/courses`** — View courses.
- **GET `/api/academic/students/:studentId/history`** — View academic history.

### Course Offering APIs

- **GET `/api/offerings?term=...`** — View course offerings.
- **POST `/api/offerings/duplicate`** — Duplicate course offerings.

### Advising and Scheduling APIs

- **POST `/api/advising-drafts/:studentId`** — Create an advising draft.
- **GET `/api/advising-drafts/:studentId/validation?termId=...`** — Validate an advising draft.
- **POST `/api/swap-requests`** — Submit a schedule swap request.
- **POST `/api/swap-requests/:id/complete`** — Complete a schedule swap.

### Other APIs

- **GET `/api/extra-hours/financial-records`** — View financial records.
- **POST `/api/graduation-plans`** — Create a graduation plan.
- **GET `/api/notifications`** — View notifications.
- **GET `/api/calendar/auth-url`** — Start Google Calendar authorization.

## 10. Tests

The project uses **Node.js's built-in testing framework (`node:test`)** to test backend and frontend logic.

### Backend Tests

From the project root:

```bash
cd server
npm test
```

### Frontend Tests

From the project root, open another terminal:

```bash
cd client
npm test
npm run lint
npm run build
```

### Reported Test Results

The local test run on November 27, 2026 reported:

- **Backend tests:** 405 passed, 2 skipped, 0 failed.
- **Frontend tests:** 43 passed, 0 failed.
- **Production build:** Passed.
- **Frontend lint:** 61 warnings.

### Examples of Tested Functionality

- **Login and permissions:** Checks that invalid or inactive users are rejected. Reported result: Passed.
- **Probation allowance:** Checks the GPA threshold and credit-hour calculations. Reported result: Passed.
- **Bachelor eligibility:** Checks that missing English/RPW requirements prevent eligibility. Reported result: Passed.
- **Schedule slots:** Checks that timetable clashes and full groups are rejected. Reported result: Passed.
- **Schedule swaps:** Checks that eligible schedules are exchanged correctly in tested scenarios. Reported result: Passed.
- **Course duplication:** Checks conflict detection and draft creation. Reported result: Passed.
- **Extra-hours payments:** Checks payment rules and financial-record access. Reported result: Passed.

### Test Evidence

- [User Management Tests](server/tests/userManagement.test.js)
- [Advising Eligibility Tests](server/tests/advisingEligibility.test.js)
- [Academic Records Tests](server/tests/academic.test.js)
- [Schedule Slot Tests](server/tests/advisingSlots.test.js)
- [Schedule Swap Tests](server/tests/completeScheduleSwap.test.js)

Two optional tests requiring real MongoDB transactions were skipped. Passing simulated tests does not confirm actual third-party payments, email delivery, or calendar authorization.

## 11. Contribute

Team members follow this GitHub workflow:

1. Create a feature branch from the latest integrated code.
2. Implement and test the required feature.
3. Commit changes with a meaningful message.
4. Push the branch to GitHub.
5. Create a Pull Request.
6. Review and resolve conflicts.
7. Merge after approval.

Team members should keep their code organized and avoid uploading unnecessary generated files.

When reporting bugs, include the affected page, user role, steps to reproduce, and expected and actual results.

## 12. Credits

Developed by **Team Initials** for the Advanced Computer Lab course at the German University in Cairo.

The project follows the university's provided requirements and curriculum information.

### Documentation and Resources

- [React](https://react.dev/)
- [Express.js](https://expressjs.com/)
- [MongoDB](https://www.mongodb.com/docs/)
- [Mongoose](https://mongoosejs.com/docs/)
- [Node.js](https://nodejs.org/)
- [React Router](https://reactrouter.com/)
- [Vite](https://vite.dev/)
- [Tailwind CSS](https://tailwindcss.com/docs)
- [Google Calendar API](https://developers.google.com/workspace/calendar/api/)
- [Stripe Documentation](https://docs.stripe.com/testing)

OpenAI Codex was used in assistance of development and verification.

## 13. License

This project was developed by Team Initials for educational purposes as part of the Advanced Computer Lab course at the German University in Cairo.

The project does not have a separate license. The backend package declares the ISC license, while the external libraries and frameworks used in the project follow their own licenses.
