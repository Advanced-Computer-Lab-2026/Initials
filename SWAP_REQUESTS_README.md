# Whole-Schedule Swap Requests — Attributes & Variables

Reference for everything added on the `feature/schedule-swap-requests` branch (started from `sprint1-final`):

- **Req 35:** a Normal student submits a whole-schedule swap request by selecting one or more desired group numbers before the deadline.
- **Req 36:** a Normal student views open whole-schedule swap requests they are eligible to complete.
- **Req 37:** a Normal student completes an eligible request, exchanging both processed schedules atomically.
- **Req 38:** a Normal student views their submitted or completed whole-schedule swap requests, their group details and statuses (Open, Completed, Withdrawn, Expired).
- **Req 39:** a Normal student withdraws their own open whole-schedule swap request. A completed, withdrawn or expired request cannot be withdrawn.

They build on Req 34 (`swapEligibleGroupsController.js`), which lists the groups a student may swap into.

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
| Only **before** the term's `scheduleSwapDeadline` | Checked on entry and again inside the transaction immediately before insert; concurrent deadline edits force revalidation |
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

### Req 37: completing a swap

Available swaps has a Review swap action, an inline confirmation and links to the new schedule and swap history after completion.

The backend revalidates the selected term, deadline, open request, active Normal student accounts, desired tutorial, current requester group, exact subjects and both processed schedules inside a MongoDB transaction. It exchanges templates, tutorial numbers, complete course/slot assignments and schedule totals. Subject registrations and net slot counts are preserved. The transaction writes completion history and in-app notifications for both students. Any open request from the accepting student in this term is withdrawn because it describes the old schedule.

The transaction writes both participant documents, the term, request and schedules so competing completions or deadline/assignment changes cause a retry and fresh validation. Only the first eligible completion succeeds. Transactions require a replica set, such as MongoDB Atlas.

### Req 38: my swap requests

| Rule | Where it is enforced |
|---|---|
| Lists every request the student **submitted**, and every one they **completed** for someone else (`completedBy`), in all terms, newest first | `listMySwapRequests` |
| Shows the group details: the group they swapped out of, the desired groups, and the group swapped into once completed | `currentGroup`, `desiredGroups`, `completedGroup` |
| Shows the status: `Open`, `Completed`, `Withdrawn` or `Expired`, and when it changed | `status`, `statusChangedAt` |
| Open requests past their deadline are shown as `Expired` | `expireOverdueRequests` runs first |
| A request someone else submitted stays anonymous | The response has no `student` field |

### Req 39: withdrawing a request

| Rule | Where it is enforced |
|---|---|
| Only the student's **own** request. Someone else's is answered as "not found" | `withdrawSwapRequest` matches `student: <signed-in student>` |
| Only an **Open** request. Completed, Withdrawn and Expired ones are refused with `409` | `canWithdraw`, and the update only matches `status: 'Open'` |
| An Open request past its deadline is Expired first, so it can't be withdrawn | `expireOverdueRequests` runs first |
| The check and the change happen in one step, so a request completed at the same moment can't also be withdrawn | `findOneAndUpdate` with `status: 'Open'` in the filter |
| Withdrawing sets `status: 'Withdrawn'` and `statusChangedAt`, and records `SWAP_WITHDRAWN` (status "Swap Withdrawn") | `withdrawSwapRequest`, in one transaction |
| After withdrawing, the student can submit a new request | The one-active-request rule only counts `Open` requests |

Submission rereads the student, term, processed schedule and eligible templates in the transaction, then locks the selected templates, student, schedule and term. Expiry and its term-specific workflow action also commit together. The open list checks the live Normal student account and schedule ownership, the saved course snapshot, and required lecture/tutorial/lab counts. Semester context follows the student's bachelor coursework exchange when applicable, while older request metadata remains supported.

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
| `statusChangedAt` | Date | default `null`. When the request was completed, withdrawn or expired |
| `completedBy` | ObjectId → `Student` | default `null`. The student who completed the swap (to be set by Req 37) |
| `completedGroup` | String | default `null`, trimmed. The group the requester moved into (to be set by Req 37) |
| `createdAt` / `updatedAt` | Date | automatic (`timestamps: true`). `createdAt` is shown as "Submitted" |

