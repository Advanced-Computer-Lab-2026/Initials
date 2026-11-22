# Slot-Change Requests — Attributes & Variables

Reference for everything added on the `feature/req-40-42-student-slot-change-requests` and `feature/req-43-47-staff-slot-change-inbox` branches (both started from `sprint1-final`, merged as `feature/req-40-47-slot-change-requests-merged`):

- **Reqs 40–42 (Advising students):** submit a request to change one assigned lecture, tutorial or lab slot, view their requests with statuses and the advisor's response, and withdraw a pending request.
- **Reqs 43–47 (Advisors and coordinators):** an inbox of slot-change requests with search, filters (status, advisor, course, submission dates), request details, and a comparison of the current slot with the other slots of the same component, showing remaining seats and timetable clashes.

Only **Advising** students use slot-change requests. Normal students use whole-schedule swap requests instead (see `SWAP_REQUESTS_README.md`).

No new environment variables are needed.

---

## 1. Business rules

### Reqs 40–42: student side

| Rule | Where it is enforced |
|---|---|
| Only signed-in **Advising** students | `authorizeRoles('student')` in the routes, then `requireAdvisingStudent` checks `studentType === 'Advising'` |
| Only **before** the term's `advisingDeadline` | `createMySlotChangeRequest` (`409` once `advisingDeadline <= now`) |
| Only while the student's workflow status is **Ready for Student Review** | `createMySlotChangeRequest`, using `getLatestActions` + `getWorkflowState('Advising', …)` |
| The student must have a schedule in the term | `createMySlotChangeRequest` looks up `StudentSchedule` |
| The slot must be **assigned to the student** in that course and component | `createMySlotChangeRequest` checks the slot id is in the assignment's `lectureSlots`, `tutorialSlots` or `labSlots` |
| The component is `lecture`, `tutorial` or `lab` | `COMPONENT_SLOTS` |
| The preference note is optional text, at most 500 characters after trimming | `createMySlotChangeRequest` and the model's `maxlength` |
| Submitting does **not** change the schedule; the request starts as `Pending` | `createMySlotChangeRequest` |
| The student sees all their own requests, in every term, newest first | `getMySlotChangeRequests` |
| Only the student's **own** request can be withdrawn. Someone else's is answered as "not found" | `withdrawMySlotChangeRequest` matches `student: req.user._id` |
| Only a **Pending** request can be withdrawn. Approved, Rejected and Withdrawn are refused with `409` | `withdrawMySlotChangeRequest` |
| If an advisor decides at the same moment, the advisor's decision wins | The update filter includes `status: 'Pending'` |

### Reqs 43–47: staff inbox

| Rule | Where it is enforced |
|---|---|
| Only **coordinators**, and **TAs in the advising system** (`inAdvisingSystem: true`) | `requireAdvisingStaff` on the server; `ProtectedRoute` and `AdvisorSlotChangeRequestsPage` on the client |
| A coordinator sees requests from **all** Advising students | `studentScope` |
| An advisor (TA) sees **only their own** advising students' requests, even if they pick another advisor in the filter | `studentScope` adds `advisor: req.user._id` last, so filters can't widen it |
| Opening another advisor's request by id is answered as "not found" | `getStaffSlotChangeRequest` |
| Search matches student ID, full name, email or course code (case-insensitive, plain text) | `listStaffSlotChangeRequests`, `escapeRegex` |
| Filters: status, advisor, course, submitted from / to (whole days, UTC) | `listStaffSlotChangeRequests`, `parseDateFilter` |
| The start date must be on or before the end date | `listStaffSlotChangeRequests` (`400`) |
| Results are newest first | `.sort({ createdAt: -1, _id: -1 })` |
| Alternatives are the other slots of the **same component** in the **same course offering** | `getStaffSlotChangeRequest` |
| An alternative is **Available** only if the student's schedule loaded, it has seats left, and it doesn't clash with the student's other slots | `isAvailable` in `getStaffSlotChangeRequest`, `overlaps` |
| The inbox is **read-only**: approving and rejecting are not built on this branch | No route changes `status` to `Approved` or `Rejected` |

---

## 2. Database model

### `SlotChangeRequest` (`server/models/SlotChangeRequest.js`)

Saved in the `slotchangerequests` collection.

