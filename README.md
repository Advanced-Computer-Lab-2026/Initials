# University Advising System: Academic History and Transcripts

This README documents the work implemented for requirements **54–56 and 61**, including file responsibilities, API contracts, variable names, tests, and integration decisions. It is a handoff guide for teammates merging this feature into the shared MERN application.

**Status:** the feature has backend and React implementations tested independently. It is not connected to the team's real authentication or Mongoose models yet. The field names below are a **proposed integration contract**, not confirmed names in the team's database. Reconcile them during integration instead of creating duplicate models.

**Optional local demo:** this working copy includes fictional data for testing all four features without MongoDB. The demo files are intentionally Git-ignored and will not be included in a normal commit or fresh clone. See [Local demo and Git exclusions](#local-demo-and-git-exclusions) for commands and limitations.

## Contents

- [Implemented scope](#implemented-scope)
- [Files and architecture](#files-and-architecture)
- [Setup and verification](#setup-and-verification)
- [Local demo and Git exclusions](#local-demo-and-git-exclusions)
- [Integration and conflict resolution](#integration-and-conflict-resolution)
- [API and permissions](#api-and-permissions)
- [Shared model field dictionary](#shared-model-field-dictionary)
- [Response field dictionary](#response-field-dictionary)
- [Backend function and variable dictionary](#backend-function-and-variable-dictionary)
- [Frontend function and variable dictionary](#frontend-function-and-variable-dictionary)
- [Test function and variable dictionary](#test-function-and-variable-dictionary)
- [Styling names](#styling-names)
- [Known limitations and remaining work](#known-limitations-and-remaining-work)
- [Gitkeep cleanup](#gitkeep-cleanup)

## Implemented scope

Requirement 54 displays the student's name/number, advisor, major, stored GPA, completed hours, and current semester. Courses are organized into completed courses with their recorded grades and attempts, current courses, and remaining curriculum requirements. Remaining course entries include credit hours, prerequisites, and offering seasons. Other past attempts remain visible even when they have not satisfied a course requirement.

Requirement 55 lists attended academic years and displays the selected year's transcript. Results are grouped into Winter, Spring, and Summer; regular, first-makeup, second-makeup, and repeated attempts remain separate rows. Later results do not replace earlier years' transcript entries. Requirement 56 provides a protected direct PDF download for the selected transcript.

Requirement 61 adds a staff-only mandatory-course candidate endpoint and view. It identifies failed courses and earlier all-required curriculum groups with no attempts or current registration, then excludes courses returned by the shared approved-removal adapter.

Backend access checks restrict students to their own records and allow Advisors and Coordinators to access any advising student's records. The React page includes loading, empty, permission/error, retry, missing-grade, unassigned-advisor, and explicit Back-navigation states. Obsolete requests are cancelled and late responses ignored.

GPA and completed hours are read from stored records. This feature does not invent GPA weights, passing thresholds, makeup-grade conversions, or repeated-course policies. Completion is supplied explicitly by the academic data source.

Finance/wallet functionality, schedule creation/selection, removal-request decisions, login, catalogue management, and student search are outside this implementation. No shared model schemas or database seed data were created.

## Files and architecture

Backend code uses JavaScript with CommonJS (`require` / `module.exports`). Frontend code uses JavaScript/JSX with ES modules (`import` / `export`). The feature follows the starter's naming style: PascalCase components/models, camelCase functions/variables, and uppercase constants. PDFKit is a server dependency for direct PDF rendering; frontend dependencies are unchanged.

| File | What was implemented or changed |
| --- | --- |
| [server/routes/academicRoutes.js](server/routes/academicRoutes.js) | Router factory; academic-history, transcript, and mandatory-candidate GET endpoints. |
| [server/middleware/academicAccess.js](server/middleware/academicAccess.js) | Active-user/role checks, staff-only access, ID/year validation, student ownership and target-type checks, safe errors. |
| [server/controllers/academicController.js](server/controllers/academicController.js) | Thin HTTP handlers calling the service and returning JSON. |
| [server/services/academicService.js](server/services/academicService.js) | Academic queries and grouping, attended-year discovery, transcript construction, and mandatory-candidate derivation. |
| [server/tests/academic.test.js](server/tests/academic.test.js) | 21 service, PDF, and Express HTTP tests with synthetic model fixtures. |
| [server/tests/startup.test.js](server/tests/startup.test.js) | Two bootstrap tests for initialized shared dependencies and invalid/failed integration. |
| [server/index.js](server/index.js) | Loads server environment configuration, awaits optional shared integration, validates the port, and starts the app. |
| [server/app.js](server/app.js) | Testable Express app factory; mounts the initialized academic router or a safe 503 fallback and reports integration status in health. |
| [server/services/transcriptPdfService.js](server/services/transcriptPdfService.js) | In-memory PDFKit rendering of authorized transcript data, with wrapping, pagination, and page numbers. |
| [server/package.json](server/package.json) | `start` runs the Express host; `test` uses `node --test`; `demo` runs optional local files excluded from Git. |
| [server/ACADEMIC_HISTORY.md](server/ACADEMIC_HISTORY.md) | Short feature integration guide; this README adds the detailed identifier dictionary. |
| [client/src/features/academic/CourseProgressPage.jsx](client/src/features/academic/CourseProgressPage.jsx) | Requirement 54 page: course progress, navigation, and a link to the separate yearly transcript page. |
| [client/src/features/academic/YearlyTranscriptPage.jsx](client/src/features/academic/YearlyTranscriptPage.jsx) | Requirement 55 page: yearly transcript and navigation back to records or course progress. |
| [client/src/features/academic/AcademicRecordsHome.jsx](client/src/features/academic/AcademicRecordsHome.jsx) | Entry screen with separate Course Progress and Yearly Transcript cards and brief descriptions. |
| [client/src/features/academic/AcademicHistory.jsx](client/src/features/academic/AcademicHistory.jsx) | Requirement 54: loads academic history and displays the summary, completed/current/remaining courses, and past attempts. |
| [client/src/features/academic/MandatoryCourseCandidates.jsx](client/src/features/academic/MandatoryCourseCandidates.jsx) | Requirement 61: staff view of failed and unattended course candidates. |
| [client/src/features/academic/AcademicTranscript.jsx](client/src/features/academic/AcademicTranscript.jsx) | Requirement 55: loads attended years and the selected year's transcript, including makeup/repeated results. |
| [client/src/features/academic/AcademicShared.jsx](client/src/features/academic/AcademicShared.jsx) | Shared `ResourceStatus` and `AttemptTable` presentation helpers used by both requirements. |
| [client/src/features/academic/academicApi.js](client/src/features/academic/academicApi.js) | Cookie-authenticated fetch helper with response/error handling. |
| [client/src/features/academic/useAcademicResource.js](client/src/features/academic/useAcademicResource.js) | Request lifecycle, retry state, cancellation, and protection against stale results. |
| [client/src/features/academic/academic.css](client/src/features/academic/academic.css) | Scoped academic-page layout, tables, colors, responsive behavior, focus indicators, and notices. |
| [client/src/App.jsx](client/src/App.jsx) | Replaced the Vite example screen with an academic-records entry page and feature page selection. |
| [client/vite.config.js](client/vite.config.js) | Added development `/api` proxy to `http://127.0.0.1:5000`. |
| [client/package.json](client/package.json) | Added `node --test tests/*.test.js`; existing development, lint, and build scripts remain. |
| [client/tests/academicApi.test.js](client/tests/academicApi.test.js) | Six API-helper tests including authenticated PDF Blob responses and rejection of non-PDF/error responses. |
| [client/src/features/academic/TranscriptDownload.jsx](client/src/features/academic/TranscriptDownload.jsx) | Direct PDF download with busy/error feedback, cancellation, and browser Blob URL cleanup. |
| [README.md](README.md) | This implementation and merge handoff reference. |

Existing `client/src/main.jsx` mounts React. `client/src/index.css` provides global typography/layout and now uses the project's green palette with a consistent light color scheme. `client/src/App.css` and starter assets remain but are not used by the new App. They were not removed as part of the requested `.gitkeep` cleanup. Existing `.gitignore` and lockfile changes were left intact.

### Example request flow

For `GET /api/academic/students/me/history`:

1. `AcademicHistory` calls `useAcademicResource`, which uses `fetchAcademic`.
2. Express routes the request through the shared `authenticate` middleware.
3. `requireAcademicUser` checks active status and role.
4. `validateAcademicRequest` resolves `me` from verified identity and validates the ID.
5. `authorizeAcademicStudent` checks ownership before loading the target Student through the service.
6. `controller.history` calls `service.history` using `req.academicStudent`.
7. The service queries supplied Mongoose models, which read MongoDB, then groups the records.
8. The controller returns `{ data: ... }`; React renders the summary and sections.

The supplied models and authentication are integration dependencies. Tests substitute model fakes; they do not connect this flow to production MongoDB.

## Setup and verification

Use Node.js and npm compatible with the package versions in `client/package.json` and `server/package.json`. Development checks previously ran on Node.js 24.15.0. Dependencies are installed separately in `server/` and `client/`; there is no root package or root start command.

From `server/`:

```powershell
npm.cmd install
npm.cmd test
```

From `client/`:

```powershell
npm.cmd install
npm.cmd test
npm.cmd run lint
npm.cmd run build
npm.cmd run dev
```

Use `npm` instead of `npm.cmd` in shells where appropriate. `npm.cmd` avoids PowerShell's disabled-script error for `npm.ps1`. Installation commands are setup instructions, not additional installation steps performed for this documentation change.

`server/index.js` starts the Express app and optionally loads `server/config/academicIntegration.js`, which must export an async initialization function returning `{ models, authenticate, getApprovedMandatoryCourseIds }`. That function must await the team's database connection and supply real shared dependencies. Startup waits for it before listening; invalid initialization fails startup. There is no such shared module in this checkout yet. Without it, health returns `{ status: 'ok', academic: 'not-configured' }` and academic requests return 503. With it, academic routes are mounted and health reports `academic: 'configured'` (configuration status, not a continuous database connectivity check). Run `npm start` from `server`. The `.env` path resolves relative to `server/index.js`, independent of the launch directory; port values are validated and startup failures are sanitized.

Example shape for the team's future `server/config/academicIntegration.js` (replace the illustrative imports with actual shared code; this is not a mock-authentication setup):

```js
module.exports = async function initializeAcademicIntegration() {
  // Import and await the team's real connection function here.
  // Import the existing models, verified middleware, and approved-removal service.
  await connectDatabase()
  return { models: { Student, User, Course, Term, CourseResult, Registration, Curriculum },
    authenticate, getApprovedMandatoryCourseIds }
}
```

Alternatively, the shared application can call `createApp({ academicDependencies })` from `server/app.js` after initializing the dependencies, or mount the router directly as below. No duplicate schemas or login implementation are introduced.

Verified after implementation: **23 shared backend tests plus 4 local-only demo tests (27 locally), 6 frontend API tests, clean frontend lint, and a successful production build**. A fresh clone includes the 23 shared backend tests; the four demo tests are Git-ignored along with their fixtures. Backend tests cover ownership, active accounts, roles, staff access, ID/year validation, result grouping, multiple attempts, historical-year isolation, elective counts, mandatory-candidate classification and removals, empty states, missing data, and sanitized failures. Frontend tests cover the fetch helper, not interactive component behavior. Mongoose schemas, real authentication, live MongoDB endpoints, and interactive browser flows remain unverified.

## Local demo and Git exclusions

The root `.gitignore` excludes `/server/demo/` (fictional fixtures, model substitutes, local runner, and its detailed guide) and `/server/tests/demo.test.js` (the four tests that import those files). These files remain on your computer. They were not tracked when the rules were added, so no untracking was required. Normal feature tests remain available to the team; their small synthetic fixtures are part of the regression tests, not the runnable demo dataset. Environment files and `node_modules/` remain ignored.

With the optional local files present, stop any backend already using port 5000, then run from `server/`:

```powershell
npm.cmd run demo
```

In a second terminal, run `npm.cmd run dev` from `client/` and open http://localhost:5173 (or the address Vite prints). The default demo identity is an advisor viewing Maya. Course Progress covers completed/current/remaining courses and mandatory candidates; Yearly Transcript covers attended years, makeup/repeated attempts, and PDF download.

To switch identity, stop the demo and run one command, then refresh the browser:

```powershell
npm.cmd run demo -- --role advising-student --student maya
npm.cmd run demo -- --role coordinator --student omar
npm.cmd run demo -- --role advising-student --student nour
```

`--role` accepts `advising-student`, `advisor`, or `coordinator`. `--student` accepts `maya`, `omar`, or `nour`; Nour exercises empty records. Identity is fixed at launch, so changing the URL cannot grant another role. The demo binds to `127.0.0.1`, rejects production mode, never loads `.env`, and never writes to MongoDB. Grades and GPA values are fictional examples, not university policy. The local file `server/demo/README.md` contains the detailed fixture dictionary and expected results.

The `demo` npm script stays as a convenience, but **it cannot run in a fresh clone without the ignored local files**. `npm start` uses the normal backend entry point and never imports demo identities or data; it still requires the shared integration described above. Do not force-add the ignored files when preparing your merge.

## Integration and conflict resolution

### Mount the feature using shared dependencies

```js
const { createAcademicRouter } = require('./routes/academicRoutes')

// app, authenticate, and these models come from the team's shared backend.
app.use('/api/academic', createAcademicRouter({
  models: { Student, User, Course, Term, CourseResult, Registration, Curriculum },
  authenticate,
  getApprovedMandatoryCourseIds,
}))
```

`getApprovedMandatoryCourseIds(student, candidateCourseIds)` is an adapter over the shared removal workflow. It returns only IDs approved for removal; no removal schema is created here.

The router factory intentionally does not import or create competing schemas. If the team calls an existing model `Enrollment` instead of `Registration`, it can be supplied as `Registration: Enrollment` **only if its fields have the required meanings**. Changing the model alias does not translate query field names; update the service's filters, selections, and mapping where necessary.

The shared authentication middleware must verify a session/token and current activation status before setting:

```js
req.user = {
  active: true,
  role: 'advising-student',
  studentId: studentDocument._id,
}
```

`studentDocument` in this example means the authenticated user's linked Student document, not an object supplied by React. Staff roles use `advisor` or `coordinator`. Never populate verified identity from untrusted request bodies, query parameters, or headers. The `authenticate` used in backend tests is a test fixture only.

### Important naming collision: studentId

| Location | Meaning |
| --- | --- |
| `Student._id` | MongoDB Student document identifier. |
| Stored `Student.studentId` | Human-readable GUC number, such as `64-12345`. |
| `req.user.studentId` | Verified Student document identifier, not the display number. |
| Route `:studentId`, `req.academicRequest.studentId` | Target Student document identifier; route also accepts `me`. |
| React `studentId` prop and App query parameter | Target Student document identifier or `me`; never establishes permission. |
| Returned `data.student.id` | Student document identifier serialized as a string. |
| Returned `data.student.studentId` | Human-readable GUC number for display. |
| Test `studentId` / `otherStudentId` | Synthetic Student document identifiers used in tests. |

Keep these meanings aligned when teammates use names such as `studentNumber`, `userId`, or `studentRef`.

### Embed the React page

```jsx
<CourseProgressPage
  studentId={selectedStudent._id}
  backHref={`/students/${selectedStudent._id}`}
  backLabel="Back to student details"
/>
```

`selectedStudent` is the Student document selected by the shared student-details screen. These `/students/...` page routes are example host-application routes, not routes implemented by this feature. The entry page is `/`; the separate feature pages are `/course-progress` and `/transcript`. Each accepts `?studentId=<Student ObjectId>` for staff targets, and `/academic-history` remains a compatibility alias.

The optional stable `request(path, { signal, responseType })` prop can supply the team's existing authenticated API client. It must return the unwrapped `data` value for JSON, return a PDF Blob when `responseType` is `blob`, and reject on failure. Use it if authentication uses bearer tokens instead of the default same-origin cookies. Keep this function reference stable between renders to avoid repeated fetching.

### Academic record and candidate components

`AcademicHistory` owns requirement 54 and its history request: student summary, completed courses with grades, current registrations, remaining requirements, and past attempts. When the backend permission flag allows staff access, it also mounts `MandatoryCourseCandidates` (61), which loads the staff-only candidates endpoint. `AcademicTranscript` owns requirement 55 and its year/transcript requests: selecting an attended year and displaying Winter/Spring/Summer results with makeup and repeat rows. Each resource handles loading, empty, and error states independently.

`AcademicRecordsHome` presents two independent entry cards: `CourseProgressCard` opens `/course-progress`, and `YearlyTranscriptCard` opens `/transcript`. `CourseProgressPage` renders requirement 54 and the candidate view for authorized staff, while `YearlyTranscriptPage` renders requirement 55. Both pages provide Back navigation and links to each other, preserving the selected student ID. `/academic-history` remains a compatibility alias for course progress. `AcademicShared.jsx` avoids duplicating result tables and status messages. The transcript's keyed `StudentTranscript` child resets year selection when the target student changes.

To embed either requirement separately, import its component and `academic.css`, then place it inside an `.academic-page` container. Provide an appropriate host-page heading and Back navigation.

### Likely merge points

| Integration point | What must be reconciled |
| --- | --- |
| Shared model files | Reuse existing schemas; map actual field names in `academicService.js`. Do not overwrite model definitions with the proposed contract. |
| Authentication/user roles | Normalize verified `req.user.active`, `role`, and the Student reference in authentication integration or adjust middleware consistently. |
| Completion rules | Confirm the academic source can supply completion meaning equivalent to `countsTowardCompletion`. Do not substitute guessed grade comparisons. |
| Curriculum allocation | Confirm disjoint count-based groups, or implement the team's rules for overlapping/credit-based electives before release. |
| Academic years/current registrations | Reconcile term labels, year format, active-registration status, and any separate attendance source. |
| Server entry point | Add the router mount once, after required shared app/session setup. |
| `client/src/App.jsx` | Integrate into the shared router/navigation; retain teammates' pages and add the academic page rather than replacing their App. |
| Response/error conventions | If the shared API envelope differs, update both controllers/error middleware and `academicApi.js`, with tests. |
| API port/origin | Merge the Vite `/api` proxy with existing configuration; match the shared backend port. Production routing is separate from Vite's dev proxy. |
| Styles | Keep academic selectors scoped; inspect shared global styles and mobile rendering after integration. |
| Package scripts/lockfiles | Preserve existing scripts and dependencies. Combine test coverage with the team's runner instead of replacing unrelated tests. Merge the PDFKit server dependency and its lockfile entries. |

After reconciling those points, run tests, lint, and build; then verify live requests with two different students, an Advisor, and a Coordinator. Test changing students and years quickly, incomplete records, empty records, and the Back link. Preserve historical attempts when adjusting data mappings.

## API and permissions

All endpoints below are GET requests under `/api/academic`:

| Path | Purpose |
| --- | --- |
| `/students/:studentId/history` | Academic summary and course sections. |
| `/students/:studentId/academic-years` | Unique attended years, newest first. |
| `/students/:studentId/transcripts/:academicYear` | Selected year's transcript. |
| `/students/:studentId/mandatory-courses` | Staff-only failed and unattended candidates, excluding approved removals. |
| `/students/:studentId/transcripts/:academicYear/pdf` | Authorized transcript as `application/pdf`, with an attachment filename and private/no-store caching. Uses the same transcript-building service as the JSON endpoint. |

`studentId` accepts `me` or a 24-character hexadecimal Student ObjectId. `academicYear` must be consecutive years such as `2025-2026`. Advisors/Coordinators should pass a target identifier; `me` only works when the authenticated identity has a Student reference. The mandatory-candidates endpoint allows only Advisors and Coordinators.

| Identity | Access |
| --- | --- |
| Active Advising Student (`advising-student`) | Own records only. |
| Active Advisor (`advisor`) | Any advising student, including another advisor's assigned student. |
| Active Coordinator (`coordinator`) | Any advising student. |
| Missing/inactive identity | Rejected. |
| Other roles | Rejected by this feature's permission middleware. |

Success responses use `{ data: ... }`. Errors use `{ error: { code, message } }`. Responses are marked `Cache-Control: private, no-store`.

| HTTP status | Error code | Meaning |
| --- | --- | --- |
| 400 | `INVALID_STUDENT_ID` | Invalid target ID or unresolved `me`. |
| 400 | `INVALID_ACADEMIC_YEAR` | Invalid format or nonconsecutive years. |
| 401 | `UNAUTHENTICATED` | Missing/inactive identity. |
| 403 | `FORBIDDEN` | Unauthorized role, another student's record, or non-advising target. |
| 404 | `STUDENT_NOT_FOUND` | No target Student document. |
| 404 | `YEAR_NOT_ATTENDED` | No result/current-registration evidence for the selected year. |
| 409 | `ACADEMIC_DATA_INCOMPLETE` | Required academic fields, curriculum structure, or approved-removal integration are missing/inconsistent. |
| 500 | `ACADEMIC_REQUEST_FAILED` | Unexpected failure; raw database errors and stacks are not returned. |

## Shared model field dictionary

These are fields **read** by the service, not schemas created by this feature. References should be Mongoose ObjectIds. The service uses selected fields and `.lean()`; shared schemas remain responsible for database validation and relationships.

### Student and advisor

| Name | Type/meaning |
| --- | --- |
| `Student`, `User` | Supplied shared Mongoose model objects. The advisor is read through `User`; no separate Advisor model is created. |
| `_id` | Document identifier; present on all model documents. |
| `studentId` | Stored display number on Student; see the naming-collision table above. |
| `fullName` | Student or advisor name for display. |
| `studentType` | Target Student classification; must be `advising`. Distinct from the authenticated user's role `advising-student`. |
| `major` | Student's major, supplied by the shared record. |
| `currentSemester` | Positive integer representing current academic semester. |
| `advisor` | User reference on Student, or null when unassigned. Becomes a small advisor object in the response. |
| `gpa` | Stored nonnegative numeric GPA, or explicit null when unavailable; not recalculated. |
| `completedHours` | Stored nonnegative completed-credit total; not calculated by summing attempts. |
| `curriculum` | Reference to the student's applicable Curriculum document/version. |
| `email` | Assigned advisor's email for display. |

### Courses and terms

| Name | Type/meaning |
| --- | --- |
| `Course`, `Term` | Supplied shared Mongoose models. |
| `code` | Human-readable course code. Distinct from an error `code`. |
| `name` | Course title. Distinct from a model-name loop variable. |
| `creditHours` | Confirmed nonnegative course credit value; not inferred from contact hours. |
| `recommendedSemester` | Positive integer semester used to identify an unattended required course from a prior semester. |
| `prerequisites` | Array of Course references in storage; array of course summaries in remaining-course responses. |
| `offeringSeasons` | Nonempty array containing `Winter`, `Spring`, and/or `Summer`. |
| `academicYear` | Consecutive year string, e.g. `2025-2026`. |
| `season` | One of `Winter`, `Spring`, or `Summer`. Makeup type is stored separately. |

### Results and current registrations

| Name | Type/meaning |
| --- | --- |
| `CourseResult`, `Registration` | Supplied shared models for recorded results and registrations. |
| `student` | Student reference on a result/registration; returned `student` objects have a different display shape. |
| `course` | Course reference on a result/registration; becomes a course summary on an attempt response. |
| `term` | Term reference linking the row to academic year and season. |
| `attemptNumber` | Positive integer identifying a course-taking attempt. A repeat can have a later number; its makeup rows retain their exam type separately. |
| `examType` | `regular`, `first-makeup`, or `second-makeup`. |
| `finalGrade` | Final course grade as string/number, or explicit null; not the raw makeup exam mark. |
| `outcome` | `passed`, `failed`, `incomplete`, `withdrawn`, or `exempt`. |
| `countsTowardCompletion` | Explicit boolean from the academic source indicating whether this result satisfies completion of its course. Never inferred from `finalGrade` here. |
| `status` | Registration status; the service queries `current`. Other values are excluded. Distinct from HTTP status. |

### Curriculum requirements

| Name | Type/meaning |
| --- | --- |
| `Curriculum` | Supplied shared curriculum model. |
| `requirements` | Array of requirement groups. |
| `key` | Unique string identifier for a requirement within its curriculum. |
| `label` | Human-readable requirement/group name. |
| `requiredCount` | Positive integer number of courses needed from that group; cannot exceed candidate count. |
| `courseIds` | Candidate Course references for that requirement. Must not repeat or overlap another group's candidates under the current contract. |

A core group has one candidate and `requiredCount: 1`. An elective group can have several candidates and a smaller required count. A current registration occupies a slot for display but does not earn completed credit. Remaining count is `max(0, requiredCount - completedCount - currentCount)`.

## Response field dictionary

| Name | Meaning |
| --- | --- |
| `data` | Successful response envelope. `fetchAcademic` returns its value. |
| `error`, `code`, `message` | Failure envelope, machine-readable error name, and user-facing description. |
| `student` | History summary or transcript identity. History includes advisor, major, semester, GPA, and completed hours; transcript includes `id`, `studentId`, and `fullName`. |
| `candidates` | Mandatory-candidate response list; sorted by course code and empty when no candidates remain. |
| `reasons` | Per-candidate reason codes: `failed`, `unattended`, or both. |
| `getApprovedMandatoryCourseIds` | Integration adapter required for this endpoint; absent adapter or inconsistent output returns a safe 409 response. |
| `id` | Serialized document `_id` on a student, advisor, course, or attempt; distinct from the `id()` helper. |
| `completedCourses` | One summary per distinct completed course, including its full `attempts` array. |
| `currentCourses` | Distinct currently registered courses not already in `completedCourses`, each with a `terms` array. |
| `remainingRequirements` | Unsatisfied curriculum groups with counts and remaining candidate `courses`. |
| `otherAttempts` | All recorded attempts whose course is not currently classified as completed. Includes failed, withdrawn, incomplete, or other non-completing records. |
| `attempts` | Per-course normalized results, including failed/makeup/repeated attempts. |
| `courses` | Remaining course summaries with `prerequisites` and `offeringSeasons`. |
| `completedCount` | Number of a group's candidate courses counted as completed. |
| `currentCount` | Number of a group's candidates currently registered and not already completed. |
| `remainingCount` | Additional courses still needed beyond completed/current candidates. |
| `academicYears` | Unique attended-year strings, sorted newest first. |
| `academicYear` | Year selected for a transcript, or year attached to an attempt/current term. |
| `terms` | In a transcript: season groups with `results`. In a current course: `{ academicYear, season }` entries. |
| `results` | Transcript rows for one season; normalized attempts with course, year, season, attempt number/type, final grade, outcome, and completion flag. |

Empty arrays are valid. An attended year with registrations but no results returns `terms: []`. A missing GPA must be explicit null to be displayed as unavailable; a missing required field is not silently converted to an empty record.

## Backend function and variable dictionary

### Routes, controllers, and middleware

| Identifier | File/scope and meaning |
| --- | --- |
| `express` | Imported Express library used to create the router; also used by the HTTP test harness. |
| `createAcademicRouter({ models, authenticate, getApprovedMandatoryCourseIds })` | Exported router factory. The removal adapter returns IDs of approved course removals for the supplied candidate IDs. |
| `models` | Object containing the seven supplied Mongoose model dependencies. |
| `authenticate` | Shared verified authentication middleware, executed before feature permission checks. |
| `service` | Object returned by `createAcademicService`; used by middleware/controllers. |
| `controller` | Object returned by `createAcademicController` with endpoint handlers. |
| `router` | Express Router instance to mount in the shared app. |
| `access` | Middleware array containing parameter validation and student authorization. |
| `createAcademicController(service)` | Creates the thin history, transcript, and mandatory-candidate response handlers. |
| `req` | Express request; middleware attaches verified/validated context here. |
| `res` | Express response used for headers, status, and JSON. |
| `next` | Express continuation/error callback. |
| `req.user` | Identity supplied by verified shared authentication. |
| `req.user.active` | Boolean account activation flag; must be true. |
| `req.user.role` | Verified role checked against the permitted role strings. |
| `req.params` | Raw route parameters; not proof of identity. |
| `req.academicRequest` | Validated target context `{ studentId, academicYear }`. |
| `req.academicStudent` | Authorized, selected Student record loaded by the service. |
| `objectIdPattern` | Regex checking 24 hexadecimal characters. |
| `requireAcademicUser` | Rejects missing/inactive identities or unauthorized roles. |
| `validateAcademicRequest` | Resolves `me`, validates target/year, lowercases the document ID. |
| `studentId`, `academicYear` | Local validated target ID and optional transcript year. |
| `authorizeAcademicStudent(service)` | Produces middleware that rejects another student's target before querying Student and attaches the permitted record. |
| `academicErrorHandler` | Serializes known academic errors and replaces unexpected details with a safe 500 message. |
| `requireAcademicStaff` | Restricts mandatory-course candidates to active Advisors and Coordinators. |
| `getApprovedMandatoryCourseIds` | Required integration adapter returning approved removal course IDs from the candidate IDs. |
| `error` | Caught/thrown Error; known errors carry the `academicError` flag. |
| `res.headersSent` | Express flag used to avoid writing a second response. |

### Service helpers and public operations

| Identifier | Meaning |
| --- | --- |
| `SEASONS` | Ordered season constant: Winter, Spring, Summer; validates and sorts terms. |
| `ATTEMPTS` | Ordered exam-type constant: regular, first-makeup, second-makeup. |
| `id(value)` | Converts an ObjectId/reference into a string for comparisons and Map/Set keys. |
| `value` | Helper input being stringified or checked as an academic year. |
| `academicError(status, code, message)` | Constructs an Error marked as safe for the academic error handler. |
| `status`, `code`, `message` | HTTP status, stable error code, and safe error message. |
| `academicError: true` | Error-object marker; distinct from the function of the same name. |
| `requireData(condition)` | Throws a 409 when an academic-data requirement is not satisfied. |
| `condition` | Boolean/expression representing a required data check. |
| `validYear(value)` | Checks the `YYYY-YYYY` format and consecutive years. |
| `buildTranscript(academicYear, attempts)` | Pure exported grouping function for normalized attempts; reusable for future PDF rendering. |
| `createAcademicService(models, { getApprovedMandatoryCourseIds })` | Checks model dependencies and returns the public service operations; removal records are supplied through the adapter. |
| `name` | Model-name string during dependency validation. |
| `findStudent(studentId)` | Fetches selected Student fields; rejects missing/non-advising targets. |
| `readRecords(student)` | Internal loader for results, current registrations, and their referenced terms. |
| `readCourses(courseIds)` | Internal course loader; deduplicates IDs and selects course display data plus `recommendedSemester`. |
| `courseSummary(course)` | Creates `{ id, code, name, creditHours }`. |
| `mapAttempts(results, termMap, courseMap)` | Validates and normalizes raw results, then sorts them deterministically. |
| `academicYears(student)` | Public operation returning distinct years from results/current registrations, newest first. |
| `transcript(student, academicYear)` | Checks attendance evidence and builds the selected year's transcript. |
| `history(student)` | Loads summary dependencies and constructs the three course sections plus other attempts. |
| `mandatoryCourses(student)` | Finds failed courses and unattended prior-semester all-required groups, then excludes approved removals. |
| `getApprovedMandatoryCourseIds(student, candidateCourseIds)` | Injected adapter; queries the shared removal workflow and returns only approved course IDs from the candidate list. |

### Service local variables and callback parameters

| Identifier | Meaning and scope |
| --- | --- |
| `Student`, `User`, `Course`, `Term`, `CourseResult`, `Registration`, `Curriculum` | Destructured shared models; see the model dictionary for field meanings. |
| `student` | Selected target Student record supplied to service operations. |
| `results` | Raw CourseResult rows in loaders/operations; normalized rows under transcript season output. |
| `registrations` | Current Registration records for the target student. |
| `records` | `{ results, registrations, termMap }` returned by `readRecords`. |
| `termIds` | Deduplicated string IDs referenced by results and current registrations. |
| `terms` | Loaded Term records in `readRecords`. |
| `termMap` | Map of string Term ID to its record. |
| `term` | One loaded/resolved term in loops or callbacks. |
| `termId` | One string Term ID while constructing a current course's term list. |
| `courseIds` | Requested references passed to `readCourses`, or candidate references stored in a requirement. |
| `uniqueIds` | Deduplicated string IDs requested by `readCourses`. |
| `courses` | Query result array inside `readCourses`; elsewhere a Map returned by that helper. In response objects it is a list, not a Map. |
| `courseMap` | Course lookup Map passed to `mapAttempts`. |
| `course` | Single Course record/summary in helpers and iteration. |
| `courseId` | String Course ID used to look up or group course records. |
| `allCourseIds` | Deduplicated union of curriculum, result, and current-registration course IDs loaded for candidate derivation. |
| `result` | One raw result being checked or filtered. |
| `attempts` | Array of normalized result objects. |
| `attempt` | One normalized result in transcript/history callbacks. |
| `attemptsByCourse` | Map from Course ID to all normalized attempts for that course. |
| `unattendedIds` | Set of courses from all-required curriculum groups eligible to be marked unattended when their recommended semester is earlier than the student's current semester and no record exists. |
| `candidateReasons` | Map from candidate Course ID to a Set containing `failed`, `unattended`, or both. |
| `addReason(courseId, reason)` | Local helper that adds a reason to the candidate's Set without duplicates. |
| `reason` | Candidate classification string added by `addReason`. |
| `candidateIds` | Candidate Course IDs passed to the removal adapter. |
| `approvedIds`, `approvedSet` | Approved-removal IDs returned by the adapter and normalized Set used to filter candidates. |
| `recommendedSemester` | Course catalogue semester used with `student.currentSemester` to identify unattended prior-semester courses. |
| `getApprovedMandatoryCourseIds` | Injected removal-data function; missing or invalid adapter output produces `ACADEMIC_DATA_INCOMPLETE`. |
| `candidates` | Sorted API response array; each item contains a course summary and its `reasons`. |
| `selected` | In `buildTranscript`: normalized attempts for the year. In `transcript`: raw results for that year. |
| `season` | Season string currently being validated, filtered, or grouped. |
| `a`, `b` | Comparator operands; results are sorted by year where relevant, season, code, attempt number, exam type, and ID. |
| `curriculum` | Loaded student's Curriculum record. |
| `advisor` | Selected advisor User record, or null. |
| `requiredIds` | Flattened candidate course IDs from all curriculum groups. |
| `keys` | Set checking uniqueness of curriculum requirement keys. |
| `requirement` | One curriculum group or derived remaining group. |
| `completedIds` | Set of course IDs with at least one authoritative completion flag. |
| `currentIds` | Set of current course IDs excluding already completed courses. |
| `completedCourses`, `currentCourses` | Derived response arrays described above. |
| `candidates` | A requirement's candidate IDs normalized to strings. |
| `completedCount`, `currentCount`, `remainingCount` | Per-group counts described above. |
| `remainingRequirements` | Derived groups still needing additional courses; later enriched for JSON output. |
| `remaining` | Flattened remaining Course records used for metadata/prerequisite checks. |
| `prerequisites` | Local Map of prerequisite course records; not the stored array field of the same name. |
| `row` | A result/registration/normalized attempt being processed by a callback. Its meaning follows the source array. |

## Frontend function and variable dictionary

### App and page components

| Identifier | Meaning |
| --- | --- |
| `App` | Entry component; selects the academic page based on `window.location.pathname`, otherwise shows the entry screen. |
| `AcademicRecordsHome` | Landing component displaying the two requirement entry cards. |
| `CourseProgressCard`, `YearlyTranscriptCard` | Separate card components describing and linking to requirement 54 or 55, respectively. |
| `YearlyTranscriptPage` | Page shell for requirement 55 with Back and Course Progress links. |
| `transcriptHref`, `progressHref` | Cross-page links preserving the selected Student document ID. |
| `window.location.pathname`, `window.location.search` | Browser path and query string used by the starter navigation. |
| `URLSearchParams` | Browser API used to read the optional target `studentId`. |
| `CourseProgressPage` | Exported reusable feature component; defaults to `studentId='me'`, `backHref='/'`, and `backLabel='Back to records'`. |
| `AcademicHistory` | Requirement 54 component; owns the history request and renders status/content. Keyed by student ID in the page shell. |
| `MandatoryCourseCandidates` | Requirement 61 read-only candidate table; shown only when the backend returns `permissions.canViewMandatoryCourses: true` and reports load/error/empty states. |
| `reasonLabels` | Maps API reason codes `failed` and `unattended` to visible labels. |
| `path` | Encoded API suffix ending in `/mandatory-courses` for the selected target. |
| `resource` | Hook state for candidate loading, errors, retries, and returned data. |
| `course` | Candidate row with course ID, code, name, credit hours, and reasons. |
| `reason` | Candidate reason code rendered through `reasonLabels`. |
| `AcademicTranscript` | Requirement 55 component; mounts a keyed `StudentTranscript` child to reset selection when students change. |
| `studentId` | Requested Student document ID or `me`. |
| `backHref`, `backLabel` | Explicit Back-link destination and visible text supplied by the host page. |
| `request` | Optional authenticated request function; defaults in the hook to `fetchAcademic`. |
| `basePath` | Encoded relative API target, such as `students/me`. |
| `history` | Resource state in `AcademicHistory`; loaded history payload when passed to its internal `History` component. |
| `History` | Renders summary, completed/current/remaining sections, and other attempts. |
| `student`, `completedCourses`, `currentCourses`, `remainingRequirements`, `otherAttempts` | Destructured history payload fields; see response dictionary. |
| `ResourceStatus` | Renders loading/error feedback and a retry button for a resource. |
| `resource` | Hook result with `data`, `error`, `loading`, and `retry`. |
| `label` | Description of the resource currently loading. |
| `AttemptTable` | Shared accessible result table for history and transcripts. |
| `attempts` | Rows supplied to the table. |
| `showTerm` | Boolean controlling the year/season column; defaults to true, false inside a transcript's season section. |
| `caption` | Descriptive table caption. |
| `examLabels` | Mapping of stored exam-type strings to visible Regular/First makeup/Second makeup labels. |
| `StudentTranscript` | Internal component in `AcademicTranscript.jsx`; loads attended years and the selected transcript. |
| `years` | Resource state for the attended-year list. |
| `selectedYear`, `setSelectedYear` | React state and setter storing the dropdown choice. |
| `activeYear` | Selected year only if present in the loaded attendance list; otherwise empty string. |
| `transcript` | Resource state for the selected year's transcript. |
| `event` | Select-change event; `event.target.value` contains the chosen year. |
| `year`, `term`, `course`, `attempt`, `requirement`, `item` | Rendering callback values: a year string, term group, course, attempt, requirement, or prerequisite summary respectively. |
| JSX `key` | React list/component identity: document ID, requirement key, season, or year. Not a database field by itself. |

### Fetch helper

| Identifier | Meaning |
| --- | --- |
| `fetchAcademic(path, { signal })` | Fetches the feature API and returns the unwrapped response `data`. |
| `path` | Relative suffix under `/api/academic/`, e.g. `students/me/history`. |
| `signal` | Optional AbortSignal used to cancel an obsolete fetch. |
| `response` | Native Fetch Response. |
| `isJson` | Whether the content type indicates a JSON response. |
| `body` | Parsed response envelope, or null for non-JSON. |
| `message` | Selected user-facing failure message; 401 and 403 receive dedicated wording. |
| `credentials: 'include'` | Fetch option sending session cookies; not a credential value stored in the frontend. |
| `headers.Accept` | Requests `application/json`. |

### Request hook

| Identifier | Meaning |
| --- | --- |
| `useAcademicResource(path, request)` | Loads one resource with cancellation and retry support. A null/empty path disables loading. |
| `useEffect`, `useMemo`, `useState` | React hooks for request lifecycle, stable identity, and local state. |
| `version`, `setVersion` | Retry counter and setter; a retry increments it to initiate a fresh request. |
| `requestKey` | Memoized object identifying the current combination of path, version, and request function. |
| `state`, `setState` | Stored resolved request key, payload, and error; setter updates only for an active request. |
| `abort` | AbortController belonging to one effect execution. |
| `active` | Local lifecycle flag preventing updates after cleanup; unrelated to account activation. |
| `data` | Fulfilled API payload, or null before success/after failure. |
| `error` | Rejected Error in the callback; a message string/null in resource state. |
| `current` | Whether the stored result belongs to this exact request key. |
| `loading` | Derived true when a path is enabled and no current result is available. |
| `retry` | Returned callback incrementing `version`. |
| `value` | Previous retry counter inside its functional setter. |

## Test function and variable dictionary

These identifiers are test-only and must not become a production authentication or data source.

| Identifier | File/scope and meaning |
| --- | --- |
| `test`, `assert` | Node's test runner and strict assertions, imported by both suites. |
| `oid(number)` | Backend helper generating a deterministic synthetic 24-character hex ID. |
| `number` | Numeric seed for a fake ID or generated course fixture. |
| `studentId`, `otherStudentId` | Synthetic IDs used to verify ownership and cross-student isolation. |
| `fixture()` | Creates independent fake records, model methods, and a query log for each test. |
| `rows` | In-memory records grouped by shared model name. |
| `queries` | Log of `{ name, filter }` queries; used to assert forbidden requests cause no record lookup. |
| `models` | Fake Mongoose-like dependencies implementing `find`, `findOne`, `select`, and `lean`. |
| `name` | Current model name while building fake model methods. |
| `query(filter, single)` | Builds a fake query; `single` determines one result versus an array. |
| `filter` | Query conditions passed by the real service. |
| `fields`, `selection`, `field` | Selected field-name array, space-separated selection string, and one selected field. |
| `matches` | Fake records satisfying filters, projected to requested fields and cloned. |
| `row`, `key`, `value` | Record and filter-entry variables inside the fake query engine. |
| `$in` | MongoDB query operator supported by the fake query for membership checks. |
| `passwordHash` | Synthetic extra fixture field used to ensure account secrets are excluded; not a real password/hash. |
| `startApi(t, data, user)` | Starts a real Express HTTP server around the router using fake models and a fixed test identity. |
| `t` | Node test context, used for cleanup and scoped fetch mocks. |
| `data` | Backend fixture object; not the production response envelope. |
| `user` | Test-only identity assigned by the harness authentication function. |
| `app`, `server` | Test Express application and temporary HTTP server on an automatically assigned local port. |
| `resolve` | Promise resolver for server start/close lifecycle. |
| `get` | Returned helper making HTTP GET requests to the temporary server. |
| `path`, `suffix` | Test request path or endpoint suffix under a selected student. |
| `response`, `body`, `status`, `cache` | Fetch result or helper wrapper, parsed JSON, HTTP code, and Cache-Control header. |
| `service`, `student`, `history`, `results` | Service under test, selected fixture student, derived history, and flattened transcript rows. |
| `role` | Advisor/Coordinator role iterated in the staff-access test. |
| `approvedMandatoryCourseIds` | Fake adapter result used to simulate approved removals without creating a removal model. |
| `candidateIds` | IDs supplied to the fake removal adapter; results are intersected with this list. |
| `afterRemoval`, `allRemoved` | Endpoint responses after one or all test candidates receive approved removals. |
| `mutations`, `mutate` | Array of deliberate missing-data changes and the currently applied mutation. |
| `group` | Remaining-requirement callback value in a result assertion. |
| `oldTranscript`, `newTranscript` | Earlier/later year outputs compared to verify repeat preservation and year isolation. |
| `controller` | Frontend test AbortController; distinct from the backend HTTP controller object. |
| `url`, `options` | Arguments captured by the mocked frontend fetch function. |
| `globalThis.fetch`, `Response` | Native fetch function replaced within a test, and native Response used to simulate API responses. |

## Styling names

| CSS variable | Meaning |
| --- | --- |
| `--academic-ink` | `#051F20`, darkest green for body text and headings. |
| `--academic-deep` | `#0B2B26`, deep green summary background. |
| `--academic-forest` | `#163832`, hover and focus color. |
| `--academic-accent` | `#235347`, links, buttons, and section accents. |
| `--academic-sage` | `#8EB69B`, sage accents and summary detail text. |
| `--academic-mint` | `#DAF1DE`, page background, light text, and table-header/notice fill. |
| `--academic-surface` | `#F5FAF6`, a lighter supporting tint for cards and form controls. |
| `--academic-muted` | `#235347`, secondary text on light surfaces. |
| `--academic-border` | `#8EB69B`, section/table borders. |

These six green palette colors follow the supplied project reference image. A light supporting surface tint keeps tables readable; error notices retain a red semantic treatment. Global starter colors were updated to match, and automatic dark-mode recoloring was removed so the palette remains consistent.

The entry screen visibly uses all six palette colors: ink background, forest Course Progress card, mint Yearly Transcript card, deep-green transcript button, sage icon/button fills, and green accents. Its layout selectors are `records-home`, `records-hero`, `records-grid`, `records-card`, `records-progress`, `records-transcript`, `records-card-icon`, `records-card-category`, and `records-card-link`. `progress-card-title` and `transcript-card-title` label the two entry sections. Cards sit side by side on larger screens and stack on mobile.

The feature uses `.academic-page` as its scope. Its selectors are `academic-header`, `academic-eyebrow`, `academic-link-button`, `academic-summary`, `academic-section`, `academic-help`, `academic-section-heading`, `academic-course`, `academic-table-scroll`, `academic-outcome`, `academic-empty`, `academic-notice`, `academic-error`, `academic-year-picker`, `academic-requirement`, `academic-transcript-term`, and `academic-mandatory-candidates`. These style the corresponding page elements; they are not model/API fields. `academic-back` marks the Back link and currently inherits the scoped link styles.

The DOM IDs `academic-student-heading`, `completed-heading`, `current-heading`, `remaining-heading`, `past-heading`, `mandatory-candidates-heading`, and `transcript-heading` associate sections with accessible headings. `academic-year` associates the select and its label; `transcript` is the in-page navigation anchor. If rendering multiple feature instances simultaneously, make these IDs unique. The current page renders one instance.

## Known limitations and remaining work

At the prior read-only inspection, the configured database contained only empty `courses` and `terms` collections. This was an observation at implementation time, not a promise about the current shared database. No data or environment variables were changed.

The academic source must keep completion flags consistent with repeats, transfers, exemptions, and revoked results. The service currently treats a course as completed if any recorded result has `countsTowardCompletion: true`; it does not automatically revoke completion after a later failure. Completed courses take precedence over current registrations in the displayed sections. Confirm how the team wants to represent a student actively retaking an already completed course before integration.

Curriculum groups currently support disjoint course-count requirements. Overlapping and credit-based elective allocation require additional confirmed rules. The attendance list currently uses results/current registrations; connect a separate attendance source if years without either must appear. Source-supplied GPA and hours are trusted rather than independently reconciled against attempts.

Public policy documents and teaching/contact-hour totals do not establish every required catalogue value. In particular, conflicting DMET 502 totals were not converted into an invented credit value. Use confirmed shared data for credit hours, offering seasons, and completion rules.

Secrets remain server-side. Do not document actual `.env` values, commit `.env`, expose database connection strings to React, or return full User records. Authentication belongs to the shared backend, and URL-selected IDs do not establish authorization.

## PDF and startup integration identifiers

| Identifier | Meaning |
| --- | --- |
| `permissions.canViewMandatoryCourses` | Boolean appended to history by the controller from verified `req.user.role`. Controls staff-section visibility; the candidates endpoint independently enforces authorization. |
| `transcriptPdf` | Thin controller action that fetches the authorized transcript, renders it, and responds with a PDF attachment. |
| `buildTranscriptPdf(transcript, { fontPath })` | Returns a Promise of a PDF Buffer, without writing files. Accepts the existing transcript response data. |
| `PDFDocument`, `doc`, `chunks` | PDFKit class, document stream, and collected output buffers. |
| `fontPath`, `TRANSCRIPT_PDF_FONT_PATH` | Optional server-side path to a licensed font supporting the required scripts. Default Helvetica is suitable for Latin records; configure and verify a suitable font for names outside its glyph coverage. |
| `width`, `height`, `header`, `text` | PDF content width, measured entry height, repeated page header, and a formatted result entry. |
| `count`, `page` | Buffered PDF page count and zero-based page index used for page numbers. |
| `filename`, `pdf` | Safe attachment filename derived from validated identifiers/year and the completed PDF Buffer. |
| `TranscriptDownload`, `download` | React download component and its click handler. |
| `busy`, `setBusy`, `error`, `setError` | Download progress/error state and setters. |
| `pending`, `controller` | Ref storing the active download AbortController and its local reference. |
| `responseType` | API request option: default `json` returns unwrapped data; `blob` requires an `application/pdf` response and returns a Blob. Custom request clients must support both. |
| `blob`, `url`, `link`, `failure` | Downloaded binary data, temporary object URL, temporary anchor, and caught download error. |
| `createApp`, `academicDependencies`, `clientOrigin` | Express factory, initialized shared dependency object, and allowed frontend origin. |
| `startServer`, `integrationPath`, `initializeAcademicIntegration` | Startup function, optional shared initializer module path, and its async initialization function. |
| `app`, `server`, `listener`, `port` | Express app, running HTTP server, server pending startup, and validated listening port. |
| `loadStartup`, `initializer`, `localRequire`, `realRequire`, `indexPath` | Test-only bootstrap loader, injected initializer, controlled test require, normal require, and bootstrap source path. |
| `pdfText`, `raw`, `stream`, `run` | Test-only PDF text extraction helper and intermediate encoded content, used to check generated output rather than just renderer input. |

PDF rendering follows the [PDFKit documentation](https://pdfkit.org/docs/getting_started.html). Tests verify actual PDF signatures/text, authorization, year isolation, makeup/repeat rows, and multipage output. Interactive browser download behavior and visual PDF rendering still need checking against the integrated application and its real records.

## Gitkeep cleanup

Git tracks files, not empty folders. `.gitkeep` is a conventional placeholder, not an application dependency.

Removed redundant placeholders from `server/controllers/`, `server/middleware/`, and `server/routes/`, because those directories now contain feature source files. Retained `server/models/.gitkeep` and `server/config/.gitkeep`, because those directories are still empty apart from their placeholders. Remove those two only when real shared files are added to their respective folders.
