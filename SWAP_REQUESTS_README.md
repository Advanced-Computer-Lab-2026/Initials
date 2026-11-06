# Whole-Schedule Swap Requests — Attributes & Variables

Reference for everything added on the `feature/schedule-swap-requests` branch (started from `sprint1-final`):

- **Req 35:** a Normal student submits a whole-schedule swap request by selecting one or more desired group numbers before the deadline.
- **Req 36:** a Normal student views open whole-schedule swap requests they are eligible to complete.

Both build on Req 34 (`swapEligibleGroupsController.js`), which lists the groups a student may swap into.

No new environment variables are needed.

---

## 1. Business rules

### Req 35: submitting a request

| Rule | Where it is enforced |
|---|---|
| Only signed-in **Normal** students | `authorizeRoles('student')` in the routes, then `loadContext` checks `studentType === 'Normal'` |
| The current group and complete current schedule come from the student's **processed** schedule; the student can't edit them | `createSwapRequest` reads them from `StudentSchedule`. Any `currentGroup` sent in the body is ignored |
| One or more desired groups | `parseDesiredGroups` |
| Desired groups must be **eligible** (Req 34 rule: published tutorial, same term, major and semester, not the student's own group, exactly the same course-code set) | `findEligibleGroups` |
| Only **before** the term's `scheduleSwapDeadline` | `swapDeadlinePassed` |
| Only **one active** (Open) request per student | Checked in `createSwapRequest`, and guaranteed by a unique partial index on `SwapRequest` |
| Submitting records the workflow step `SWAP_REQUESTED` (status "Swap Request Open") | `createSwapRequest`, in the same transaction as the request |
| An Open request whose deadline has passed becomes `Expired` and records `SWAP_EXPIRED` | `expireOverdueRequests`, run when the student opens the request page or submits |

### Req 36: viewing open requests

A request is shown to the viewer only when **all** of these hold:

| Rule | Where it is enforced |
|---|---|
| The viewer is a Normal student with a processed schedule in the term | `loadContext`, `loadOwnSchedule` |
| The request is `Open` and the term's swap deadline hasn't passed | Query in `listOpenSwapRequests`, `swapDeadlinePassed` |
| Same term, major and semester as the viewer (group numbers only mean something within one major and semester) | Query in `listOpenSwapRequests` |
| The viewer's current group is one of the requester's desired groups | Query, then `canSeeSwapRequest` |
| The requester's schedule is still processed and still in the group they asked to swap out of | `loadProcessedSchedulesById`, `canSeeSwapRequest` |
| Both students have exactly the same registered course-code set | `canSeeSwapRequest` |
| The requester's identity is never revealed | The response only contains `id`, `currentGroup`, `desiredGroups`, `sessions`, `daysOff` |

---

## 2. Database model

### `SwapRequest` (`server/models/SwapRequest.js`)

Saved in the `swaprequests` collection.

**Constant**

| Name | Value |
|---|---|
| `SWAP_REQUEST_STATUSES` | `['Open', 'Completed', 'Withdrawn', 'Expired']` (also exported as `SwapRequest.SWAP_REQUEST_STATUSES`) |

**Attributes**

| Attribute | Type | Rules / meaning |
|---|---|---|
| `student` | ObjectId → `Student` | required. The requester |
| `term` | ObjectId → `Term` | required |
| `schedule` | ObjectId → `StudentSchedule` | required. The requester's processed schedule when they submitted |
| `major` | String | required, trimmed. Copied from the student |
| `semester` | Number | required, min `1`. The student's `currentSemester` |
| `currentGroup` | String | required, trimmed. The tutorial number from the processed schedule (`studyGroup`) |
| `courseCodes` | [String] | required. The schedule's course codes, sorted |
| `desiredGroups` | [String] | At least one. Tutorial numbers, sorted |
| `status` | String | one of `SWAP_REQUEST_STATUSES`, default `'Open'` |
| `createdAt` / `updatedAt` | Date | automatic (`timestamps: true`) |

**Indexes**

| Index | Purpose |
|---|---|
| `{ student: 1 }`, unique, only where `status: 'Open'` | A student can have only one active request |
| `{ term: 1, status: 1, major: 1, semester: 1, desiredGroups: 1 }` | Fast lookup for Req 36 |

`Completed` and `Withdrawn` aren't used yet; they are ready for later requirements (completing and withdrawing a swap).

---

## 3. Rules (`server/utils/swapRules.js`)

Pure functions, so they are tested without a database.

| Function | Parameters | Returns |
|---|---|---|
| `swapDeadlinePassed(term, now = new Date())` | a term with `scheduleSwapDeadline` | `true` once `now` reaches the deadline, or if the term has no deadline |
| `parseDesiredGroups(value)` | the `desiredGroups` from the request body | `{ groups }` (unique, sorted numeric strings, e.g. `["3", "5"]`) or `{ error }` |
| `sameCourseCodes(first, second)` | two lists of course codes | `true` if they contain exactly the same codes, in any order |
| `canSeeSwapRequest({ request, requesterGroup, requesterCodes, viewerGroup, viewerCodes })` | the request and both students' live groups and course codes | `true` if the viewer may see the request (Req 36 rules above) |

`parseDesiredGroups` uses `parsePositiveInt` from `utils/groupRules.js`.

---

## 4. Service (`server/services/swapRequests.js`)

**Constants**

| Name | Value / meaning |
|---|---|
| `SLOT_FIELDS` | `['lectureSlots', 'tutorialSlots', 'labSlots']` |
| `SCHEDULE_POPULATE` | Populates each course's `courseOffering.course` (`courseCode`, `name`) and all slot fields |

**Functions**

| Function | Meaning |
|---|---|
| `termName(term)` | `"<season> <academicYear>"`, e.g. `"Winter 2026-2027"` |
| `termSummary(term, now)` | `{ id, name, scheduleSwapDeadline, deadlinePassed }` |
| `loadProcessedSchedule(studentId, termId)` | The student's `Processed` schedule in the term, populated |
| `loadProcessedSchedulesById(ids, termId)` | Several `Processed` schedules by id, only in that term, populated |
| `describeSchedule(schedule)` | `{ studyGroup, courseCodes, sessions, daysOff }`, or `null` if a course or slot reference is broken |
| `findEligibleGroups({ termId, major, semester, currentGroup, courseCodes })` | The Req 34 eligible groups, each `{ studyGroup, sessions, daysOff }`, sorted by number |
| `expireOverdueRequests(studentId, now)` | Marks the student's Open requests whose deadline passed as `Expired` and records `SWAP_EXPIRED` |

**Reused from Req 34** (`controllers/swapEligibleGroupsController.js`, now exported): `courseCodesFromSlots`, `setsMatch`, `renderTemplateSchedule`.

---

## 5. API

All routes are in `server/routes/swapRequestRoutes.js`, mounted at **`/api/swap-requests`** in `server/src/app.js`, with handlers in `server/controllers/swapRequestController.js`.

Every route uses `protect` and `authorizeRoles('student')`. Students only act on their own account (`req.user`), so no student id appears in the paths.

| Method & path | Controller | Requirement |
|---|---|---|
| `GET /api/swap-requests/mine?termId=` | `getMySwapRequest` | Req 35: data for the request form |
| `POST /api/swap-requests` | `createSwapRequest` | Req 35: submit a request |
| `GET /api/swap-requests/open?termId=` | `listOpenSwapRequests` | Req 36: open requests the student can complete |

### `GET /api/swap-requests/mine?termId=`

| Field | Meaning |
|---|---|
| `term` | `termSummary`: `{ id, name, scheduleSwapDeadline, deadlinePassed }` |
| `currentGroup` | The student's tutorial number, from the processed schedule |
| `courseCodes` | The student's course codes |
| `currentSchedule` | `{ sessions, daysOff }` |
| `eligibleGroups` | `[{ studyGroup, sessions, daysOff }]` |
| `activeRequest` | The student's Open request (`requestSummary`), or `null` |

### `POST /api/swap-requests`

**Body**

| Field | Meaning |
|---|---|
| `termId` | The term's id |
| `desiredGroups` | One or more tutorial numbers, e.g. `["1", "3"]` |

**Response `201`:** `{ message: 'Swap request submitted', swapRequest }`, where `swapRequest` is a `requestSummary`.

### `GET /api/swap-requests/open?termId=`

| Field | Meaning |
|---|---|
| `term` | `termSummary` |
| `myGroup` | The viewer's tutorial number |
| `requests` | `[{ id, currentGroup, desiredGroups, sessions, daysOff }]`, sorted by `currentGroup`. Empty once the deadline has passed |

### Request summary (`requestSummary`)

| Field | Meaning |
|---|---|
| `id` | The request's `_id` |
| `term` | `{ id, name }` |
| `currentGroup` | Group the student asked to swap out of |
| `desiredGroups` | Groups they asked for |
| `status` | `Open`, `Completed`, `Withdrawn` or `Expired` |
| `submittedAt` | `createdAt` |

### Errors

| Status | When |
|---|---|
| `400` | Invalid `termId`, no or invalid `desiredGroups`, or a desired group that isn't eligible (the message lists the eligible ones) |
| `401` | Not signed in |
| `403` | Not a student (`Access denied for this role`), or not a Normal student |
| `404` | Student or term not found, or no processed schedule in the term |
| `409` | Swap deadline passed, already has an active request, or the saved schedule has broken course data |
| `500` | Unexpected error |

### Controller names

| Name | Meaning |
|---|---|
| `deadlineFormat` | `Intl.DateTimeFormat('en-GB')` in Cairo time, used in the deadline error |
| `validId(value)` | `true` for a valid MongoDB id string |
| `RequestError` | Error with an HTTP `status`, turned into a response by `sendError` |
| `sendError(res, error, fallback)` | Sends a `RequestError`'s status and message, or logs and sends `500` |
| `loadContext(req, termId)` | Checks the term id, loads the student (must be Normal) and the term. Returns `{ student, term }` |
| `loadOwnSchedule(student, term)` | The student's processed schedule. Returns `{ schedule, described }` |
| `requestSummary(request, term)` | Builds the request summary above |
| `parsed` | Result of `parseDesiredGroups` |
| `eligible` / `eligibleNumbers` / `notEligible` | Eligible groups, their numbers, and the desired groups that aren't among them |
| `created` | The new `SwapRequest` |
| `mine` | In Req 36: the viewer's described schedule |
| `candidates` | Open requests in the term, major and semester that list the viewer's group |
| `scheduleById` | `Map` from schedule id → requester's processed schedule |
| `requester` | A requester's described schedule |

---

## 6. Client

### Pages

Both are for Normal students only (wrapped in `NormalStudentOnly` in `client/src/features/schedule/routes.jsx`) and work in the term chosen in the schedule term selector.

| Page | Address | File | Sidebar name |
|---|---|---|---|
| Req 35 | `/student/swap-request` | `pages/RequestSwapPage.jsx` | Request a swap |
| Req 36 | `/student/swap-requests` | `pages/OpenSwapRequestsPage.jsx` | Open swap requests |

The sidebar links are added in `client/src/navigation.js`, using the `assign` and `search` icons.

### `RequestSwapPage.jsx` (Req 35)

**State**

| State | Initial | Meaning |
|---|---|---|
| `selected` | `[]` | Tutorial numbers ticked as desired groups |
| `previewGroup` | `null` | Tutorial whose schedule is shown as a preview |
| `submitting` | `false` | `true` while the request is being sent |
| `submitError` | `null` | Error from submitting |

**Other names**

| Name | Meaning |
|---|---|
| `dateFormat` / `formatDate(value)` | Date and time in `en-GB` format |
| `ActiveRequest` | Shows the student's active request: term, from-group, desired groups, submitted time |
| `query` | `useApiQuery('/swap-requests/mine?termId=…')` |
| `groups` | `data.eligibleGroups` |
| `preview` | The eligible group being previewed |
| `canSubmit` | `true` before the deadline, with no active request and at least one eligible group. Otherwise the form is hidden |
| `toggle(group)` | Ticks or unticks a group |
| `submit(event)` | Sends `POST /swap-requests` with `{ termId, desiredGroups: selected }`, then reloads |

**What it shows:** the deadline notice, the active request if any, the current group and weekly schedule (read-only), the desired-group checkboxes with schedule previews, and a link to open swap requests.

### `OpenSwapRequestsPage.jsx` (Req 36)

| Name | Meaning |
|---|---|
| `dateFormat` | Date and time in `en-GB` format, used for the deadline |
| `query` | `useApiQuery('/swap-requests/open?termId=…')` |

**What it shows:** for each request, "Request 1", "Request 2"… (no name), the requester's current group, the desired groups (the viewer's own marked "(yours)"), and their complete schedule in an expandable section. When the deadline has passed it says so; with no matches, "No open requests for you".

