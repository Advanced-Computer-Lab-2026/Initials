# Student Workflow Status — Attributes & Variables

Reference for everything added on the `feature/student-workflow-status` branch. It covers:

- **Workflow status list:** all students with their workflow status
- **Student search:** search by student ID, full name or GUC email
- **Filters (requirement 8):** filter by student type, assigned Advisor, major, current semester, academic standing, workflow status, blocking step and account status
- **Student details (requirement 9):** select a student from the search or filter results to open their details

---

## 1. Environment variables

| Variable | Where | Default | Purpose |
|---|---|---|---|
| `MONGODB_URI` | `server/.env` | — (required) | MongoDB connection string used by `connectDB()` |
| `PORT` | `server/.env` | `5000` | Port the Express server listens on |
| `VITE_API_URL` | `client/.env` | `http://localhost:5000` | Base URL the client uses to call the API |

---

## 2. Database models

### `Student` (`server/models/Student.js`)

Saved in its own collection, **`workflow_students`**, in the team database. It doesn't use the team's `students` collection because another branch's `Student` model stores different fields there (for example `email` instead of `gucEmail`) and has its own unique `email` index.

**Constants**

| Name | Value |
|---|---|
| `ACADEMIC_STANDINGS` | `['Good Academic Standing', 'Probation']` |
| `ACCOUNT_STATUSES` | `['active', 'inactive']` |

These match the values in the team's other `Student` model, so the two stay compatible.

**Attributes**

| Attribute | Type | Rules |
|---|---|---|
| `fullName` | String | required, trimmed |
| `gucEmail` | String | required, unique, lowercase, trimmed, must end in `guc.edu.eg` |
| `studentId` | String | required, unique, trimmed |
| `studentType` | String | required, one of `STUDENT_TYPES` (`Normal`, `Advising`) |
| `major` | String | required, trimmed |
| `currentSemester` | Number | required, min `1` |
| `academicStanding` | String | one of `ACADEMIC_STANDINGS`, default `'Good Academic Standing'` |
| `accountStatus` | String | one of `ACCOUNT_STATUSES`, default `'active'` |
| `advisor.name` | String | trimmed. Only Advising students have an advisor |
| `advisor.email` | String | lowercase, trimmed |
| `createdAt` / `updatedAt` | Date | automatic (`timestamps: true`) |

### `WorkflowAction` (`server/models/WorkflowAction.js`)

One document per completed step in a student's workflow. Saved in the `workflowactions` collection.

| Attribute | Type | Rules |
|---|---|---|
| `student` | ObjectId → `Student` | required |
| `action` | String | required, one of `ALL_ACTIONS` |
| `completedAt` | Date | required, defaults to `Date.now` |
| `performedBy.name` | String | trimmed |
| `performedBy.role` | String | trimmed |
| `createdAt` / `updatedAt` | Date | automatic (`timestamps: true`) |

- **Index:** `{ student: 1, completedAt: -1 }`
- **Pre-validate hook:** rejects the document if the student doesn't exist or if `action` isn't valid for that student's `studentType`.

---

## 3. Workflow service (`server/services/workflowStatus.js`)

The workflow status is **not stored**. It is worked out from the student's latest completed `WorkflowAction`, so Advisors can't overwrite it manually.

### Constants

| Name | Value / meaning |
|---|---|
| `STUDENT_TYPES` | `['Normal', 'Advising']` |
| `WORKFLOWS` | Maps each student type to its `initial` state and its `actions` (each with a `status` and a `blockingStep`) |
| `ALL_ACTIONS` | Every action key from both workflows combined |

### Normal workflow

| Action | `status` | `blockingStep` |
|---|---|---|
| *(initial)* | `null` (shown as "No schedule yet") | Schedule assignment |
| `SCHEDULE_ASSIGNED` | Schedule Assigned | — |
| `SWAP_REQUESTED` | Swap Request Open | Swap request completion |
| `SWAP_COMPLETED` | Swap Completed | — |
| `SWAP_WITHDRAWN` | Swap Withdrawn | — |
| `SWAP_EXPIRED` | Swap Expired | — |

### Advising workflow