**Indexes**

| Index | Purpose |
|---|---|
| `{ student: 1 }`, unique, only where `status: 'Open'` | A student can have only one active request |
| `{ term: 1, status: 1, major: 1, semester: 1, desiredGroups: 1 }` | Fast lookup for Req 36 |
| `{ completedBy: 1 }`, sparse | Fast lookup of the requests a student completed (Req 38) |

**How each status is reached**

| Status | Set by |
|---|---|
| `Open` | Submitting a request (Req 35) |
| `Withdrawn` | The student withdrawing it (Req 39) |
| `Expired` | `expireOverdueRequests`, once the term's swap deadline has passed |
| `Completed` | Req 37 records the accepting student in `completedBy` and the requester's destination in `completedGroup` |

---

## 3. Rules (`server/utils/swapRules.js`)

Pure functions, so they are tested without a database.

| Function | Parameters | Returns |
|---|---|---|
| `swapDeadlinePassed(term, now = new Date())` | a term with `scheduleSwapDeadline` | `true` once `now` reaches the deadline, or if the term has no deadline |
| `parseDesiredGroups(value)` | the `desiredGroups` from the request body | `{ groups }` (unique, sorted numeric strings, e.g. `["3", "5"]`) or `{ error }` |
| `sameCourseCodes(first, second)` | two lists of course codes | `true` if they contain exactly the same codes, in any order |
| `canSeeSwapRequest({ request, requesterGroup, requesterCodes, viewerGroup, viewerCodes })` | the request and both students' live groups and course codes | `true` if the viewer may see the request (Req 36 rules above) |
| `canWithdraw(request)` | a request with `status` | `true` only for `Open` (Req 39) |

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
| `expireOverdueRequests(studentId, now)` | Marks the student's Open requests whose deadline passed as `Expired` (with `statusChangedAt` = the deadline) and records `SWAP_EXPIRED`. Runs before Reqs 35, 38 and 39 read or change requests |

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
| `GET /api/swap-requests/history` | `listMySwapRequests` | Req 38: the student's submitted and completed requests |
| `POST /api/swap-requests/:id/complete` with `{ termId }` | `completeSwapRequest` | Req 37: complete an eligible swap |
| `POST /api/swap-requests/:id/withdraw` | `withdrawSwapRequest` | Req 39: withdraw an open request |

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

### `GET /api/swap-requests/history`

No query parameters: it covers every term. Returns `{ requests }`, newest first. Each request:

| Field | Meaning |
|---|---|
| `id` | The request's `_id` |
| `role` | `'submitted'` (the student asked for this swap) or `'completed'` (they completed someone else's) |
| `term` | `{ id, name }` |
| `currentGroup` | The group the requester swapped out of |
| `desiredGroups` | The groups the requester asked for |
| `completedGroup` | The group the requester moved into, once `Completed`. Otherwise `null` |
| `status` | `Open`, `Completed`, `Withdrawn` or `Expired` |
| `submittedAt` | `createdAt` |
| `statusChangedAt` | When it was completed, withdrawn or expired. `null` while Open |
| `canWithdraw` | `true` only for the student's own Open request |

### `POST /api/swap-requests/:id/withdraw`

| Path parameter | Meaning |
|---|---|
| `id` | The request's `_id` (the `id` from the history) |

**Response `200`:** `{ message: 'Swap request withdrawn', swapRequest: { id, status: 'Withdrawn', statusChangedAt } }`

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
| `404` | Student or term not found, no processed schedule in the term, or (withdraw) the request doesn't exist or isn't the student's own |
| `409` | Swap deadline passed, already has an active request, the saved schedule has broken course data, or (withdraw) the request is Completed, Withdrawn or Expired |
| `500` | Unexpected error |

### Controller names

| Name | Meaning |
|---|---|
| `deadlineFormat` | `Intl.DateTimeFormat('en-GB')` in Cairo time, used in the deadline error |
| `validId(value)` | `true` for a valid MongoDB id string |
| `RequestError` | Error with an HTTP `status`, turned into a response by `sendError` |
| `sendError(res, error, fallback)` | Sends a `RequestError`'s status and message, or logs and sends `500` |
| `loadNormalStudent(req)` | Loads the signed-in student and checks they are Normal |
| `loadContext(req, termId)` | Checks the term id, then `loadNormalStudent` and the term. Returns `{ student, term }` |
| `loadOwnSchedule(student, term)` | The student's processed schedule. Returns `{ schedule, described }` |
| `requestSummary(request, term)` | Builds the request summary above |
| `parsed` | Result of `parseDesiredGroups` |
| `eligible` / `eligibleNumbers` / `notEligible` | Eligible groups, their numbers, and the desired groups that aren't among them |
| `created` | The new `SwapRequest` |
| `mine` | In Req 36: the viewer's described schedule |
| `candidates` | Open requests in the term, major and semester that list the viewer's group |
| `scheduleById` | `Map` from schedule id → requester's processed schedule |
| `requester` | A requester's described schedule |
| `requests` | In Req 38: the student's submitted and completed requests |
| `submitted` | In Req 38: `true` if the student submitted this request |
| `withdrawn` | In Req 39: the request after withdrawing, or `null` if it wasn't the student's own Open request |
| `existing` | In Req 39: the request's current status, used to choose between `404` and `409` |

---

## 6. Client

### Pages

All three are for Normal students only (wrapped in `NormalStudentOnly` in `client/src/features/schedule/routes.jsx`). The Req 35 and 36 pages work in the term chosen in the schedule term selector; the Req 38 page covers every term.

| Page | Address | File | Sidebar name |
|---|---|---|---|
| Req 35 | `/student/swap-request` | `pages/RequestSwapPage.jsx` | Request a swap |
| Req 36 | `/student/swap-requests` | `pages/OpenSwapRequestsPage.jsx` | Open swap requests |
| Reqs 38 + 39 | `/student/my-swap-requests` | `pages/MySwapRequestsPage.jsx` | My swap requests |

The sidebar links are added in `client/src/navigation.js`, using the `assign`, `search` and `records` icons.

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

**What it shows:** the deadline notice, the active request if any (with a link to withdraw it in My swap requests), the current group and weekly schedule (read-only), the desired-group checkboxes with schedule previews, and a link to open swap requests.

### `OpenSwapRequestsPage.jsx` (Req 36)

| Name | Meaning |
|---|---|
| `dateFormat` | Date and time in `en-GB` format, used for the deadline |
| `query` | `useApiQuery('/swap-requests/open?termId=…')` |

**What it shows:** for each request, "Request 1", "Request 2"… (no name), the requester's current group, the desired groups (the viewer's own marked "(yours)"), and their complete schedule in an expandable section. When the deadline has passed it says so; with no matches, "No open requests for you".

### `MySwapRequestsPage.jsx` (Reqs 38 and 39)

**Constants and helpers**

| Name | Meaning |
|---|---|
| `dateFormat` / `formatDate(value)` | Date and time in `en-GB` format, or `'—'` |
| `STATUS_TONE` | Badge colour per status: `Open` → `warning`, `Completed` → `success`, `Withdrawn` → `neutral`, `Expired` → `danger` |
| `STATUS_DATE_LABEL` | Label for `statusChangedAt`: "Completed", "Withdrawn" or "Expired" |
| `tutorials(groups)` | `["1", "3"]` → `"Tutorial 1, Tutorial 3"` |
| `query` | `useApiQuery('/swap-requests/history')` |
| `requests` | The list from the history response |

**`RequestCard`** (one request)

| Prop / state | Initial | Meaning |
|---|---|---|
| `request` (prop) | | One history item |
| `onWithdrawn` (prop) | | Called after a successful withdrawal; reloads the list |
| `confirming` | `false` | `true` while the "Withdraw this request?" question is shown |
| `withdrawing` | `false` | `true` while the withdrawal is being sent |
| `error` | `null` | Error from withdrawing |
| `submitted` | | `true` if `request.role === 'submitted'` |
| `withdraw()` | | Sends `POST /swap-requests/:id/withdraw`, then calls `onWithdrawn` |