Both pages reuse the existing schedule components: `WeeklySchedule`, `DaysOffSummary`, `PageHeader`, `Notice`, `EmptyState`, `ErrorNotice`, `LoadingBlock`, `NeedsTerm`, `Badge`, and `placementLabel` from `utils/groups.js`.

---

## 7. Tests (`server/tests/swapRequests.test.js`)

Run with `npm test` in `server/`. They use mocked database calls and don't change MongoDB.

| Test | Checks |
|---|---|
| Deadline | Accepted strictly before the deadline |
| Desired groups | One or more whole group numbers |
| Visibility | Desired group, same course set, requester still in their group |
| Access | Signed in, and Normal students only |
| After the deadline | Refused with `409` |
| One active request | A second request is refused with `409` |
| Submitting | Current group comes from the processed schedule (body ignored), only eligible groups accepted, `SWAP_REQUESTED` recorded |
| Open requests | Only eligible requests listed, and no requester identity in the response |

**Test helpers:** `TERM_ID`, `VIEWER_ID`, `FUTURE`, `PAST`, `slot()`, `course()`, `schedule()`, `template()`, `startServer()`.

---

## 8. Test data (`server/seed/swapRequestTestSeed.js`)

| Command (in `server/`) | Effect |
|---|---|
| `node seed/swapRequestTestSeed.js` | Removes any older copy, then creates the test data |
| `node seed/swapRequestTestSeed.js --clean` | Removes the test data |

