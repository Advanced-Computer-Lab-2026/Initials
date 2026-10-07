# Academic history, transcripts, and mandatory candidates (54–56, 61)

For the complete file inventory, variable/field dictionary, and conflict-resolution notes, see the [root README](../README.md). This file is the shorter integration reference.

This feature is developed independently for later integration with the shared backend. It adds no duplicate Mongoose models, login, finances, schedule creation, or removal-request workflow.

## Integration status

This checkout has no connected shared authentication or Mongoose models. The academic router is a factory and must be mounted by the shared application.
**The fields below are a proposed integration contract, not verified database fields.** Tests use synthetic fixtures. Live integration remains pending. Reconcile service queries with the shared models at merge time; do not create competing collections just to match this document.

## Responsibilities

- `routes/academicRoutes.js`: mounts authentication, validation, permissions, and endpoints.
- `middleware/academicAccess.js`: checks verified identity, staff role, student ownership, target type, parameters, and safe errors.
- `controllers/academicController.js`: reads validated context, calls services, returns JSON.
- `services/academicService.js`: academic history, transcripts, and mandatory-course candidate derivation.
- `tests/academic.test.js`: service and Express HTTP tests with model fakes and test-only identities.
- `../client/src/features/academic/`: reusable React page, API helper, request hook, and scoped CSS.

The entry screen uses separate `CourseProgressCard` and `YearlyTranscriptCard` components in `AcademicRecordsHome.jsx`. They open `CourseProgressPage.jsx` (54) and `YearlyTranscriptPage.jsx` (55), respectively. Those pages use `AcademicHistory.jsx` and `AcademicTranscript.jsx`; `AcademicShared.jsx` supplies reusable tables/status messages. Styles use the project's dark-green, sage, and mint palette; see the root README for color tokens and component props.

## Mounting the router

Startup now accepts a shared integration initializer at `server/config/academicIntegration.js`. It must export an async function that connects the real database and returns the dependencies in the router example below. `server/index.js` waits for it and `server/app.js` mounts the router. Without that module, the host reports `academic: 'not-configured'` in health and continues to return 503 for academic requests. Missing shared models/authentication remain a live-integration blocker; there is no authentication bypass. See the root README for initialization details.

```js
const { createAcademicRouter } = require('./routes/academicRoutes')

// Supply your team's existing imports and verified authentication middleware.
app.use('/api/academic', createAcademicRouter({
  models: { Student, User, Course, Term, CourseResult, Registration, Curriculum },
  authenticate,
  // Adapt the team's mandatory-course-removal records; return only approved course IDs.
  getApprovedMandatoryCourseIds,
}))
```

`getApprovedMandatoryCourseIds(student, candidateCourseIds)` is an integration adapter, not a new model. It must query the shared mandatory-course removal workflow and return approved course IDs from the supplied candidates. The candidates endpoint returns a safe incomplete-data error if this adapter is not connected.

There is no fallback identity or development authentication bypass. Authentication must verify the session/token, check current account activation, and set:

```js
req.user = {
  active: true,
  role: 'advising-student', // or 'advisor' / 'coordinator'
  studentId: studentDocument._id, // required for students; NOT the printed GUC number
}
```

Normalize shared role names in verified authentication integration if they differ. Never set identity from unverified headers, request bodies, or URL parameters. Advisors and Coordinators can access any advising student. Normal Students and Administrators are not authorized roles for 54–55.

## Proposed model contract to reconcile at merge time

All models have `_id`; references are ObjectIds. The shared Mongoose schemas own validation and relationships. The feature selects only fields needed for display.

| Model | Fields read |
| --- | --- |
| Student | `studentId` (display number), `fullName`, `studentType: 'advising'`, `major`, `currentSemester` (positive integer), `advisor` (User reference or null), `gpa` (stored number or explicit null), `completedHours` (stored nonnegative number), `curriculum` (reference) |
| User | `fullName`, `email` for the assigned advisor |
| Course | `code`, `name`, `creditHours` (nonnegative number), `prerequisites` (Course references), `offeringSeasons` (nonempty Winter/Spring/Summer array) |
| Term | `academicYear` (consecutive `YYYY-YYYY`), `season` (Winter/Spring/Summer) |
| CourseResult | `student`, `course`, `term`, `attemptNumber` (positive integer), `examType` (regular/first-makeup/second-makeup), `finalGrade` (string, number, or explicit null), `outcome` (passed/failed/incomplete/withdrawn/exempt), `countsTowardCompletion` (explicit source-supplied boolean) |
| Registration | `student`, `course`, `term`, `status: 'current'` for active registrations |
| Curriculum | `requirements`: array of `{ key, label, requiredCount, courseIds }` |

A core requirement has one Course reference and `requiredCount: 1`. An elective group has candidate courses and a confirmed required count. This contract supports disjoint, count-based groups. Overlapping or credit-based elective requirements need the team's allocation rules before integration. Overlapping pools are rejected instead of double-counted.