| Action | `status` | `blockingStep` |
|---|---|---|
| *(initial)* | Not Started | Advisor drafts schedule |
| `DRAFT_SAVED` | Draft | Advisor sends schedule for student review |
| `SENT_FOR_REVIEW` | Ready for Student Review | Student reviews schedule |
| `CHANGE_REQUESTED` | Change Request Pending | Advisor handles change request |
| `STUDENT_ACCEPTED` | Pending Approval | Schedule approval |
| `APPROVED` | Awaiting Payment Choice | Student chooses payment option |
| `PAYMENT_DEFERRED` | Deferred to Next Installment | Next installment payment |
| `PAYMENT_CHOSEN` | Ready to Process | Administration processes schedule |
| `PROCESSED` | Processed | — |
| `REOPENED` | Reopened | Advisor revises schedule |

### Functions

| Function | Parameters | Returns |
|---|---|---|
| `isValidAction` | `studentType`, `action` | `true` if the action belongs to that type's workflow |
| `getWorkflowState` | `studentType`, `latestAction` | `{ status, blockingStep }`. Falls back to `initial` |
| `getStatuses` | `studentType` | Unique list of non-null statuses for that type |

---

## 4. API

All routes are in `server/routes/studentRoutes.js`, mounted at `/api/students`, with handlers in `server/controllers/studentController.js`.

| Method & path | Controller | Purpose |
|---|---|---|
| `GET /api/students/workflow-status` | `listStudentWorkflowStatuses` | All students with their workflow status |
| `GET /api/students/search?q=<term>` | `searchStudents` | Search by student ID, full name or GUC email |
| `GET /api/students/:id` | `getStudentDetails` | One student's details and completed workflow actions |

`/:id` is registered last so it doesn't catch `/workflow-status` or `/search`.

### Access

All three routes allow only the `coordinator` and `admin` roles.

| Header | Values |
|---|---|
| `x-user-role` | `coordinator` or `admin` (anything else → `403 { message: 'Access denied' }`) |

> TEMPORARY: `requireRole(...roles)` (`server/middleware/requireRole.js`) reads the role from this header. Replace it with the real auth middleware once authentication is merged into main.

### Student row

`/workflow-status` and `/search` return an array of these rows, sorted by `fullName`. `/:id` returns one row plus `history`.

| Field | Source |
|---|---|
| `id` | `student._id` |
| `fullName` | Student |
| `gucEmail` | Student |
| `studentId` | Student |
| `studentType` | Student |
| `major` | Student |
| `currentSemester` | Student |
| `academicStanding` | Student |
| `accountStatus` | Student |
| `advisor` | `{ name, email }`, or `null` if there's no advisor name |
| `workflowStatus` | From `getWorkflowState` (may be `null`) |
| `blockingStep` | From `getWorkflowState` (may be `null`) |
| `lastUpdatedAt` | Latest action's `completedAt`, otherwise `student.updatedAt` |

### `GET /api/students/workflow-status`

**Errors:** `500 { message: 'Failed to load students' }`

### `GET /api/students/search?q=<term>`

| Query parameter | Meaning |
|---|---|
| `q` | Student ID, full name or GUC email. Partial match, not case-sensitive. Special characters such as `.*` are treated as plain text |

Returns at most `SEARCH_LIMIT` (50) rows.

| Status | Body |
|---|---|
| `400` | `{ message: 'Enter a student ID, full name or GUC email' }` when `q` is missing or empty |
| `500` | `{ message: 'Failed to search students' }` |

### `GET /api/students/:id`

| Path parameter | Meaning |
|---|---|
| `id` | The student's MongoDB `_id` (the `id` field of a row) |

Returns the student row plus:

| Field | Meaning |
|---|---|
| `history` | Completed workflow actions, oldest first |
| `history[].id` | The action's `_id` |
| `history[].action` | Action key, e.g. `DRAFT_SAVED` |
| `history[].status` | Status the student moved to after this action |
| `history[].completedAt` | When the action was completed |
| `history[].performedBy` | `{ name, role }`, or `null` if no name was saved |