**Attributes**

| Attribute | Type | Rules / meaning |
|---|---|---|
| `student` | ObjectId → `Student` | required. The Advising student who asked |
| `term` | ObjectId → `Term` | required |
| `courseOffering` | ObjectId → `CourseOffering` | required. The course the slot belongs to |
| `componentType` | String | required, one of `'lecture'`, `'tutorial'`, `'lab'` |
| `currentSlot` | ObjectId → `Slot` | required. The assigned slot the student wants changed |
| `preferenceNote` | String | trimmed, max 500, default `''`. The student's preference, e.g. a group or day |
| `status` | String | required, one of `'Pending'`, `'Approved'`, `'Rejected'`, `'Withdrawn'`, default `'Pending'` |
| `responseNote` | String | trimmed, max 500, default `''`. The staff response, shown to the student as "Advisor response" |
| `replacementSlot` | ObjectId → `Slot` | default `null`. The new slot once approved |
| `createdAt` / `updatedAt` | Date | automatic (`timestamps: true`). `createdAt` is shown as "Submitted" |

**Indexes**

| Index | Purpose |
|---|---|
| `{ student: 1, createdAt: -1 }` | Fast lookup of a student's requests, newest first |

**How each status is reached**

| Status | Set by |
|---|---|
| `Pending` | Submitting a request (Reqs 40–42) |
| `Withdrawn` | The student withdrawing it (Reqs 40–42) |
| `Approved` / `Rejected` | A staff decision. Not built on this branch; `responseNote` and `replacementSlot` are ready for it. The demo data sets them directly |

---

## 3. Middleware (`server/middleware/requireAdvisingStaff.js`)

| Case | Result |
|---|---|
| Not signed in | `401` `Authentication is required.` |
| `role: 'coordinator'` | Allowed |
| `role: 'ta'` with `inAdvisingSystem: true` | Allowed |
| Anyone else | `403` `Advisor or coordinator access is required.` |

---

## 4. API

All routes are in `server/routes/slotChangeRequestRoutes.js`, mounted at **`/api/slot-change-requests`** in `server/src/app.js`.

| Method & path | Middleware | Controller | Requirement |
|---|---|---|---|
| `GET /api/slot-change-requests/me` | `protect`, `authorizeRoles('student')` | `getMySlotChangeRequests` | Reqs 40–42: the student's requests |
| `POST /api/slot-change-requests/me` | `protect`, `authorizeRoles('student')` | `createMySlotChangeRequest` | Reqs 40–42: submit a request |
| `POST /api/slot-change-requests/:requestId/withdraw` | `protect`, `authorizeRoles('student')` | `withdrawMySlotChangeRequest` | Reqs 40–42: withdraw a pending request |
| `GET /api/slot-change-requests/staff/options` | `protect`, `requireAdvisingStaff` | `getStaffFilterOptions` | Reqs 43–47: filter choices |
| `GET /api/slot-change-requests/staff` | `protect`, `requireAdvisingStaff` | `listStaffSlotChangeRequests` | Reqs 43–47: inbox with search and filters |
| `GET /api/slot-change-requests/staff/:requestId` | `protect`, `requireAdvisingStaff` | `getStaffSlotChangeRequest` | Reqs 43–47: details and slot comparison |

`/staff/options` and `/staff` are registered before `/staff/:requestId`, so they aren't read as an id.

### `GET /api/slot-change-requests/me`

Returns `{ requests }`, newest first. Each request is the stored document with these populated:

| Field | Populated with |
|---|---|
| `courseOffering.course` | `courseCode`, `name` |
| `term` | `name`, `academicYear`, `season` |
| `currentSlot` / `replacementSlot` | `type`, `groupNumber`, `day`, `startTime`, `endTime`, `room` |

### `POST /api/slot-change-requests/me`

**Body**

| Field | Meaning |
|---|---|
| `termId` | The term's id |
| `courseOfferingId` | The course offering the slot belongs to |
| `componentType` | `'lecture'`, `'tutorial'` or `'lab'` |
| `currentSlotId` | The assigned slot to change |
| `preferenceNote` | Optional text, up to 500 characters |

**Response `201`:** `{ request, message: 'Slot-change request submitted for your advisor to review' }`