It never changes existing records, and stops if a test course code or student ID is already used by real data.

**Constants**

| Name | Value |
|---|---|
| `TERM` | `{ season: 'Summer Round 2', academicYear: '2026-2027' }`. Never marked as the current term. Swap deadline 30 days after seeding |
| `COURSE_CODE` | `/^SWPT\d+$/` |
| `EMAIL` | `/^swaptest\..+@student\.guc\.edu\.eg$/` |
| `MAJOR` / `SEMESTER` | `'CS'` / `5` |
| `PASSWORD` | `'1234'` for every test student |
| `COURSES` | `SWPT501` Swap Test Algorithms, `SWPT502` Swap Test Databases, `SWPT503` Swap Test Networks |
| `TUTORIALS` | Tutorials 1–3 take `SWPT501` and `SWPT502`; tutorial 4 also takes `SWPT503` |
| `TUTORIAL_TIMES` | Tutorial session times, one per course |
| `STUDENTS` | The 5 test students below |

**Functions:** `findTestTermIds()` (a term is test data only if every offering in it is a test course), `clean()`, `checkNoClashes()`, `create()`, `main()`.

**Test students** (all Normal, CS, semester 5, password `1234`)

| Name | Email | Student ID | Tutorial |
|---|---|---|---|
| Swap Test Ahmed | `swaptest.ahmed@student.guc.edu.eg` | 99-9001 | 1 |
| Swap Test Dalia | `swaptest.dalia@student.guc.edu.eg` | 99-9004 | 1 |
| Swap Test Basma | `swaptest.basma@student.guc.edu.eg` | 99-9002 | 2 |
| Swap Test Celine | `swaptest.celine@student.guc.edu.eg` | 99-9003 | 3 |
| Swap Test Emad | `swaptest.emad@student.guc.edu.eg` | 99-9005 | 4 (extra course, never matches) |

**Expected results:** Basma can request tutorials 1 and 3, not 4. After she does, Ahmed, Dalia and Celine see her request; Emad sees nothing.

---

## 9. Files on this branch

| File | Change |
|---|---|
| `server/models/SwapRequest.js` | New |
| `server/utils/swapRules.js` | New |
| `server/services/swapRequests.js` | New |
| `server/controllers/swapRequestController.js` | New |
| `server/routes/swapRequestRoutes.js` | New |
| `server/tests/swapRequests.test.js` | New |
| `server/seed/swapRequestTestSeed.js` | New (test data) |
| `client/src/features/schedule/pages/RequestSwapPage.jsx` | New |
| `client/src/features/schedule/pages/OpenSwapRequestsPage.jsx` | New |
| `server/src/app.js` | One line: mounts `/api/swap-requests` |
| `server/controllers/swapEligibleGroupsController.js` | Exports three existing helpers |
| `client/src/features/schedule/routes.jsx` | Two routes |
| `client/src/navigation.js` | Two sidebar links |