| Status | Body |
|---|---|
| `404` | `{ message: 'Student not found' }` when `id` isn't a valid id or no student has it |
| `500` | `{ message: 'Failed to load student' }` |

### Controller constants, helpers and variables

| Name | Meaning |
|---|---|
| `SEARCH_LIMIT` | `50`, the most rows the search returns |
| `getLatestActions(studentIds?)` | Returns a `Map` from student id → `{ action, completedAt }` of their latest action. Pass `studentIds` to only look up those students |
| `toStudentRow(student, latest)` | Builds one student row (fields listed above), using `getWorkflowState` |
| `escapeRegex(text)` | Escapes regex special characters so the search term is matched as plain text |
| `students` | Students found (all of them for the list, the matches for the search) |
| `latestByStudent` | Result of `getLatestActions` |
| `q` | The trimmed search term |
| `pattern` | Case-insensitive `RegExp` built from `q`, matched against `studentId`, `fullName` and `gucEmail` |
| `student` | In `getStudentDetails`: the student found by `req.params.id` |
| `actions` | In `getStudentDetails`: all the student's workflow actions, sorted by `completedAt` (oldest first) |
| `latest` | In `getStudentDetails`: the last item of `actions`, used for the current status |

### Server variables (`server/index.js`)

| Variable | Meaning |
|---|---|
| `app` | Express app (exported) |
| `PORT` | `process.env.PORT \|\| 5000` |
| `studentRoutes` | Mounted at `/api/students` |

---

## 5. Seed data (`server/seed/studentWorkflowSeed.js`)

Run with `node seed/studentWorkflowSeed.js` from `server/`. It writes to the `workflow_students` and `workflowactions` collections. It only touches the sample students below (matched by `studentId`) and replaces their actions.

| Variable | Meaning |
|---|---|
| `sara` | Advisor `{ name: 'Dr. Sara Adel', email: 'sara.adel@guc.edu.eg' }` |
| `ahmed` | Advisor `{ name: 'Dr. Ahmed Fathy', email: 'ahmed.fathy@guc.edu.eg' }` |
| `samples` | List of `{ student, actions }` |
| `start` | Timestamp of the first action. Actions are spaced 1 hour apart |

| Name | `studentId` | Type | Major | Sem | Standing | Account | Advisor | Actions → resulting status |
|---|---|---|---|---|---|---|---|---|
| Omar Hassan | 58-1001 | Normal | Computer Science | 5 | Good Academic Standing | active | — | → Schedule Assigned |
| Mariam Khaled | 58-1002 | Normal | Engineering | 3 | Probation | active | — | → Swap Request Open |
| Youssef Ali | 58-1003 | Normal | Management | 7 | Good Academic Standing | inactive | — | → Swap Completed |
| Nour Ibrahim | 58-2001 | Advising | Computer Science | 6 | Good Academic Standing | active | Dr. Sara Adel | (none) → Not Started |
| Karim Mostafa | 58-2002 | Advising | Engineering | 4 | Probation | active | Dr. Ahmed Fathy | → Change Request Pending |
| Laila Samir | 58-2003 | Advising | Pharmacy | 8 | Good Academic Standing | active | Dr. Sara Adel | → Deferred to Next Installment |

---

## 6. Client — Pages

Run `npm run dev` in `client/`, then open:

| Page | Address | Entry file → component |
|---|---|---|
| Workflow status list + filters | `http://localhost:5173/student-workflow.html` | `src/features/student-workflow/main.jsx` → `<StudentWorkflowList />` |
| Student search | `http://localhost:5173/student-search.html` | `src/features/student-search/main.jsx` → `<StudentSearch />` |
| Student details | `http://localhost:5173/student-details.html?id=<id>` | `src/features/student-details/main.jsx` → `<StudentDetails />` |

All three pages use `studentWorkflow.css`, so they share the same colours and `sw-*` classes.

---

## 7. Client — Shared files (`src/features/student-workflow/`)

### `studentWorkflowApi.js`