### `POST /api/slot-change-requests/:requestId/withdraw`

| Path parameter | Meaning |
|---|---|
| `requestId` | The request's `_id` |

**Response `200`:** `{ request, message: 'Slot-change request withdrawn' }`

### `GET /api/slot-change-requests/staff/options`

Only covers the students the signed-in user may see (`studentScope`).

| Field | Meaning |
|---|---|
| `statuses` | `STATUSES` |
| `advisors` | `[{ id, fullName, email }]`, the TAs advising those students, sorted by name |
| `courses` | `[{ id, courseCode, name }]`, courses that have at least one request, sorted by code |

### `GET /api/slot-change-requests/staff`

**Query parameters** (all optional text)

| Parameter | Meaning |
|---|---|
| `search` | Student ID, full name, email or course code |
| `status` | One of `STATUSES` |
| `advisorId` | An advisor's id |
| `courseId` | A course's id |
| `submittedFrom` / `submittedTo` | `YYYY-MM-DD`. From is the start of that day, To is the end of that day (UTC) |

**Response:** `{ requests, total }`, where each request is a `publicRequest`.

### `GET /api/slot-change-requests/staff/:requestId`

| Field | Meaning |
|---|---|
| `request` | `publicRequest` |
| `comparison.scheduleAvailable` | `true` if the student's schedule for the term was found |
| `comparison.alternatives` | Other slots of the same component in the offering, sorted by group, day, time. Each is a `publicSlot` plus `conflicts`, `hasTimetableClash`, `isAvailable` |

Each item in `conflicts`: `{ courseCode, courseName, type, groupNumber, day, startTime, endTime, room }`, a slot in the student's schedule that overlaps the alternative. The current slot being replaced is never counted as a clash.

### Request shape for staff (`publicRequest`)

| Field | Meaning |
|---|---|
| `id` | The request's `_id` |
| `student` | `{ id, studentId, fullName, email, advisor: { id, fullName, email } or null }` |
| `course` | `{ id, courseCode, name }` |
| `term` | `{ id, season, academicYear }` |
| `componentType` | `lecture`, `tutorial` or `lab` |
| `currentSlot` | `publicSlot` |
| `preferenceNote` | The student's note, or `''` |
| `status` | `Pending`, `Approved`, `Rejected` or `Withdrawn` |
| `responseNote` | Staff response, or `''` |
| `replacementSlot` | `publicSlot` or `null` |
| `submittedAt` | `createdAt` |

### Slot shape (`publicSlot`)

`{ id, type, groupNumber, day, startTime, endTime, room, capacity, assignedCount, remainingSeats }`, where `remainingSeats` is `capacity - assignedCount`, never below `0`.

### Errors

| Status | When |
|---|---|
| `400` | Invalid term, course offering, slot or request id; invalid component type; preference note not text or over 500 characters; invalid status, advisor or course filter; badly formatted date; start date after end date |
| `401` | Not signed in |
| `403` | Not a student (student routes), not an Advising student, or not a coordinator or advising TA (staff routes) |
| `404` | Term not found; request not found, not the student's own, or (TA) not one of the advisor's students |
| `409` | Advising deadline passed; status isn't Ready for Student Review; no schedule in the term; slot not in the student's schedule; withdrawing a request that isn't Pending |
| `500` | Unexpected error |

### Controller names

**`server/controllers/slotChangeRequestController.js`** (student side)

| Name | Meaning |
|---|---|
| `COMPONENT_SLOTS` | `{ lecture: 'lectureSlots', tutorial: 'tutorialSlots', lab: 'labSlots' }`, the schedule field for each component |
| `requireAdvisingStudent(req, res)` | Sends `403` and returns `false` unless the user is an Advising student |
| `latestAction` | The student's latest workflow action |
| `workflowStatus` | The status derived from it, e.g. `'Ready for Student Review'` |
| `schedule` | The student's `StudentSchedule` in the term |
| `assignment` | The schedule entry for `courseOfferingId` |
| `assignedSlots` | That entry's slot ids for the chosen component |
| `populatedRequest` | The new request, populated for the response |
| `withdrawn` | The request after withdrawing, or `null` if it stopped being Pending |

**`server/controllers/staffSlotChangeRequestController.js`** (staff side)

