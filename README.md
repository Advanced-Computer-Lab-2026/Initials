# GUC Advanced Computer Lab – Schedule System

MERN app (MongoDB, Express 5, React 19 + Vite, Node). Decoupled `client/` and `server/`.
This file is the hand-off for any human or AI continuing the work: what exists, the names used, and what is still open.

## Quick start

```bash
# server
cd server
cp .env.example .env        # then fill in real values
npm install
npm run seed                # creates test users; prints their random passwords ONCE
npm run dev                 # nodemon index.js

# client
cd client
npm install
npm run dev                 # vite
```

Scripts — server: `start`, `dev`, `seed`. Client: `dev`, `build`, `lint` (oxlint), `preview`.
Run `npm test` in `server/` for account access, activation/deactivation, and instructor serialization checks. These tests use mocked database queries and do not change MongoDB records.

Student portal routes also include `/academic-records`, `/course-progress`, `/transcript`, `/wallet`, and `/scheduling-preferences`. Academic records and preferences are available to Advising students; wallet access is available to authenticated students. These APIs use the existing JWT authentication. Academic history is stored through `CourseResult`, `Registration`, and `Curriculum` models, and transcript PDFs require `pdfkit`.

**Dev note:** the client calls `import.meta.env.VITE_API_URL || '/api'` (`API_BASE_URL` in `client/src/api/axios.js`) and `vite.config.js` proxies `/api` to `http://localhost:5000`. If you set `VITE_API_URL`, include the `/api` suffix (e.g. `http://localhost:5000/api`).

## Environment variables (`server/.env`, template in `server/.env.example`)

| Variable | Used by | Purpose |
|---|---|---|
| `PORT` | `index.js` | server port (default `5000`) |
| `MONGODB_URI` | `config/db.js`, seeds | MongoDB connection string (`MONGO_URI` is still read as a fallback) |
| `JWT_SECRET` | `authController.login`, `authMiddleware.protect` | signs/verifies JWTs |
| `EMAIL_HOST`, `EMAIL_PORT` (587), `EMAIL_USER`, `EMAIL_PASS` | `utils/sendEmail.js` | SMTP transport (`secure` only when port is 465) |
| `EMAIL_FROM` | `utils/sendEmail.js` | sender; falls back to `EMAIL_USER` |
| `EMAIL_DEV_REDIRECT` | `utils/sendEmail.js` | if set, ALL mail goes to this address and subject becomes `[original recipient] subject`. Leave unset in production |
| `CLIENT_URL` | (documented, not used in code yet) | intended for CORS origin |
| `VITE_API_URL` | client `axios.js` | API base URL, default `/api` |

Never commit `.env`. Never log secrets (`sendEmail` logs only recipient + message id).

## Business rules

- Roles (`User.role` enum): `student`, `advisor`, `coordinator`, `administrator`.
- Only GUC emails are valid: students `@student.guc.edu.eg`, staff (advisor/coordinator/administrator) `@guc.edu.eg`. Logic in `server/utils/emailRules.js` → `isGucEmail(email)`, `emailMatchesRole(email, role)`.
- Login rejects a user whose email domain does not match their role (403) or who is inactive (403).
- Login errors for unknown email and wrong password are identical (`Invalid credentials`) to avoid account enumeration.
- Palette is green; use CSS variables from `client/src/styles/theme.css` (below), not raw colours.

## Server (`server/`)

```
index.js                      connects to MongoDB and starts the server
src/app.js                    app setup, mounts /api/auth, /api/notifications, /api/advisor/students, /api/students
config/db.js                  connectDB() (exits process on failure)
middleware/authMiddleware.js  protect, authorizeRoles(...roles)
models/User.js                base account model with a role
models/Student.js             extends User; studentType is Normal or Advising
utils/enums.js                shared value lists used by the models
models/Notification.js
controllers/authController.js
controllers/notificationController.js
routes/authRoutes.js
routes/notificationRoutes.js
services/notificationService.js   createNotification, notifyMany
utils/emailRules.js
utils/sendEmail.js                sendEmail({ to, subject, text, html })
seed/seedUsers.js                 5 test users, random passwords printed once
seed/testNotification.js          node seed/testNotification.js <user-email>
```

### Models

**User** (timestamps on; `Student` extends it and is stored in the same `users` collection. Student fields are documented in `STUDENT_WORKFLOW_README.md`.)
| Field | Type | Notes |
|---|---|---|
| `fullName` | String | |
| `email` | String | required, unique, lowercase |
| `password` | String | required, bcrypt hash (10 rounds) |
| `role` | String | enum above |
| `isActive` | Boolean | default true |
| `resetOtpHash` | String | `select:false`, bcrypt hash of 6-digit OTP |
| `resetOtpExpires` | Date | `select:false`, now + 10 min |
| `resetOtpAttempts` | Number | `select:false`, default 0, max 5 |

**Notification** (timestamps on; index `{recipient:1, createdAt:-1}`)
`recipient` (ObjectId→User, required), `type` (String, required), `title` (String, required), `message`, `link` (client route to open), `isRead` (Boolean, default false).

### API