| Name | Meaning |
|---|---|
| `API_URL` | `import.meta.env.VITE_API_URL \|\| 'http://localhost:5000'` |
| `getJson(path, role)` | Internal helper. Sends a GET request with the `x-user-role` header and returns the JSON. Throws using the server's `message` if the request fails |
| `fetchStudentWorkflowStatuses(role = 'coordinator')` | Calls `GET /api/students/workflow-status` |
| `fetchStudentDetails(id, role = 'coordinator')` | Calls `GET /api/students/:id` |

### `studentFormat.js`

| Name | Meaning |
|---|---|
| `dateFormat` | `Intl.DateTimeFormat('en-GB')`, medium date + short time |
| `formatDate(value)` | Formats a date with `dateFormat`, or returns `'—'` if there's no value |
| `detailsUrl(id)` | Returns `/student-details.html?id=<id>`, the address of a student's details page |

### `StudentTable.jsx`

The student table used by both the list and the search page.

| Prop / name | Meaning |
|---|---|
| `students` (prop) | Rows to show |
| `emptyMessage` (prop) | Text shown when `students` is empty |
| `COLUMN_COUNT` | `12`, used so the empty message spans the whole table |

**Columns:** Full name, GUC email, Student ID, Type, Major, Semester, Academic standing, Account status, Advisor, Workflow status, Blocking step, Last update.

- Clicking a row, or the student's name link, opens their details page (`detailsUrl(s.id)`).
- A `null` `workflowStatus` is shown as **"No schedule yet"**.
- A missing advisor, academic standing, account status, blocking step or date is shown as **"—"**.

---

## 8. Client — Workflow status list and filters (`StudentWorkflowList.jsx`)

### Constants

| Name | Meaning |
|---|---|
| `ALL` | `'All'`, the value of every dropdown's "All …" option |
| `FILTERS` | List of the 8 filters (below). Each has `key`, `label`, `all` (text of the "All …" option), `value(student)` and optionally `numeric` |
| `NO_FILTERS` | Every filter set to `ALL`, used by **Clear filters** |

### Filters

`key` is also the URL parameter name.

| `key` | `label` | `value(student)` |
|---|---|---|
| `type` | Student type | `studentType` |
| `advisor` | Assigned Advisor | `advisor.name`, or `'No advisor'` |
| `major` | Major | `major` |
| `semester` | Current semester | `currentSemester` as text (`numeric: true`, so options sort 1, 2, … 10) |
| `standing` | Academic standing | `academicStanding`, or `'Not set'` |
| `status` | Workflow status | `workflowStatus`, or `'No schedule yet'` |
| `blocking` | Blocking step | `blockingStep`, or `'None'` |
| `account` | Account status | `accountStatus`, or `'Not set'` |

### State

| State | Initial | Meaning |
|---|---|---|
| `students` | `[]` | Rows loaded from the API |
| `loading` | `true` | Shows "Loading students…" |
| `error` | `''` | Error message to show |
| `search` | From URL `q`, else `''` | Search text. Matches name, email or ID only (use the dropdowns for the other fields) |
| `filters` | From the URL, else `ALL` for each | Object of the selected value for each filter `key` |

### Other names

| Name | Meaning |
|---|---|
| `readUrlState()` | Reads `search` and `filters` from the page address when the page opens |
| `matchesSearch(student, term)` | `true` if the full name, GUC email or student ID contains `term` |
| `passes(student, skipKey)` | `true` if the student matches every selected filter except `skipKey` |
| `searched` | Students matching the search text |
| `options` | For each filter, the values that still have students under the other filters (plus the selected value) |
| `visible` | Students matching the search and all filters |
| `hasActiveFilters` | `true` if there's search text or any filter isn't `ALL`. Turns on **Clear filters** |
| `setFilter(key, value)` | Changes one filter |
| `clearFilters()` | Clears the search and resets all filters |

The search text and filters are written to the address bar (for example `?standing=Probation&type=Advising`) with `history.replaceState`. When you open a student and press Back, the same filtered list comes back.

---

## 9. Client — Student search (`src/features/student-search/`)

### `studentSearchApi.js`

| Name | Meaning |
|---|---|
| `API_URL` | `import.meta.env.VITE_API_URL \|\| 'http://localhost:5000'` |
| `searchStudents(query, role = 'coordinator')` | Calls `GET /api/students/search?q=<query>` with the `x-user-role` header. Throws using the server's `message` if the request fails |