| Name | Meaning |
|---|---|
| `STATUSES` | `['Pending', 'Approved', 'Rejected', 'Withdrawn']` |
| `SLOT_FIELDS` | `'type groupNumber day startTime endTime room capacity assignedCount'` |
| `escapeRegex(value)` | Escapes regex special characters so the search is matched as plain text |
| `studentScope(req, extra)` | Student filter: `studentType: 'Advising'`, plus `advisor: <me>` for a TA |
| `parseDateFilter(value, endOfDay)` | `{ date }`, `{ date: null }` when empty, or `{ error }` |
| `publicSlot(slot)` | Builds the slot shape above |
| `publicRequest(request)` | Builds the staff request shape above |
| `overlaps(first, second)` | `true` if two slots are on the same day and their times overlap |
| `scopedStudents` | Ids of the students the user may see, after the advisor filter |
| `filter` | The MongoDB query built from the search and filters |
| `pattern` | The search text as a case-insensitive regex |
| `matchingStudents` / `matchingCourses` / `matchingOfferings` | Search matches by student and by course code |
| `alternatives` | In the list: the `$or` search branches. In the details: the alternative slots |
| `scheduledSlots` | Every slot in the student's schedule, with `courseCode` and `courseName` |
| `conflicts` / `hasTimetableClash` / `isAvailable` / `remainingSeats` | Per alternative slot, see above |

### Change to the weekly schedule API

`server/controllers/weeklyScheduleController.js` (`GET /api/students/:id/schedule`) now also returns:

| Field | Meaning |
|---|---|
| `sessions[].courseOfferingId` | The session's course offering, so the student page can send it when submitting |
| `term.advisingDeadline` | So the student page can hide the form after the deadline |

---

## 5. Client

### Pages

| Page | Address | File | Who | Sidebar name |
|---|---|---|---|---|
| Reqs 40–42 | `/student/slot-change-requests` | `pages/SlotChangeRequests.jsx` | Advising students (`AdvisingStudentOnly` in `features/schedule/routes.jsx`) | Slot-change requests |
| Reqs 43–47 | `/advisor/slot-change-requests` | `pages/StaffSlotChangeRequests.jsx` | TAs in the advising system (`AdvisorSlotChangeRequestsPage` in `App.jsx`) | Slot-change requests |
| Reqs 43–47 | `/coordinator/slot-change-requests` | `pages/StaffSlotChangeRequests.jsx` | Coordinators (`App.jsx`) | Slot-change requests |

The sidebar links are added in `client/src/navigation.js`, using the `swap` icon.

### API client (`client/src/api/slotChangeRequests.js`)

An axios instance with base URL `${VITE_API_URL}/api/slot-change-requests`, the auth header, and `attachFeedbackInterceptor`.

| Function | Calls |
|---|---|
| `getMySlotChangeRequests()` | `GET /me` |
| `createSlotChangeRequest(data)` | `POST /me` |
| `withdrawSlotChangeRequest(requestId)` | `POST /:requestId/withdraw` |
| `getStaffSlotChangeFilterOptions({ signal })` | `GET /staff/options` |
| `getStaffSlotChangeRequests(params, { signal })` | `GET /staff` |
| `getStaffSlotChangeRequest(requestId, { signal })` | `GET /staff/:requestId` |

### `SlotChangeRequests.jsx` (Reqs 40–42)

Works in the term chosen in the schedule term selector (`useScheduleSession`).

**State**

| State | Initial | Meaning |
|---|---|---|
| `requests` | `[]` | The student's requests |
| `selectedSessionId` | `''` | The slot chosen in "Assigned course slot" (defaults to the first) |
| `preferenceNote` | `''` | The note being typed |
| `loading` | `true` | `true` while the requests load |
| `loadError` | `null` | Error loading the requests |
| `actionError` | `null` | Error from submitting or withdrawing |
| `saving` | `false` | `true` while submitting |
| `withdrawingId` | `null` | The request being withdrawn |

**Other names**

