# Student Workflow Status — Attributes & Variables

Reference for everything added on the `feature/student-workflow-status` branch.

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

| Attribute | Type | Rules |
|---|---|---|
| `fullName` | String | required, trimmed |
| `gucEmail` | String | required, unique, lowercase, trimmed, must end in `guc.edu.eg` |
| `studentId` | String | required, unique, trimmed |
| `studentType` | String | required, one of `STUDENT_TYPES` (`Normal`, `Advising`) |
| `major` | String | required, trimmed |
| `currentSemester` | Number | required, min `1` |
| `advisor.name` | String | trimmed. Only Advising students have an advisor |
| `advisor.email` | String | lowercase, trimmed |
| `createdAt` / `updatedAt` | Date | automatic (`timestamps: true`) |

### `WorkflowAction` (`server/models/WorkflowAction.js`)

One document per completed step in a student's workflow.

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

The workflow status is **not stored**. It is worked out from the student's latest `WorkflowAction`.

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

### `GET /api/students/workflow-status`

- **Route:** `server/routes/studentRoutes.js`
- **Controller:** `listStudentWorkflowStatuses` (`server/controllers/studentController.js`)
- **Allowed roles:** `coordinator`, `admin`

**Request header**

| Header | Values |
|---|---|
| `x-user-role` | `coordinator` or `admin` (anything else → `403 Access denied`) |

> TEMPORARY: `requireRole` (`server/middleware/requireRole.js`) reads the role from this header. Replace it with the real auth middleware once authentication is merged into main.

**Response:** an array of rows, sorted by `fullName`

| Field | Source |
|---|---|
| `id` | `student._id` |
| `fullName` | Student |
| `gucEmail` | Student |
| `studentId` | Student |
| `studentType` | Student |
| `major` | Student |
| `currentSemester` | Student |
| `advisor` | `{ name, email }`, or `null` if there's no advisor name |
| `workflowStatus` | From `getWorkflowState` (may be `null`) |
| `blockingStep` | From `getWorkflowState` (may be `null`) |
| `lastUpdatedAt` | Latest action's `completedAt`, otherwise `student.updatedAt` |

**Errors:** `500 { message: 'Failed to load students' }`

### `GET /api/students/search?q=<term>`

- **Route:** `server/routes/studentRoutes.js`
- **Controller:** `searchStudents` (`server/controllers/studentController.js`)
- **Allowed roles:** `coordinator`, `admin` (same `x-user-role` header as above)

**Query parameter**

| Parameter | Meaning |
|---|---|
| `q` | Student ID, full name or GUC email. Partial match, not case-sensitive. Special characters such as `.*` are treated as plain text |

**Response:** same row fields as `/workflow-status`, sorted by `fullName`, at most `SEARCH_LIMIT` (50) rows.

**Errors**

| Status | Body |
|---|---|
| `400` | `{ message: 'Enter a student ID, full name or GUC email' }` when `q` is missing or empty |
| `403` | `{ message: 'Access denied' }` when the role isn't allowed |
| `500` | `{ message: 'Failed to search students' }` |

### Controller constants, helpers and variables

| Name | Meaning |
|---|---|
| `SEARCH_LIMIT` | `50`, the most rows the search returns |
| `getLatestActions(studentIds?)` | Returns a `Map` from student id → `{ action, completedAt }` of their latest action. Pass `studentIds` to only look up those students |
| `toStudentRow(student, latest)` | Builds one response row (fields listed above), using `getWorkflowState` |
| `escapeRegex(text)` | Escapes regex special characters so the search term is matched as plain text |
| `students` | Students found (all of them for the list, the matches for the search) |
| `latestByStudent` | Result of `getLatestActions` |
| `q` | The trimmed search term |
| `pattern` | Case-insensitive `RegExp` built from `q`, matched against `studentId`, `fullName` and `gucEmail` |

### Server variables (`server/index.js`)

| Variable | Meaning |
|---|---|
| `app` | Express app (exported) |
| `PORT` | `process.env.PORT \|\| 5000` |
| `studentRoutes` | Mounted at `/api/students` |

---

## 5. Seed data (`server/seed/studentWorkflowSeed.js`)

Run with `node seed/studentWorkflowSeed.js` from `server/`. It writes to the `workflow_students` and `workflowactions` collections and only touches the sample students below (matched by `studentId`) and replaces their actions.

| Variable | Meaning |
|---|---|
| `advisor` | `{ name: 'Dr. Sara Adel', email: 'sara.adel@guc.edu.eg' }` |
| `samples` | List of `{ student, actions }` |
| `start` | Timestamp of the first action. Actions are spaced 1 hour apart |