### `StudentSearch.jsx`

| Name | Meaning |
|---|---|
| `initialQuery` | The `q` value in the page address when the page opens. If set, the search runs straight away |

**State**

| State | Initial | Meaning |
|---|---|---|
| `query` | `initialQuery` | Text in the search box |
| `results` | `null` | Students returned. `null` means no search has run yet, so no table is shown |
| `searchedFor` | `''` | The term of the last successful search, shown in "N students found for “…”" |
| `loading` | `true` if `initialQuery` is set, else `false` | `true` while searching. The button shows "Searching…" and is disabled |
| `error` | `''` | Error message to show (for example when the box is empty) |

**Other names**

| Name | Meaning |
|---|---|
| `loadResults(term)` | Runs the search and saves `term` in the address bar (`?q=<term>`) |
| `handleSubmit` | Runs the search when the form is submitted (Search button or Enter) |
| `term` | The trimmed `query`. An empty term shows the error instead of searching |

Results use `StudentTable`, so they show the same 12 columns and open the details page when clicked. With no matches it shows **"No students match this search."**

### `studentSearch.css`

| Class | Look |
|---|---|
| `ss-button` | Search button: `--green-800` background with `--green-100` text. `--green-700` on hover. `--green-300` when disabled |

---

## 10. Client — Student details (`src/features/student-details/`)

### `StudentDetails.jsx`

| Name | Meaning |
|---|---|
| `studentId` | The `id` value in the page address (`?id=<id>`) |
| `goBack()` | Goes back to the list or search results the student was opened from (keeping their filters). If the page was opened directly, goes to the workflow list instead |
| `fields` | List of `[label, value]` pairs shown in the "Student details" card |

**State**

| State | Initial | Meaning |
|---|---|---|
| `student` | `null` | The student returned by `fetchStudentDetails` |
| `loading` | `true` if `studentId` is set | Shows "Loading student…" |
| `error` | `'No student selected'` if there's no `studentId`, else `''` | Error message to show |

**What the page shows**

- **← Back to students** button
- **Header:** full name, student ID, student type and the workflow status badge
- **Student details card:** GUC email, Student ID, Student type, Major, Current semester, Academic standing, Account status, Assigned Advisor (name and email), Blocking step, Last update
- **Completed workflow actions table:** #, Action, Resulting status, Performed by, Completed at. If there are none: "No workflow actions completed yet."
- The browser tab title becomes `<full name> · Student Details`

### `studentDetails.css`

| Class | Use |
|---|---|
| `sd-back` | Spacing under the Back button |
| `sd-header` | Header layout with the name on the left and the status badge on the right |
| `sd-status` | Larger status badge |
| `sd-card` | White card with a `--green-300` border |
| `sd-fields` | Grid of label/value pairs. Labels (`dt`) in `--green-700`, values (`dd`) in `--green-950` |

---

## 11. Styling (`src/features/student-workflow/studentWorkflow.css`)

### Colour variables

| Variable | Hex |
|---|---|
| `--green-950` | `#051f20` |
| `--green-900` | `#0b2b26` |
| `--green-800` | `#163832` |
| `--green-700` | `#235347` |
| `--green-300` | `#8eb69b` |
| `--green-100` | `#daf1de` |

Error text uses `#b91c1c`.

### Classes

| Class | Use |
|---|---|
| `sw-page` | Page container (max width 1400px) |
| `sw-header` | Dark green gradient header |
| `sw-filters` | Row with the search box and button |
| `sw-filter-grid` | Grid of the 8 filter dropdowns, each with a label |
| `sw-button-secondary` | White outlined button (Clear filters, Back to students) |
| `sw-count` | "Showing N of M students" / "N students found" text |
| `sw-message` | Loading and info messages |
| `sw-error` | Red error text |
| `sw-table-wrap` | Scrollable box around a table |
| `sw-table` | Student and history tables |
| `sw-row-link` | Clickable table row. The name link is bold `--green-800` and underlined on hover |
| `sw-status` | Rounded workflow status badge |
| `sw-empty` | "No students match…" row |