| Name | Meaning |
|---|---|
| `formatSlot(slot)` | `"tutorial 3 - Monday, 08:30-10:00 - C7.201"` |
| `statusTone(status)` | Badge colour: `Approved` → `success`, `Rejected` → `danger`, `Pending` → `warning`, `Withdrawn` → `neutral` |
| `formatDate(value)` | Date and time in the browser's format |
| `termLabel(term)` | `"Winter 2026-2027"` |
| `schedulePath` / `scheduleQuery` / `schedule` / `sessions` | The student's weekly schedule for the term, and its sessions |
| `selectedSession` | The session matching `selectedSessionId` |
| `loadRequests()` | Loads the requests |
| `handleSubmit(event)` | Sends the request, then adds it to the top of the list and clears the note |
| `handleWithdraw(request)` | Asks with `window.confirm`, withdraws, then marks it Withdrawn. Reloads on `409` |
| `deadline` / `deadlinePassed` | The term's `advisingDeadline`, and whether it has passed |
| `scheduleReady` | `true` when the schedule status is `'Ready for Student Review'` |

**What it shows:** the form ("Assigned course slot", "Preference note" with a `n/500` counter, "Submit request") only while the schedule is Ready for Student Review and before the deadline. Otherwise a notice explains why. Below it, "Your requests": one card per request with the course, component, term, submitted date, status badge, current slot, the approved replacement, the student's note and the advisor's response. Only Pending requests have a **Withdraw request** button.

### `StaffSlotChangeRequests.jsx` (Reqs 43–47)

**Constants and helpers**

| Name | Meaning |
|---|---|
| `EMPTY_OPTIONS` | `{ statuses: [], advisors: [], courses: [] }` |
| `EMPTY_FILTERS` | `{ status: '', advisorId: '', courseId: '', submittedFrom: '', submittedTo: '' }` |
| `dateTimeFormat` / `formatDate(value)` | Date and time in the browser's format, or `'Date unavailable'` |
| `formatSlot(slot)` | Same as the student page |
| `statusTone(status)` | Same as the student page |
| `conflictLabel(conflict)` | `"CSEN 701 lecture 2 - Sunday, 08:30-10:00"` |

**State**

| State | Initial | Meaning |
|---|---|---|
| `options` | `EMPTY_OPTIONS` | Filter choices from `/staff/options` |
| `optionsReload` | `0` | Increased to retry loading the options |
| `filters` | `EMPTY_FILTERS` | The chosen filters |
| `search` | `''` | The search text |
| `requests` | `[]` | The listed requests |
| `total` | `0` | Number of results, shown as "n requests" |
| `selectedId` | `''` | The request whose details are open |
| `loading` | `true` | `true` while the list loads |
| `error` / `optionsError` | `null` | Errors loading the list or the options |
| `reload` | `0` | Increased to retry loading the list |

**Other names**

| Name | Meaning |
|---|---|
| `fields` | The Status, Advisor and Course filters for `FilterBar` |
| `changeFilter(key, value)` | Sets one filter |
| `clearFilters()` | Clears the search and all filters |
| `filtered` | `true` if any search or filter is set; chooses between "No requests match these filters" and "No slot-change requests yet" |

**`RequestDetails`** (the details panel)

| Prop / state | Meaning |
|---|---|
| `requestId` (prop) | The request to show |
| `onClose` (prop) | Closes the panel |
| `data` / `loading` / `error` / `reload` | The details response, and its loading and error state |
| `request` / `comparison` / `course` | Parts of `data` |

**What it shows:** a search box, a Filters button (Status, Advisor, Course), "Submitted from" and "Submitted to" dates, and a table (Student, Course and component, Current slot, Advisor, Status, Submitted). Clicking a row, or pressing Enter or Space on it, opens "Request details": the student, advisor, term, component, submitted date, current slot, notes, and an "Available slot comparison" table with each alternative's remaining seats, clashes, and an **Available**, **Clash**, **Full** or **Unconfirmed** badge.

### Change to `FilterBar.jsx`

New optional prop `searchLabel` (default `'Search students'`) for the search box's `aria-label`, so the inbox can say "Search slot-change requests". Existing pages are unchanged.

---

## 6. Tests

There are **no automated tests** for slot-change requests yet. The existing server and client tests still pass. Test by hand using the data below.

---

## 7. Test data (`server/seed/seedSlotChangeInboxDemoRequests.js`)

| Command (in `server/`) | Effect |
|---|---|
| `node seed/seedSlotChangeInboxDemoRequests.js` | Adds two demo requests. Safe to rerun: if both exist, nothing is added |