**What it shows:** one card per request with the term, a status badge, "You submitted" or "You completed", and the group details:

- **Submitted:** your group, desired groups, and "Swapped into" once completed.
- **Completed for someone else:** your group before, and the group you swapped into.
- **Dates:** submitted, and when it was completed, withdrawn or expired.

Only an Open request you submitted has a **Withdraw request** button. It asks for confirmation on the page ("Yes, withdraw" / "Keep it") before withdrawing. With no requests: "No swap requests yet", with a link to Request a swap.

All three pages reuse the existing schedule components: `WeeklySchedule`, `DaysOffSummary`, `PageHeader`, `Notice`, `EmptyState`, `ErrorNotice`, `LoadingBlock`, `NeedsTerm`, `Badge`, and `placementLabel` from `utils/groups.js`.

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
| Withdraw rule | Only `Open` can be withdrawn |
| History | Submitted and completed requests with statuses; `canWithdraw` only for own Open ones; other students stay anonymous |
| Withdrawing | Own Open request becomes `Withdrawn` and records `SWAP_WITHDRAWN` |
| Can't withdraw | `Completed`, `Withdrawn` and `Expired` are refused with `409`, with no workflow step recorded |
| Not found | Someone else's request, or an invalid id, gives `404` |

**Test helpers:** `TERM_ID`, `VIEWER_ID`, `REQUEST_ID`, `FUTURE`, `PAST`, `slot()`, `course()`, `schedule()`, `template()`, `startServer()`, `mockFindForHistory()`, `startWithdrawServer()`.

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

**Functions:** `findTestTermIds()` (a term is test data only if every offering in it is a test course), `clean()` (also removes requests the test students completed), `checkNoClashes()`, `create()`, `main()`.

**Variables in `create()`:** `studentByEmail` and `scheduleByEmail` (the created students and schedules, by email), `history` (shared fields of the sample requests).

**Sample history** (so Req 38 can show statuses the pages can't produce yet). Celine has two closed requests from tutorial 3. They are history only: no schedules were actually swapped, and Celine can still submit a new request.

| Status | Desired | Details |
|---|---|---|
| `Expired` | Tutorial 2 | Submitted 5 days before seeding, expired 2 days before |
| `Completed` | Tutorial 1 | Completed by Dalia 1 day before seeding, `completedGroup: '1'`. Shows in Dalia's history as "You completed" |

**Test students** (all Normal, CS, semester 5, password `1234`)

| Name | Email | Student ID | Tutorial |
|---|---|---|---|
| Swap Test Ahmed | `swaptest.ahmed@student.guc.edu.eg` | 99-9001 | 1 |
| Swap Test Dalia | `swaptest.dalia@student.guc.edu.eg` | 99-9004 | 1 |
| Swap Test Basma | `swaptest.basma@student.guc.edu.eg` | 99-9002 | 2 |
| Swap Test Celine | `swaptest.celine@student.guc.edu.eg` | 99-9003 | 3 |
| Swap Test Emad | `swaptest.emad@student.guc.edu.eg` | 99-9005 | 4 (extra course, never matches) |

**Expected results**

- **Reqs 35 and 36:** Basma can request tutorials 1 and 3, not 4. After she does, Ahmed, Dalia and Celine see her request; Emad sees nothing.
- **Req 38:** Celine's history shows Completed and Expired; Dalia's shows the one she completed. After Basma submits, hers shows Open.
- **Req 39:** Basma can withdraw her Open request, then submit a new one. Nobody can withdraw Celine's Completed or Expired requests, and Ahmed can't withdraw Basma's.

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
| `client/src/features/schedule/pages/MySwapRequestsPage.jsx` | New (Reqs 38, 39) |
| `server/src/app.js` | One line: mounts `/api/swap-requests` |
| `server/controllers/swapEligibleGroupsController.js` | Exports three existing helpers |
| `client/src/features/schedule/routes.jsx` | Three routes |
| `client/src/navigation.js` | Three sidebar links |
