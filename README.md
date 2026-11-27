# University Schedule Management System

**German University in Cairo (GUC)**

**Course** Advanced Computer Lab

**Team** Initials

**Submission** Sprint 2, November 2026

**Repository** [Advanced-Computer-Lab-2026/Initials](https://github.com/Advanced-Computer-Lab-2026/Initials)

<!-- TEAM DETAILS: Add each team member's full name, university ID, and contribution here. -->

A university scheduling portal built with MongoDB, Express, React, and Node.js. It supports standard group schedules for Normal students and individual schedules for Advising students, with academic rules, approvals, payments, and a recorded workflow.

## Contents

1. [Motivation](#1-motivation)
2. [Build status](#2-build-status)
3. [Code style](#3-code-style)
4. [Screenshots](#4-screenshots)
5. [Technologies and frameworks](#5-technologies-and-frameworks)
6. [Features](#6-features)
7. [Code examples](#7-code-examples)
8. [Installation](#8-installation)
9. [API references](#9-api-references)
10. [Tests](#10-tests)
11. [Contribute](#11-contribute)
12. [Credits](#12-credits)
13. [License](#13-license)

## 1. Motivation

Students and staff need to coordinate course registration, timetable changes, academic advising, and extra credit hours. Handling those activities through separate messages and spreadsheets makes it difficult to see the current schedule, identify outstanding requirements, or know who needs to act next.

This system brings those activities into one portal. Administrators maintain the academic setup. Coordinators create standard schedules and review requests. Advisors build individual schedules and graduation plans. Students review their records, submit preferences and requests, and follow their progress.

The project applies GUC-specific rules for semester progression, prerequisites, probation allowances, bachelor eligibility, and course-specific extra-hours approval.

## 2. Build status

This repository contains the integrated Sprint 1 and Sprint 2 implementation. The following checks were run on **27 November 2026**, using Node.js **22.17.0**, against the working checkout including its local changes.

| Check | Actual result |
| --- | --- |
| Frontend production build | Completed successfully |
| Backend automated suite | 407 tests, 405 passed, 0 failed, 2 skipped |
| Frontend automated suite | 43 passed, 0 failed |
| Frontend lint | 61 warnings reported |
| Browser smoke checks | Sign-in and authenticated Administrator, Coordinator, and student pages opened for the screenshots below |

### Known issues and limitations

- **Lint warnings remain.** They include React effect/state warnings, recursive loader declarations, and Fast Refresh export warnings.
- **Two real-MongoDB transaction tests were skipped.** They require explicit environment flags and a transaction-capable database. Mocked concurrency/rollback tests passed, but this run does not establish a new real-database concurrency result.
- **External integrations need configuration.** Gmail, Stripe sandbox checkout/webhooks, and Google Calendar OAuth need credentials and network access. This documentation run did not send email, complete a checkout, or authorize a calendar account.
- **Academic data must be complete.** Missing or inconsistent curricula can produce ?Eligibility cannot be determined.? Missing slots and unpublished offerings prevent schedule completion.
- **Duplicated offerings can have clashes.** Copies retain times, rooms, and instructors. Conflicts are displayed on the draft offering and block publication until resolved.
- **The build reports bundle notices.** The build completes, but bundle performance can still be improved.
- **Production hosting needs separate configuration.** The backend does not serve the React build. Hosting needs API routing and an index.html fallback for client-side routes.

<!-- FINAL TESTING: Add any additional bugs found by the team, including affected page, steps, expected behavior, and actual behavior. -->

## 3. Code style

The frontend uses ES modules, JSX, functional React components, and hooks. The backend uses CommonJS, Express routers, and Mongoose models.

| Convention | Examples |
| --- | --- |
| camelCase for functions, variables, and document fields | calculateAllowance, studentId, isPublished |
| PascalCase for React components and models | StudentDetails, StudentSchedule, CourseOffering |
| Uppercase for fixed values | PROBATION_GPA, TUTORIALS_PER_GROUP |
| Hyphenated CSS classes and custom properties | profile-account-details, --accent-soft |
| Backend separation by responsibility | routes, controllers, services, models, middleware |
| Frontend grouping by feature | features/schedule, features/academic, features/student-details |

Formatting varies across merged files. Contributions follow the surrounding file's indentation and semicolon convention. Comments explain academic rules and transaction behavior. **Oxlint** performs frontend static checks.

## 4. Screenshots

These seven screenshots were captured from the running local application on 27 November 2026 using evaluation data. They are stored in the repository so they render on GitHub. Selected terms and sample records can change during testing.

### Sign in

Users authenticate with their GUC email and password.

![GUC Portal sign-in](docs/screenshots/01-login.png)

### Coordinator Home

Pending decisions and links to scheduling, people, and financial records.

![Coordinator Home](docs/screenshots/02-coordinator-home.png)

### Student list

Searchable student records with scheduling workflow information.

![Student list](docs/screenshots/03-student-list.png)

### Build schedule

Credit totals, preferences, courses, sessions, and review controls.

![Advising schedule workspace](docs/screenshots/04-build-schedule.png)

### Groups and tutorials

Shared lectures and tutorial templates for standard schedules.

![Groups and tutorials](docs/screenshots/05-groups-and-tutorials.png)

### Course offerings

Term-specific offerings, publication status, teaching teams, and capacities.

![Administrator offerings](docs/screenshots/06-course-offerings.png)

### Academic records

Completed courses, remaining requirements, attempts, and yearly transcripts.

![Student academic records](docs/screenshots/07-academic-records.png)

## 5. Technologies and frameworks

The application uses the **MERN stack**. Version families below come from the package declarations. The lockfiles determine exact installed versions.

| Technology | Version family | Purpose |
| --- | --- | --- |
| MongoDB / MongoDB Atlas | Configured database | Academic, scheduling, account, request, and payment documents |
| Mongoose | 9 | Models, validation, sessions, and transactions |
| Express | 5 | REST API and middleware |
| React | 19 | Role-based frontend and reusable components |
| Node.js | 22 used for verification | Server runtime and built-in test runner |
| Vite | 8 | Development server and production build |
| React Router | 7 | Navigation and protected routes |
| Tailwind CSS and custom CSS | Tailwind 4 | Theme, layouts, responsive styling |
| Axios / Fetch | Axios 1 | API communication |
| bcrypt / jsonwebtoken | 6 / 9 | Password hashing and JWT authentication |
| Nodemailer | 10 | Gmail SMTP messages |
| googleapis | 189 | Google Calendar OAuth and events |
| PDFKit / jsPDF / jsPDF-AutoTable | 0.20 / 4 / 5 | Transcripts and schedule PDFs |
| Stripe sandbox REST API | Hosted service | Checkout and payment reconciliation |
| Oxlint | 1 | Frontend static analysis |
| Git / GitHub | Development tools | Branches, reviews, version control |

Stripe requests use server-side Fetch. A Stripe SDK is not installed.

### Project structure

```text
Initials/
  client/
    src/api/          HTTP clients
    src/components/   Shared UI and navigation
    src/context/      Authentication state
    src/features/     Academic records and scheduling
    src/pages/        Role-specific pages
    src/styles/       Themes and layouts
    tests/            Frontend logic tests
  server/
    config/           Database and academic settings
    controllers/      Request handlers
    middleware/       Authentication and role checks
    models/           Mongoose documents
    routes/           API endpoints
    services/         Scheduling and workflow rules
    seed/             Development and evaluation data tools
    tests/            Backend tests
    index.js          Server startup
    src/app.js        Application and route mounts
  shared/             Shared academic options and policies
  docs/screenshots/   README images
```

## 6. Features

### Accounts and access

- GUC email validation, login, JWT authentication, and logout.
- Password reset using an emailed one-time code.
- Role-based pages, profiles, activation, and deactivation.
- Staff roles are administrator, coordinator, ta, and dr. An Advisor is a **ta account with inAdvisingSystem enabled**.
- Students have the student role and either Normal or Advising student type. Teaching directory records are distinct from student records.

### Administrator

- Create/update terms, deadlines, and the current-term selection.
- Manage the catalogue, credit/contact hours, majors, seasons, and prerequisites.
- Import catalogue CSV files and download an import template.
- Create, update, duplicate, delete, publish, and unpublish offerings under their validation rules.
- Manage lecture/tutorial/lab groups, teaching staff, rooms, capacities, and remaining seats.
- View room/instructor conflicts and resolve them before publication.
- Manage accounts and view student profiles, schedules, processing history, and financial records.

### Coordinator and Advisor

- Search/filter advising students by advisor, major, reason, status, and pending request.
- View advising information, academic records, allowance, and bachelor eligibility.
- Display optional student preferences during draft creation.
- Create/save/resume drafts and select mandatory courses before additional courses.
- Calculate eligible courses using completion, prerequisites, progression, season, and publication.
- Assign/change/remove lecture, tutorial, and lab sessions with clash checks and transactional capacity updates.
- Validate required courses/slots, prerequisites, unpublished offerings, clashes, capacities, and allowed or approved hours.
- Release valid schedules for read-only student review and handle slot-change requests.
- Process completed schedules and reopen them with a recorded reason.
- Advisors submit mandatory-removal, exit-exam, and extra-hours requests. Coordinators review the relevant decisions.
- Coordinators manage advisor access/assignments, standard lecture groups, tutorial templates, and student/tutorial assignments.

### Normal students

- View weekly schedules, registered courses, credit totals, and course sessions.
- Compare matching published tutorials and submit whole-schedule swap requests.
- View eligible open requests, complete reciprocal swaps, withdraw open requests, and view history.
- Swap completion rechecks eligibility and exchanges both complete schedules transactionally.

### Advising students

- Review released schedules and submit pre-processing slot-change requests.
- Submit preferred/avoided days and times, groups, days off, notes, and priorities.
- Review current, completed, and remaining courses and repeated/makeup attempts.
- View yearly transcripts with Winter, Spring, summer rounds, and makeup results where applicable, and download transcript PDFs.
- Access their own records, advisor, accepted graduation plan, wallet, and payment history.

### Bachelor project

- Evaluate semester 1?6 completion and all four required English courses, including RPW.
- Apply the one-or-two outstanding failed-course exception when English is complete.
- Prevent concurrent duplicate or already-completed project registration, with failed retakes handled separately.
- Choose a project term and enforce the Advising-student maximum of two core and two permitted humanities courses alongside it.
- Count accompanying courses as extra hours requiring approval and settlement.
- Support the separate Normal-student semester-8/10 project/coursework planning rules.

### Extra hours and financial records

- Evaluate requests, calculate repeated/new-course fees, and record course-specific approvals.
- Apply probation restrictions and maximum-hour rules.
- Settle through wallet funds, Stripe sandbox checkout, or deferment to a university installment.
- Check pending gateway attempts, retry failures, and display receipts and history.
- Search financial records and reverse eligible settled charges with an audit reason.
- Keep approval, payment, and processing state consistent across retries.

### Graduation planning and communication

- Advisors allocate remaining courses across future terms, save plan drafts, and submit complete plans.
- Coordinators accept/reject submitted plans with a note. Students view accepted plans.
- Eligible exit-exam requests follow a separate review process.
- In-app notifications, read/unread state, deadline reminders, and probation checks.
- Students can connect Google Calendar, synchronize schedules, and disconnect.
- Teaching staff can view their assigned courses and sessions.

### Scheduling flows

**Standard schedule**

Administrator publishes offerings ? Coordinator creates a lecture group ? Coordinator creates and publishes a tutorial template ? Coordinator assigns a Normal student ? Student views the schedule and can request swaps before the deadline.

**Advising schedule**

Create draft and review preferences ? Select mandatory/additional courses ? Assign sessions ? Validate ? Release for student review ? Resolve change requests and required approvals/settlement ? Process.

Workflow status is calculated from recorded actions. Server checks enforce approval, settlement, and processing gates.

## 7. Code examples

These five functions come from the implementation. Source links point to their files.

### 7.1 Validate a GUC email

Authentication checks university domains before account lookup. The shared pattern accepts @guc.edu.eg and @student.guc.edu.eg. [Source](server/utils/emailRules.js)

```javascript
function isGucEmail(email) {
  if (typeof email !== 'string') {
    return false;
  }
  return GUC_EMAIL_PATTERN.test(email.trim());
}
```

### 7.2 Calculate a credit-hour allowance

Semester limits are 34 hours for semesters 3?4, 30 for 5?6, 28 for 7, and 24 from semester 8 onward. PROBATION_GPA is 3.7. [Source](server/services/advisingEligibility.js)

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

  const validGpa = Number.isFinite(student.gpa) && student.gpa >= 0.7 && student.gpa <= 5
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

  return { standardHours, probation, allowedHours, increaseAllowed, explanation }
}
```

### 7.3 Derive workflow status

The WORKFLOWS mapping supplies the status and blocking step for each action. [Source](server/services/workflowStatus.js)

```javascript
function getWorkflowState(studentType, latestAction) {
  const workflow = WORKFLOWS[studentType];
  return workflow.actions[latestAction] || workflow.initial;
}
```

### 7.4 Find overlapping sessions

Sessions on the same day overlap when each begins before the other ends. Adjacent sessions are allowed. [Source](server/utils/groupRules.js)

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

### 7.5 Map tutorials to lecture groups

TUTORIALS_PER_GROUP is 10, so tutorials 1?10 belong to group 1 and 11?20 to group 2. [Source](server/utils/groupRules.js)

```javascript
function groupForTutorial(tutorialNumber) {
  return Math.ceil(tutorialNumber / TUTORIALS_PER_GROUP);
}
```

## 8. Installation

### Prerequisites

- Node.js **22.12 or later**. This checkout was verified with **22.17.0**.
- npm, Git, and a browser.
- MongoDB Atlas or a MongoDB replica set. Full scheduling, swaps, and payment workflows require transactions.
- Optional credentials for Gmail SMTP, Stripe sandbox, and Google Calendar.

### Clone and install

```bash
git clone https://github.com/Advanced-Computer-Lab-2026/Initials.git
cd Initials
git switch Financial-records-dashboard
npm --prefix server ci
npm --prefix client ci
```

Use the branch supplied for assessment. The integration work documented here is on Financial-records-dashboard. Client and server have separate package files and lockfiles.

### Backend environment

Create **server/.env**. The following example contains placeholders.

```dotenv
PORT=5000
MONGODB_URI=mongodb+srv://USERNAME:PASSWORD@CLUSTER/DATABASE
JWT_SECRET=REPLACE_WITH_A_LONG_RANDOM_SECRET
CLIENT_URL=http://localhost:3000

# Email delivery
EMAIL_USER=YOUR_SENDER_EMAIL
EMAIL_APP_PASSWORD=YOUR_GOOGLE_APP_PASSWORD

# Optional Google Calendar integration
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REDIRECT_URI=http://localhost:5000/api/calendar/callback

# Optional Stripe sandbox integration
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
PAYMENTS_RETURN_ORIGIN=http://localhost:3000

# Optional reminder scheduler switch
REMINDERS_ENABLED=true
```

MONGO_URI is accepted as a fallback to MONGODB_URI. Configure database credentials and network access for the application. Keep real environment files, keys, and database backups out of Git.

For Gmail, configure the sender account and its Google App Password. Email-dependent actions need those credentials.

For Google Calendar, enable the Calendar API, configure an OAuth web client and test users as appropriate, and register the callback URI exactly. Students authorize their own calendars through the application. [Google Calendar setup](https://developers.google.com/workspace/calendar/api/quickstart/nodejs)

For Stripe, use test credentials and deliver webhooks to **/api/payments/gateway/webhook**. A local server needs a forwarding tool or reachable callback URL for provider delivery. PAYMENTS_RETURN_ORIGIN supplies browser return URLs. [Stripe testing](https://docs.stripe.com/testing)

### Frontend environment

The verified local setup uses Vite's **/api** proxy to **http://localhost:5000**, with the client on port **3000**. No frontend environment file is needed for this setup.

Some API clients support VITE_API_URL. Others append /api themselves, so review their URL handling before configuring a different deployment origin. Keeping the default local proxy avoids those differences.

### Start the application

Terminal 1, from the repository root.

```bash
cd server
npm run dev
```

Terminal 2, from the repository root.

```bash
cd client
npm run dev
```

Open **http://localhost:3000**. The API runs at **http://localhost:5000/api**. GET /api/health returns **{"status":"ok"}**. Run **npm start** inside server/ when source-file reloading is unnecessary.

### Database setup and sample accounts

For the team's shared evaluation database, obtain the connection and account details privately. The application reads existing records. The current term is selected by the Administrator.

For a new development database, create starter accounts.

```bash
cd server
npm run seed
```

The current seedUsers.js creates missing accounts and skips existing ones. Its development password is **1234**.

| Starter email | Access |
| --- | --- |
| test.admin@guc.edu.eg | Administrator |
| test.coordinator@guc.edu.eg | Coordinator |
| test.advisor@guc.edu.eg | Teaching assistant with advising access |
| test.student@student.guc.edu.eg | Normal student |
| inactive.student@student.guc.edu.eg | Inactive account for rejection tests |

Starter accounts alone do not create complete academic records or schedules. The Administrator creates terms/current-term selection, imports the catalogue, and prepares offerings. The Coordinator creates/publishes tutorial templates and assigns students.

Additional development scripts include seed:academic-demo, seed:normal-intake, and the evaluation dataset tools. Each has its own prerequisites and can modify existing records. **seedCourses.js replaces catalogue data**, and **prepareSprintEvaluation.cjs --apply --confirm-reset replaces substantial database content**. Read the script and use a separate development database before running it. The existing assessment database does not need reseeding to start the app.

### Build and preview

```bash
cd client
npm run build
npm run preview -- --port 4173
```

Build output is in **client/dist/**. Preview serves the frontend bundle. Production hosting also needs an API origin/proxy and an index.html fallback for React Router paths. The development proxy does not constitute a production deployment.

## 9. API references

Local API base URL is **http://localhost:5000/api**. JSON is used except for document/file exports. Protected requests include the JWT returned at login.

```http
Authorization: Bearer <token>
Content-Type: application/json
```

The academic and advising-draft APIs use MongoDB record IDs for studentId. The Advisor student-detail route uses the university student ID, such as 66-2014.

| Method | Full endpoint | Access and purpose |
| --- | --- | --- |
| GET | `/api/health` | Public health check |
| POST | `/api/auth/login` | Public login with email and password |
| GET | `/api/auth/me` | Authenticated user's profile |
| POST | `/api/auth/forgot-password` | Request emailed reset code |
| POST | `/api/auth/reset-password` | Reset using email, otp, newPassword |
| GET | `/api/students/search?q=Jana` | Coordinator/Administrator student search |
| GET | `/api/advisor/students?advisor=me` | Advisor's assigned students |
| GET | `/api/terms` | Administrator term list |
| GET | `/api/courses` | Administrator catalogue |
| GET | `/api/offerings?term=<termId>` | Administrator term offerings, slots, and conflicts |
| POST | `/api/offerings/duplicate` | Duplicate source offerings into a target term |
| PATCH | `/api/offerings/publish` | Publish or unpublish selected offerings |
| POST | `/api/offerings/:id/slots` | Administrator creates offering slots |
| GET | `/api/academic/students/:studentId/history` | Authorized academic history |
| GET | `/api/academic/students/:studentId/transcripts/:academicYear/pdf` | Authorized transcript PDF |
| GET | `/api/advising-drafts/:studentId?termId=<termId>` | Advisor/Coordinator draft state |
| POST | `/api/advising-drafts/:studentId` | Create draft using termId |
| GET | `/api/advising-drafts/:studentId/validation?termId=<termId>` | Draft validation issues |
| POST | `/api/advising-drafts/:studentId/ready` | Release valid schedule for student review |
| POST | `/api/advising-drafts/:studentId/process` | Process after server gates pass |
| GET / PUT | `/api/preferences/me` | Student's own preferences |
| GET | `/api/swap-requests/open?termId=<termId>` | Eligible open requests for a Normal student |
| POST | `/api/swap-requests` | Submit with termId and desiredGroups |
| POST | `/api/swap-requests/:id/complete` | Complete an eligible reciprocal swap |
| POST | `/api/swap-requests/:id/withdraw` | Withdraw student's own open request |
| GET | `/api/extra-hours/payments` | Advising student's charges |
| POST | `/api/extra-hours/payments/:id/wallet` | Settle an eligible charge with wallet funds |
| POST | `/api/extra-hours/payments/:id/defer` | Defer eligible charge to an installment |
| GET | `/api/extra-hours/financial-records` | Coordinator/Administrator records |
| POST | `/api/graduation-plans` | Advisor creates graduation-plan draft |
| PATCH | `/api/graduation-plans/:planId/submit` | Advisor submits complete plan |
| PATCH | `/api/graduation-plans/:planId/review` | Coordinator reviews submitted plan |
| GET | `/api/notifications` | Authenticated user's notifications |
| GET | `/api/calendar/auth-url` | Student starts Calendar authorization |

### Examples

Development-account login.

```http
POST /api/auth/login
Content-Type: application/json

{"email":"test.admin@guc.edu.eg","password":"1234"}
```

Success returns HTTP 200 with token and user. Invalid credentials return HTTP 401.

```json
{"message":"Invalid credentials"}
```

Duplicate offerings.

```http
POST /api/offerings/duplicate
Authorization: Bearer <administrator-token>
Content-Type: application/json

{"sourceTermId":"<source-term-id>","targetTermId":"<target-term-id>"}
```

Success returns HTTP 201 with copiedCount, skippedCount, conflictCount, and corresponding detail arrays. Existing destination offerings are skipped. Copies start unpublished with assigned-seat counts reset.

Publish offerings.

```http
PATCH /api/offerings/publish
Authorization: Bearer <administrator-token>
Content-Type: application/json

{"offeringIds":["<offering-id>"],"isPublished":true}
```

Room/instructor clashes produce HTTP 400 with message and structured conflicts. Protected endpoints use HTTP 401 for missing/invalid authentication and HTTP 403 for prohibited roles. Validation/workflow failures use route-specific HTTP 400/409 responses.

See [server/routes](server/routes) for complete endpoints and [server/src/app.js](server/src/app.js) for mounted prefixes.

## 10. Tests

The project uses **Node's built-in node:test runner and node:assert/strict**. Tests include business rules, HTTP integration tests with mocked model dependencies, and optional real-database transaction tests. Postman or Jest is not required for the existing suites.

### Commands

```bash
cd server
npm test
```

In another terminal, from the repository root.

```bash
cd client
npm test
npm run lint
npm run build
```

If a Windows execution sandbox rejects worker creation with spawn EPERM, run the frontend suite in one process.

```bash
node --experimental-test-isolation=none --test tests/*.test.js
```

That alternative was used for the 43-test frontend result reported above.

### Executed evidence

These cases ran on **27 November 2026**. Expected and actual outcomes matched.

| Test | Expected behavior | Actual result | Source |
| --- | --- | --- | --- |
| Account access | Inactive accounts and invalid access rejected | Passed | [userManagement.test.js](server/tests/userManagement.test.js) |
| Probation allowance | GPA boundary and 25% reduction round correctly | Passed | [advisingEligibility.test.js](server/tests/advisingEligibility.test.js) |
| Bachelor English requirement | Outstanding English/RPW blocks eligibility | Passed | [advisingEligibility.test.js](server/tests/advisingEligibility.test.js) |
| Transcript attempts | Preserve seasons and makeup results for requested student/year | Passed | [academic.test.js](server/tests/academic.test.js) |
| Own-record restriction | Student cannot fetch another student's records | Passed | [academic.test.js](server/tests/academic.test.js) |
| Slot assignment | Reject clashes/full seats and roll back failed writes | Passed | [advisingSlots.test.js](server/tests/advisingSlots.test.js) |
| Draft validation | Enforce required courses, slots, and processing gates | Passed | [advisingValidation.test.js](server/tests/advisingValidation.test.js) |
| Whole-schedule swap | Exchange both schedules and handle retries/rollback | Passed | [completeScheduleSwap.test.js](server/tests/completeScheduleSwap.test.js) |
| Offering conflicts | Identify slot pairs and block publication | Passed | [offeringConflicts.test.js](server/tests/offeringConflicts.test.js) |
| Duplication | Preserve draft status, skips, conflicts, and reset seat counts | Passed | [offeringDuplication.test.js](server/tests/offeringDuplication.test.js) |
| Extra-hours settlement | Enforce payment rules and financial-record access | Passed | [extraHoursPayments.test.js](server/tests/extraHoursPayments.test.js) |
| Frontend behavior | Breadcrumbs, selections, dates, API feedback, role sections | 43 passed | [client/tests](client/tests) |

Backend totals were **407 tests, 405 passed, 0 failed, 2 skipped**. Some tests deliberately simulate audit/database failures and print errors while asserting rollback.

### Optional real-database tests

These tests create isolated test databases and remove them afterward. They require a transaction-capable MongoDB connection and backend environment variables. Run from server/ using PowerShell.

```powershell
$env:RUN_MONGO_SLOT_TESTS = '1'
node --test tests/advisingSlotsMongo.test.js
Remove-Item Env:RUN_MONGO_SLOT_TESTS

$env:RUN_MONGO_WORKFLOW_TESTS = '1'
node --test tests/advisingWorkflowMongo.test.js
Remove-Item Env:RUN_MONGO_WORKFLOW_TESTS
```

These two tests were skipped in the reported standard run. Mocked test results do not verify actual email delivery, hosted payment completion, or Google authorization.

## 11. Contribute

1. Fetch the integration branch and create a feature or fix branch.
2. Keep changes focused on the assigned requirement and reuse shared models/routes.
3. Follow surrounding naming and formatting conventions.
4. Run relevant tests, lint, and the build when affected.
5. Open a pull request explaining the problem, resulting behavior, and test results.
6. Obtain a teammate's review and resolve integration issues before merging.

Example branches are feature/req75-slot-assignment, fix/offering-conflicts, and ui/admin-profile. Keep secrets, dependency folders, generated builds, and database backups out of commits.

Contributions can address remaining lint warnings, accessibility, integration coverage, and performance. Bug reports should include the role, selected term, page, reproduction steps, and expected/actual behavior.

## 12. Credits

Developed by **Initials** for the **German University in Cairo Advanced Computer Lab** course. The university's supplied requirements and curriculum sheets define the academic workflows.

<!-- TEAM CREDITS: Add names, university IDs, requirement ownership, and instructor/TA acknowledgements. -->
<!-- EXTERNAL SOURCES: Add every other tutorial, article, repository, YouTube video, or resource actually used by the team. Include title, author/channel, and URL. -->

The project uses the following dependencies and documentation.

- React and Express for the interface and API. [React](https://react.dev/), [Express](https://expressjs.com/)
- Node.js, MongoDB, and Mongoose for runtime and data. [Node.js](https://nodejs.org/docs/latest-v22.x/api/), [MongoDB](https://www.mongodb.com/docs/), [Mongoose](https://mongoosejs.com/docs/)
- Navigation, builds, and styling. [React Router](https://reactrouter.com/), [Vite](https://vite.dev/guide/), [Tailwind CSS](https://tailwindcss.com/docs)
- Integration references. [Stripe sandbox testing](https://docs.stripe.com/testing), [Google Calendar Node.js quickstart](https://developers.google.com/workspace/calendar/api/quickstart/nodejs)
- Email and PDF tools. [Nodemailer](https://nodemailer.com/), [PDFKit](https://pdfkit.org/), [jsPDF](https://github.com/parallax/jsPDF), [jsPDF-AutoTable](https://github.com/simonbengtsson/jsPDF-AutoTable)
- Version control. [Git documentation](https://git-scm.com/doc)
- ChatGPT supplied the initial README template. OpenAI Codex assisted with implementation, UI changes, verification, and README preparation during this project session.

These links identify dependencies and integration references. The team should add its specific learning sources in the comment above.

## 13. License

The team has not yet confirmed a repository-level license. The backend package.json declares **ISC**, while the frontend package has no explicit license declaration. Confirm the intended license and add its full text in a LICENSE file before claiming repository-wide licensing.

<!-- PROJECT LICENSE: Insert the team's agreed license here, add LICENSE, and confirm that package metadata agrees. -->

Third-party dependencies retain their own licenses. The following were checked against installed package metadata.

| Dependency | License |
| --- | --- |
| React, Express, Mongoose, Vite, Tailwind CSS, Axios, bcrypt, jsonwebtoken, PDFKit, jsPDF, jsPDF-AutoTable, cors | MIT |
| Nodemailer | MIT-0 |
| googleapis | Apache-2.0 |
| dotenv | BSD-2-Clause |

Apache-2.0 applies to the Google client library. Stripe is accessed through its hosted REST service, subject to Stripe's service terms. Its use does not set this project's license. Preserve third-party notices when distributing dependencies.

<!-- SUBMISSION REVIEW: Fill team/source/license comments, update known issues from final testing, and commit README.md together with docs/screenshots/. -->