| Name | `studentId` | Type | Major | Sem | Actions → resulting status |
|---|---|---|---|---|---|
| Omar Hassan | 58-1001 | Normal | Computer Science | 5 | → Schedule Assigned |
| Mariam Khaled | 58-1002 | Normal | Engineering | 3 | → Swap Request Open |
| Youssef Ali | 58-1003 | Normal | Management | 7 | → Swap Completed |
| Nour Ibrahim | 58-2001 | Advising | Computer Science | 6 | (none) → Not Started |
| Karim Mostafa | 58-2002 | Advising | Engineering | 4 | → Change Request Pending |
| Laila Samir | 58-2003 | Advising | Pharmacy | 8 | → Deferred to Next Installment |

---

## 6. Client — Workflow status list

Entry page: `client/student-workflow.html` → `src/features/student-workflow/main.jsx` → `<StudentWorkflowList />`

### `studentWorkflowApi.js`

| Name | Meaning |
|---|---|
| `API_URL` | `import.meta.env.VITE_API_URL \|\| 'http://localhost:5000'` |
| `fetchStudentWorkflowStatuses(role = 'coordinator')` | Calls `GET /api/students/workflow-status` with the `x-user-role` header. Throws using the server's `message` if the request fails |

### `StudentWorkflowList.jsx`

**State**

| State | Initial | Meaning |
|---|---|---|
| `students` | `[]` | Rows loaded from the API |
| `loading` | `true` | Shows "Loading students…" |
| `error` | `''` | Error message to show |
| `search` | `''` | Search text. Matches name, email or ID only, not type or status (use the dropdowns for those) |
| `type` | `'All'` | Student type filter: `All` / `Normal` / `Advising` |
| `status` | `'All'` | Workflow status filter |

**Other variables**

| Name | Meaning |
|---|---|
| `dateFormat` | `Intl.DateTimeFormat('en-GB')`, medium date + short time |
| `statusOptions` | Sorted unique statuses for the selected type |
| `visible` | Students after search, type and status filters |
| `handleTypeChange` | Sets `type` and resets `status` to `'All'` |

A `null` `workflowStatus` is shown as **"No schedule yet"**. A missing advisor, blocking step or date is shown as **"—"**.

**Table columns:** Full name, GUC email, Student ID, Type, Major, Semester, Advisor, Workflow status, Blocking step, Last update.

### `studentWorkflow.css`

**Colour variables**

| Variable | Hex |
|---|---|
| `--green-950` | `#051f20` |
| `--green-900` | `#0b2b26` |
| `--green-800` | `#163832` |
| `--green-700` | `#235347` |
| `--green-300` | `#8eb69b` |
| `--green-100` | `#daf1de` |

Error text uses `#b91c1c`.

**Class names:** `sw-page`, `sw-header`, `sw-filters`, `sw-count`, `sw-message`, `sw-error`, `sw-table-wrap`, `sw-table`, `sw-status`, `sw-empty`

---

## 7. Client — Student search

Entry page: `client/student-search.html` → `src/features/student-search/main.jsx` → `<StudentSearch />`

Open it at `http://localhost:5173/student-search.html` while `npm run dev` is running.

### `studentSearchApi.js`

| Name | Meaning |
|---|---|
| `API_URL` | `import.meta.env.VITE_API_URL \|\| 'http://localhost:5000'` |
| `searchStudents(query, role = 'coordinator')` | Calls `GET /api/students/search?q=<query>` with the `x-user-role` header. Throws using the server's `message` if the request fails |

### `StudentSearch.jsx`

**State**

| State | Initial | Meaning |
|---|---|---|
| `query` | `''` | Text in the search box |
| `results` | `null` | Students returned. `null` means no search has run yet, so no table is shown |
| `searchedFor` | `''` | The term of the last successful search, shown in "N students found for “…”" |
| `loading` | `false` | `true` while searching. The button shows "Searching…" and is disabled |
| `error` | `''` | Error message to show (for example when the box is empty) |

**Other variables**

| Name | Meaning |
|---|---|
| `dateFormat` | `Intl.DateTimeFormat('en-GB')`, medium date + short time |
| `handleSubmit` | Runs the search when the form is submitted (Search button or Enter) |
| `term` | The trimmed `query`. An empty term shows the error instead of searching |

The results table has the same 10 columns and the same "No schedule yet" / "—" rules as the workflow list. With no matches it shows **"No students match this search."**

### Styling

The page imports `../student-workflow/studentWorkflow.css`, so it uses the same colour variables and the `sw-*` classes (`sw-page`, `sw-header`, `sw-filters`, `sw-count`, `sw-message`, `sw-error`, `sw-table-wrap`, `sw-table`, `sw-status`, `sw-empty`).

`studentSearch.css` adds one class:

| Class | Look |
|---|---|
| `ss-button` | Search button: `--green-800` background with `--green-100` text. `--green-700` on hover. `--green-300` when disabled |