Base: `/api`. `protect` = needs `Authorization: Bearer <jwt>`.

| Method & path | Auth | Description |
|---|---|---|
| GET `/health` | no | `{status:'ok'}` |
| POST `/auth/login` | no | body `{email,password}` → `{token,user:{id,fullName,email,role,isActive}}`. JWT payload `{id,role}`, expires 1d |
| POST `/auth/forgot-password` | no | body `{email}`. Always the same 200 message. If user exists and is active: 6-digit OTP (`crypto.randomInt`), hash stored, 10-min expiry, emailed |
| POST `/auth/reset-password` | no | body `{email,otp,newPassword}`. Min 8 chars, max 5 wrong attempts, generic `Invalid or expired code` 400. Clears OTP fields on success |
| GET `/auth/me` | protect | `{user}` (req.user, password excluded) |
| GET `/notifications` | protect | own notifications, newest first; `?unread=true` filters |
| GET `/notifications/unread-count` | protect | `{count}` |
| PATCH `/notifications/read-all` | protect | `{updated}` |
| PATCH `/notifications/:id/read` | protect | marks one own notification read; 404 if not yours/missing; 400 bad id |

Backend helpers to create notifications from other features: `createNotification({recipient,type,title,message,link})`, `notifyMany(recipients,{type,title,message,link})` (dedupes recipients).

`authorizeRoles(...roles)` from `authMiddleware.js` goes after `protect`. `/api/students/*` uses `authorizeRoles('coordinator', 'administrator')`; `/api/advisor/students/*` uses `protect` + `requireAdvisor`. Those routes are documented in `STUDENT_WORKFLOW_README.md` and the Req. 50–53 section below.

### Seed users (`npm run seed`)

`test.student@student.guc.edu.eg` (student), `test.advisor@guc.edu.eg`, `test.coordinator@guc.edu.eg`, `test.admin@guc.edu.eg`, `inactive.student@student.guc.edu.eg` (inactive). Passwords are random and printed only once; re-running skips existing users.

## Client (`client/src/`)

```
main.jsx                  BrowserRouter > AuthProvider > App
App.jsx                   routes
api/axios.js              axios instance, exports TOKEN_KEY='token'; adds Bearer header; clears token on 401
context/AuthContext.jsx   AuthProvider, useAuth() → { user, loading, login, logout }
components/ProtectedRoute.jsx   redirects to /login when no user
components/Layout.jsx           header: name/role, Profile link, NotificationBell, Logout
components/NotificationBell.jsx polls unread-count every 30s; list, mark one / mark all read
pages/Login.jsx (+ Login.css)   Login.css is shared by ForgotPassword and ResetPassword
pages/ForgotPassword.jsx
pages/ResetPassword.jsx
pages/Dashboard.jsx
pages/Profile.jsx
styles/theme.css          CSS variables
```

Routes: public `/login`, `/forgot-password`, `/reset-password`. Administrators land at `/admin` after login, with sidebar and dashboard links for terms, course catalog, course offerings, All users (`/admin/users`), and Student profiles (`/admin/students`). Profile and notifications are accessed from the top bar. Student profiles includes search and a collapsible Filtering panel; the existing `/admin/student-search` route remains accessible for compatibility. Existing `/dashboard`, `/profile`, and `/notifications` links redirect administrators into that portal. Other roles keep their role-specific landing pages; coordinators access `/students`, `/student-search`, and `/students/:id` in the shared layout. The Advisor list remains at `/advisor/students`.

All users lets administrators activate or deactivate accounts. Deactivation blocks login and subsequent protected API requests with “Your account has been deactivated.” Restart the backend after adding API routes; a running `npm start` does not reload source changes. Student profiles opens a Filtering dialog with every supported option, independent of other selections; empty results show “No students available.”

Course major dropdowns use MET and DMET. The separate `instructors` MongoDB collection stores teaching staff with multiple course names and majors; instructors are not login accounts. Startup inserts five missing sample records from `server/seed/seedInstructors.js` without replacing existing records. The `/admin/instructors` table and offering dropdown load `/api/instructors`; offerings and slots reference the Instructor model. Keep instructor IDs stable for saved assignments. Course names in the sample directory describe teaching subjects; actual term assignments are managed through course offerings, which support multiple instructors.

Student workflow, search, and details are part of the protected React Router application. The old `student-workflow.html`, `student-search.html`, and `student-details.html` links remain in the production build and redirect to the appropriate portal routes with their query parameters intact. Search and filter state stays in the URL; opening details preserves the return location. Notifications have an inbox with All/Unread filters, individual and bulk read actions, plus a header preview. Profile and notifications use the same green portal styling as terms, courses, and offerings.

Auth state: JWT in `localStorage['token']`; session restored on load via `GET /auth/me`. Logout is client-side only (removes token).

Theme variables: `--bg-page`, `--bg-surface`, `--bg-input`, `--border`, `--text`, `--text-muted`, `--accent`, `--accent-text`, `--danger` (raw greens `--green-950…100`). CSS class prefix for auth forms: `login-*` (`login-page`, `login-card`, `login-input`, `login-button`, `login-error`, `login-success`, `login-link`).