It picks two existing Advising students with a schedule, different advisors and different courses, and adds one `Pending` and one `Rejected` request (with a sample staff response). It doesn't change any other records.

**Constants**

| Name | Value |
|---|---|
| `DEMO_NOTES` | `'TEST DATA: Req 43-47 inbox demo A'` and `'… demo B'`. Used as the preference notes, and to tell whether the demo data already exists |
| `COMPONENT_FIELDS` | `{ lecture: 'lectureSlots', tutorial: 'tutorialSlots', lab: 'labSlots' }` |

**Variables in `seedDemoRequests()`:** `existingNotes` / `existing` / `notesToCreate` (which demo requests are missing), `students` / `studentById`, `schedules`, `offerings` / `offeringById`, `slotIds` / `slots` / `slotById`, `priorRequests` (so a slot that already has a request isn't used), `candidates` (every usable student, course, slot and component), `pair` (two candidates with different students, advisors and courses), `selected`, `requests`.

**Test accounts in the shared database** (password `1234`, term Winter 2026-2027)

| Role | Email | Data |
|---|---|---|
| Advising student, Ready for Student Review | `nour.ibrahim@student.guc.edu.eg` | 2 Pending, 1 Withdrawn. Advisor: Hala Mansour |
| Advising student, Ready for Student Review | `jana.shokry@student.guc.edu.eg` | 1 Rejected. Advisor: Sara Adel |
| Advising student, Ready for Student Review | `adam.mourad@student.guc.edu.eg` | 1 Approved. Advisor: Ahmed Fathy |
| Advising student, Draft | `nada.hesham@student.guc.edu.eg` | None. Can't submit (shows "Requests are not open") |
| Advisor (TA) | `hala.mansour@guc.edu.eg` | Sees only Nour's requests |
| Advisor (TA) | `sara.adel@guc.edu.eg` | Sees only Jana's request |
| Coordinator | `test.coordinator@guc.edu.eg` | Sees all requests |

**Expected results**

- **Reqs 40–42:** Nour can submit a request and withdraw it. Nada sees "Requests are not open for this schedule". Adam's Approved and Jana's Rejected requests have no Withdraw button.
- **Reqs 43–47:** Hala sees only Nour's requests; the coordinator sees all of them. Searching `Jana`, `58-2001` or `CSEN 503` narrows the list. The Status, Advisor, Course and date filters work, and a start date after the end date shows an error.

---

## 8. Known gaps

| Gap | Notes |
|---|---|
| No approve / reject | The inbox is view-only. `responseNote` and `replacementSlot` are ready for it |
| No automated tests | See section 6 |
| More than one Pending request for the same slot is allowed | Nothing stops a student submitting the same slot twice (Nour has two for CSEN 701) |
| Withdrawing ignores the advising deadline | A Pending request can still be withdrawn after the deadline |

---

## 9. Files on this branch

| File | Change |
|---|---|
| `server/models/SlotChangeRequest.js` | New |
| `server/controllers/slotChangeRequestController.js` | New (Reqs 40–42) |
| `server/controllers/staffSlotChangeRequestController.js` | New (Reqs 43–47) |
| `server/middleware/requireAdvisingStaff.js` | New |
| `server/routes/slotChangeRequestRoutes.js` | New |
| `server/seed/seedSlotChangeInboxDemoRequests.js` | New (test data) |
| `client/src/api/slotChangeRequests.js` | New |
| `client/src/pages/SlotChangeRequests.jsx` | New (Reqs 40–42) |
| `client/src/pages/StaffSlotChangeRequests.jsx` | New (Reqs 43–47) |
| `server/src/app.js` | One line: mounts `/api/slot-change-requests` |
| `server/controllers/weeklyScheduleController.js` | Adds `courseOfferingId` to sessions and `advisingDeadline` to the term |
| `client/src/App.jsx` | Advisor and coordinator inbox routes, `AdvisorSlotChangeRequestsPage` |
| `client/src/features/schedule/routes.jsx` | Student route, `AdvisingStudentOnly` |
| `client/src/navigation.js` | Sidebar links for students, advisors and coordinators |
| `client/src/components/FilterBar.jsx` | New `searchLabel` prop |