`countsTowardCompletion` is authoritative data, not a new grading rule. The academic source must maintain it consistently with repeats, exemptions, transfers, and revoked results. A later failure does not automatically revoke a prior accepted completion. Every historical attempt is preserved. `finalGrade` means the resulting course grade, not a makeup exam mark. Missing required data returns 409 rather than fabricated values.

GPA and completed hours are displayed from stored records. No competing calculator or contact-hour conversion is introduced. Null GPA displays “Not available”; missing GPA is incomplete data. Credit hours and offering seasons must come from the confirmed catalogue, not inferred semester numbers or the spreadsheet's conflicting DMET 502 totals.

## API

All GET paths are relative to `/api/academic` and require verified authentication:

- `/students/:studentId/history`: summary, completed courses with all attempts, current courses, remaining requirements, and other past attempts.
- `/students/:studentId/academic-years`: unique attended years, newest first.
- `/students/:studentId/transcripts/:academicYear`: selected year's Winter/Spring/Summer results, including all makeup and repeat attempts.
- `/students/:studentId/transcripts/:academicYear/pdf`: direct PDF attachment generated by PDFKit from the same authorized transcript service; ownership and year validation run before rendering.
- `/students/:studentId/mandatory-courses`: staff-only failed and unattended candidates, with approved removals excluded. Unattended means a course in an all-required curriculum group from an earlier semester with no attempts or current registration. Elective choice pools are not treated as unattended candidates.

`:studentId` is a Student ObjectId or `me` resolved from verified identity. A URL target is never proof of permission. Attended years come from result records and current registrations. If the shared project has attendance without either, connect that separate attendance source before release. An attended year without results has empty `terms`; an unattested year returns 404. Transcripts do not recalculate GPA.

Success: `{ data: ... }`. Errors: `{ error: { code, message } }`. Cache-Control is `private, no-store`.
401: missing/inactive identity; 403: role/ownership/student-type restriction; 400: invalid ID/year; 404: missing student/unattended year; 409: incomplete data; 500: sanitized unexpected failure.

Example flow: React requests `/api/academic/students/me/history` → route invokes shared authentication → middleware validates identity and authorizes the target → controller calls `history` → service queries the supplied Mongoose models → MongoDB supplies records → service groups courses → controller returns JSON → React renders the summary and course sections.

## React integration

The starter App provides separate `/course-progress` and `/transcript` pages, each accepting an optional `studentId` query parameter for staff deep links. `/academic-history` remains a course-progress alias. Root provides two entry cards and an explicit Back destination that preserves the selected student. Replace starter navigation with the team's student-details link at merge time:

```jsx
<CourseProgressPage
  studentId={selectedStudent._id}
  backHref={`/students/${selectedStudent._id}`}
  backLabel="Back to student details"
/>
```

An optional stable `request(path, { signal, responseType })` prop can reuse the team's authenticated API client. The default helper sends same-origin cookies. No credentials belong in React. Vite proxies `/api` to localhost:5000; align this with the shared server port. Production must route `/api` to Express and serve the SPA for its page URLs.

History and year-list errors are independent. Changing students clears prior records. Changing years aborts obsolete requests and ignores late results. Loading, empty, permission-error, missing-grade, unassigned-advisor, and retry states are included.

The mandatory section is shown only when the history response includes `permissions.canViewMandatoryCourses: true`, computed from verified identity. Failed courses stay mandatory when re-registered until completed or approved for removal. All-required groups (`requiredCount === courseIds.length`) support unattended classification, including groups containing several courses; optional pools are not guessed as mandatory.

`TranscriptDownload.jsx` requests a PDF Blob and triggers a file download with progress/error feedback. Custom API clients supplied as `request` must support `{ responseType: 'blob', signal }` for this endpoint. A student/year change cancels an obsolete download. The renderer wraps long entries and paginates; default font is Helvetica. For names outside its character coverage, configure `TRANSCRIPT_PDF_FONT_PATH` to an existing, licensed TTF/OTF font with the needed glyphs and verify the relevant script's rendering before release. The font path is server-side only; missing/invalid configured fonts yield a safe error.

## Verification and remaining work

Run `npm.cmd test` in `server`, and `npm.cmd test` / `npm.cmd run lint` / `npm.cmd run build` in `client` (use `npm` in other shells). Verified: 23 shared backend tests plus 4 local-only demo tests (27 locally), 6 frontend API tests, clean lint, and production build. The root `.gitignore` excludes `server/demo/` and `server/tests/demo.test.js`; a fresh clone includes only the 23 shared backend tests. See [the root README](../README.md#local-demo-and-git-exclusions) for optional local demo instructions. HTTP tests use fake model queries, not real MongoDB; they do not validate shared schemas or real authentication. Interactive browser behavior has not been tested.

Before release: integrate shared authentication and models, reconcile this contract and completion/curriculum rules, populate confirmed records, then verify MongoDB endpoints and browser flows with two students, an advisor, and a coordinator. No merge, commit, database writes, or environment-file changes are performed by this feature.