## Advisor student management (Req. 50–53)

### Shared names

Use these names across feature branches so the student list, search, filters, and details view can integrate cleanly.

#### Student data

Use the existing MongoDB/API field names as the canonical student shape:

| Name | Meaning |
| --- | --- |
| `advisingStudent` | One advising student object: a `Student` with `studentType: 'Advising'`, shaped by `toAdvisingStudent` in `controllers/advisorStudents.js` |
| `advisingStudents` | Array of advising student objects |
| `studentId` | Student ID in `XX-XXXXX` format |
| `fullName` | Student's full name |
| `email` | Student's GUC email |
| `major` | Student's major |
| `assignedAdvisor` | Assigned advisor object, or `null` |
| `assignedAdvisor.fullName` | Assigned advisor's full name |
| `assignedAdvisor.email` | Assigned advisor's GUC email |
| `workflowStatus` | Current advising workflow status |
| `blockingStep` | Step currently blocking progress, or empty string |
| `workflowUpdatedAt` | Time of the last advising workflow update |

Keep `workflowStatus` distinct from `scheduleStatus`; Req. 52 filters on schedule status. Do not rename the existing API/model fields when adding search or details.

#### Req. 51–52 search and filters

Use these client state names and filter keys:

| Name | Meaning |
| --- | --- |
| `studentSearchQuery` | Search input for student ID, full name, or GUC email |
| `studentFilters` | Combined filter state |
| `studentFilters.advisor` | Advisor filter; use the current advisor's email for “My assigned students” |
| `studentFilters.major` | Major filter |
| `studentFilters.advisingReason` | Advising reason filter |
| `studentFilters.scheduleStatus` | Schedule status filter |
| `studentFilters.pendingRequestType` | Pending request type filter |

Use the same camelCase keys for API query parameters. An empty search query or filter value means that criterion is not applied.

#### Req. 53 student details

Use `selectedAdvisingStudentId` for the selected student's ID and `selectedAdvisingStudent` for the loaded detail object. Open details from a result using the canonical `studentId`; any Advisor may open any advising student.

#### General naming and merge conventions

- JavaScript variables and object fields use `camelCase`; React components and Mongoose models use `PascalCase`.
- CSS custom properties use `--kebab-case`. The shared palette tokens are `--palette-deepest`, `--palette-dark`, `--palette-pine`, `--palette-forest`, `--palette-sage`, and `--palette-mint`.
- The list endpoint is `GET /api/advisor/students` and returns `{ students }`.
- Keep feature-specific UI in separate components where practical; avoid duplicating or renaming the shared student fields during merges.
- Server environment variable names are `PORT` and `MONGODB_URI`; keep real values in `.env`, never in committed files.

### Starting the client

From `client/`, run `npm.cmd run dev`, sign in as an advisor, and open `/advisor/students`. The student list requires the server, MongoDB data, and Advisor authentication to display records.

## What has been done

1. MERN skeleton, decoupled folders, server config.
2. Login route, JWT auth middleware (`protect`, `authorizeRoles`), user seed.
3. GUC email/role rules.
4. Notifications: model, service, controller, routes, test seed, bell UI.
5. Forgot/reset password with OTP by email (`sendEmail` with dev redirect) + two client pages.
6. Client: AuthContext, protected routes, layout, login, dashboard, profile page.

## Known gaps / TODO (from the last review, by priority)

1. **Profile page is broken:** `Profile.jsx` calls `GET /auth/profile` (does not exist). Use `/auth/me` or add the route. It also reads student fields (`studentId`, `studentType`, `major`, `currentSemester`, `academicStanding`, `advisor`, `scheduleStatus`) that are not in the `User` schema.
2. `forgotPassword`: an SMTP failure returns 500 only for existing accounts (enumeration leak). Catch the send error and still return the generic 200.
3. No rate limiting on login / forgot / reset. A new forgot request resets the OTP attempt counter.
4. OTP attempt check and `$inc` are not atomic (race); make it a single conditional `findOneAndUpdate`.
5. `cors()` is open to every origin; restrict to `CLIENT_URL`.
6. No startup check for `JWT_SECRET`.
7. Logout is client-only; JWTs stay valid 1 day, including after a password reset (consider `passwordChangedAt`).
8. `protect` turns DB errors into 401; no global Express error handler (bad JSON returns HTML).
9. Password max length (bcrypt truncates at 72 bytes) not checked.
10. `client/package.json` wrongly lists `bcrypt`, `jsonwebtoken`, `nodemailer` (server-only); remove them. `client/README.md` is the stock Vite template.
11. Axios 401 interceptor clears the token but does not reset React auth state.

## Conventions for contributors / AI agents

- Match existing style: CommonJS on the server, ES modules + function components on the client, small comments explaining *why*.
- Controllers wrap everything in try/catch, log `error.message` only, and return `{ message }` JSON.
- Use the theme variables; keep the green palette.
- Keep auth responses generic (no account enumeration). Never log or hardcode secrets, OTPs or passwords.
- Protect every new non-auth route with `protect` (and `authorizeRoles` where role-specific).
- Use Git safely: small commits, never force-push or commit `.env`.
