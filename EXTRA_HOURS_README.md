# Extra Credit Hours — Attributes & Variables

Reference for everything added on the `feature/extra-hours-requests` branch for the **Extra Credit Hours** feature (requirements 83, 84, 85, 86, 87, 88, 90, 96 and 97).

Read this before you edit any extra-hours file. It lists every constant, attribute and function, the rules they come from, what is finished, what is not, and the open questions that must be answered before the next step.

---

## 1. Status

| Req | What | Status |
|---|---|---|
| Foundation | Config, model, rules service, route skeleton (`e01d15b`) | ✅ |
| 83 | Advisor requests extra hours for an advising student | ✅ Backend + frontend |
| 84 | Coordinator views all requests and their details | ✅ Backend + frontend (list from req 86, details panel) |
| 85 | Coordinator searches by student ID (`076be7d`, UI `0743e7e`) | ✅ Backend + frontend |
| 86 | Coordinator filters by advisor, decision, settlement option and status (`32036fb`, UI `0743e7e`) | ✅ Backend + frontend |
| 87 | Coordinator approves or rejects with a note (`32036fb`, UI `0743e7e`) | ✅ Backend + frontend |
| 88 | Advising student views approved requests (`d7a8fd4`, UI `0743e7e`) | ✅ Backend + frontend |
| 90 | Advising student chooses Pay now or Defer | ✅ "Choice only", see [section 9](#9-decisions-and-open-questions) |
| 95 | Status and decision history (`53dbab2`) | ✅ Backend + frontend |
| 91, 92 | Payment and deferral (teammate's `origin/Extra-hours-checkout`) | ⏳ Not joined: it uses its own models |
| 96 | Advisor withdraws a request before the coordinator decides | ✅ Backend + frontend |
| 97 | Not specified here | ⏳ Not started |

Check `git log` for the commits of anything without a hash above.

---

## 2. Files

| File | What it holds |
|---|---|
| `server/config/extraHours.js` | Every fixed number of the feature (limits, prices, allowance table) |
| `server/models/ExtraHoursRequest.js` | The Mongoose model for one extra-hours request |
| `server/services/extraHoursRules.js` | Pure rule functions (no database calls) |
| `server/services/extraHoursService.js` | All database work: create, preview, list, search, decide, settle, history, and the response shapes |
| `server/controllers/extraHoursController.js` | Thin handlers, one per endpoint in [section 7](#7-api-endpoints) |
| `server/routes/extraHoursRoutes.js` | Routes with auth and role checks |
| `server/src/app.js` | Mounts the router: `app.use('/api/extra-hours', extraHoursRoutes)` |
| `client/src/pages/advisor/AdvisorExtraHours.jsx` | `/advisor/extra-hours`: new-request form and the advisor's submitted requests (req 83) |
| `client/src/pages/coordinator/ExtraHoursRequests.jsx` | `/coordinator/extra-hours`: search, filters, list, details, decide (reqs 84–87) |
| `client/src/pages/student/MyExtraHours.jsx` | `/student/extra-hours`: approved requests, payment choice, history (reqs 88, 90, 95) |
| `client/src/components/extraHours/` | `NewRequestForm`, `ExtraHoursFilters`, `ExtraHoursDetails`, `DecisionDialog`, `SettlementDialog`, `WithdrawDialog`, `ExtraHoursHistory`, shared `ExtraHoursUi` components and `extraHoursFormat.js` helpers |

Routes are in `client/src/App.jsx` and the nav links in `client/src/components/Layout.jsx`. No npm packages were added.

### Teammates' data read directly

The `Course`, `CourseResult` and `Term` models and `Student.gpa` are not on this branch, but their data is in the shared database. Until the models are merged, the service **reads** (never writes) these collections directly: `courses` (code, name, credit hours), `courseresults` (failed or passed results), `terms` (the term with `isCurrent: true`), and `gpa` from the student document. This is the same approach teammates use in `advisingApprovals.js`. Once the models are merged, `populateCourseAndTerm` takes over by itself.

---

## 3. Official rules this code follows

From the CMS requirements sheet. **Do not change them.**

- **Req 83:** Probation students cannot receive extra hours. Other students may not exceed 34 total hours. A student not graduating within one year may add at most three hours above the standard allowance. A student graduating within one year may add hours up to the 34-hour maximum. Repeated-course hours cost EGP 1,000 each; new-course hours cost EGP 800 each.
- **Req 59:** Standard allowance is 34 hours for semesters 3–4, 30 for 5–6, 28 for 7, and 24 from 8 onward. On the GUC scale (0.7 best, 5.0 worst) probation is GPA **3.70 or above**. Probation students get 25% fewer hours (decimals rounded up) and cannot receive an increase. **Semesters 1–2 are not specified.**
- **Req 87:** Approval confirms eligibility and cost and lets the student settle. Approval alone does **not** activate the hours.
- **Req 90:** The request stays *Awaiting Payment Choice* until one option is confirmed.
- **Req 91:** Pay now uses the wallet or a **sandbox** gateway. Never store card numbers, CVVs or gateway passwords. Hours apply only after a successful payment.
- **Req 92:** Confirming deferral creates an outstanding charge on the next installment and activates the hours immediately. The amount must not also be charged to the wallet or gateway.
- **Req 95 statuses:** Awaiting Payment Choice, Paid, Deferred to Next Installment, Failed, Cancelled, Refunded.
- **Req 96:** An approved, rejected, paid or deferred request cannot be withdrawn. Approved requests use the cancellation or refund flow.

---

## 4. Constants (`server/config/extraHours.js`)

| Name | Value | Source |
|---|---|---|
| `MAX_TOTAL_HOURS` | `34` | Req 83 |
| `EXTRA_ABOVE_STANDARD` | `3` | Req 83 (students not graduating within one year) |
| `PRICE_REPEAT` | `1000` (EGP per hour) | Req 83 |
| `PRICE_NEW` | `800` (EGP per hour) | Req 83 |
| `PROBATION_GPA` | `3.7` | Req 59 |
| `PROBATION_REDUCTION` | `0.25` | Req 59. **Defined but not used yet**, see [section 9](#9-decisions-and-open-questions) |
| `STANDARD_ALLOWANCE` | table below | Req 59 |

`STANDARD_ALLOWANCE` is a frozen array of rows `{ fromSemester, toSemester, hours }`:

| `fromSemester` | `toSemester` | `hours` |
|---|---|---|
| 3 | 4 | 34 |
| 5 | 6 | 30 |
| 7 | 7 | 28 |
| 8 | `Infinity` | 24 |

Semesters 1 and 2 are left out on purpose because the documents do not specify them.

**Rule for contributors:** never hard-code any of these numbers anywhere else. Import them from this file.

---

## 5. Model: `ExtraHoursRequest` (`server/models/ExtraHoursRequest.js`)

Saved in the `extrahoursrequests` collection. Has `createdAt` and `updatedAt` (`timestamps: true`).

### Main attributes

| Attribute | Type | Rules |
|---|---|---|
| `student` | ObjectId → `User` | required. The advising student |
| `advisor` | ObjectId → `User` | required. The advisor who made the request |
| `term` | ObjectId → `Term` | optional in the schema, but req 83 always sets the current term. The team's term model is named `Term` |
| `courses` | array of `requestedCourse` | default `[]`, see below |
| `totalHours` | Number | min `0`, default `0` |
| `totalCost` | Number | min `0`, default `0` (EGP) |
| `eligibility` | `eligibility` sub-document | snapshot of the check, see below |
| `decision` | String | one of `DECISIONS`, default `'Pending'` |
| `decisionNote` | String | trimmed. Reason given by the person who decided |
| `decidedBy` | ObjectId → `User` | who approved or rejected |
| `decidedAt` | Date | when it was approved or rejected |
| `withdrawnAt` | Date | when it was withdrawn |
| `settlementOption` | String | one of `SETTLEMENT_OPTIONS`, default `null` |
| `settlementStatus` | String | one of `SETTLEMENT_STATUSES`, default `'NotApplicable'` |
| `settledAt` | Date | when it was paid or deferred |
| `history` | array of `historyEntry` | req 95, default `[]`, see below |

### `historyEntry` (each item of `history`, no `_id`)

Every change pushes one entry **in the same update as the change**. Use `historyEntry()` from the service.

| Attribute | Type | Rules |
|---|---|---|
| `at` | Date | required |
| `event` | String | `Submitted`, `Decided`, `Withdrawn`, `SettlementOptionChosen` or `SettlementStatusChanged` |
| `decision`, `settlementOption`, `settlementStatus` | String | the values **right after** the event |
| `note` | String | optional (the coordinator's note on `Decided`) |
| `by.user`, `by.role` | ObjectId, String | who acted. Role is a user role or `system` |

Requests saved before this list existed get their missing steps rebuilt from `createdAt`, `decidedAt`, `withdrawnAt` and `settledAt`, marked `reconstructed: true`.

### `requestedCourse` (each item of `courses`, no `_id`)

| Attribute | Type | Rules |
|---|---|---|
| `course` | ObjectId → `Course` | required |
| `creditHours` | Number | required, min `1` |
| `isRepeat` | Boolean | required. `true` = repeated course, `false` = new course |
| `pricePerHour` | Number | required, min `0`. **Set by the server only** |
| `subtotal` | Number | required, min `0`. **Set by the server only** |

### `eligibility` (snapshot, no `_id`)

Saved at request time so the decision can still be explained if the student's data changes later.

| Attribute | Type | Meaning |
|---|---|---|
| `semester` | Number (min 1) | student's semester at request time |
| `gpa` | Number (0.7–5) | student's GPA at request time |
| `onProbation` | Boolean | `gpa >= 3.7` |
| `standardAllowance` | Number | from the req 59 table |
| `currentExtraHours` | Number | hours from the student's other **active** requests (Paid or Deferred) in the same term |
| `graduatingWithinYear` | Boolean | whether the student graduates within one year |
| `maxTotalAllowed` | Number | the highest total this student may reach |
| `passed` | Boolean | `true` if eligible |
| `reasons` | [String] | every reason the check failed (empty if passed) |

### Enums (exported from the model file)

```js
const { DECISIONS, SETTLEMENT_OPTIONS, SETTLEMENT_STATUSES } = require('../models/ExtraHoursRequest');
```

| Name | Value |
|---|---|
| `DECISIONS` | `['Pending', 'Approved', 'Rejected', 'Withdrawn']` |
| `SETTLEMENT_OPTIONS` | `[null, 'PayNow', 'Defer']` |
| `SETTLEMENT_STATUSES` | `['NotApplicable', 'AwaitingPaymentChoice', 'Paid', 'DeferredToNextInstallment', 'Failed', 'Cancelled', 'Refunded']` |

`decision` (did the advisor/approver say yes?) and `settlementStatus` (has it been paid?) are **two separate fields**. `NotApplicable` means the request is not approved yet. The other settlement values are the req 95 statuses.

| Display text (req 95) | Stored value |
|---|---|
| Awaiting Payment Choice | `AwaitingPaymentChoice` |
| Paid | `Paid` |
| Deferred to Next Installment | `DeferredToNextInstallment` |
| Failed | `Failed` |
| Cancelled | `Cancelled` |
| Refunded | `Refunded` |

### Indexes

One index each on `student`, `advisor`, `decision`, `settlementOption` and `settlementStatus`.

---

## 6. Rule functions (`server/services/extraHoursRules.js`)

All four are **pure**: no database calls. The caller loads the data and passes it in.

Bad input throws an `Error` with `error.statusCode = 400`, so a controller can return it as a 400 response.

### `getStandardAllowance(semester)` → Number

Returns the req 59 allowance for that semester.

- Throws (400) if `semester` is not a whole number ≥ 1.
- Throws (400) `"No standard allowance is defined for semester X."` for semesters 1 and 2.

### `checkEligibility(student, requestedHours)` → result

Input:

| Field | Type | Rules |
|---|---|---|
| `student.semester` | whole number | must be in the allowance table |
| `student.gpa` | number | 0.7 to 5.0 |
| `student.graduatingWithinYear` | boolean | required |
| `student.currentExtraHours` | whole number | ≥ 0, default `0` |
| `requestedHours` | whole number | ≥ 1 |

Logic:

```
standardAllowance = getStandardAllowance(semester)
onProbation       = gpa >= 3.7
maxTotalAllowed   = graduatingWithinYear ? 34 : min(34, standardAllowance + 3)
newTotal          = standardAllowance + currentExtraHours + requestedHours
```

It fails, collecting every reason, when:

1. `onProbation` → `"Probation students cannot receive extra hours."`
2. `newTotal > 34` → `"The new total of N hours exceeds the 34-hour maximum."`
3. otherwise, `newTotal > maxTotalAllowed` → `"Students not graduating within one year may add at most 3 hours above the standard allowance of S (maximum M); the new total would be N."`

Rules 2 and 3 never both appear for the same request.

Returns `{ passed, reasons, standardAllowance, maxTotalAllowed, onProbation }`.

### `calculateCost(courses)` → result

Input: a non-empty array of `{ creditHours, isRepeat, ...anything else }`.

- `creditHours` must be a whole number ≥ 1 and `isRepeat` must be a boolean, or it throws (400).
- For each course it sets `pricePerHour` (1000 if repeat, 800 if new) and `subtotal = creditHours × pricePerHour`.
- Any `pricePerHour` or `subtotal` sent by the client is **overwritten**. Other fields (such as `course`) are kept.

Returns `{ courses, totalHours, totalCost }`.

Example: 3 repeated hours + 2 new hours = 3000 + 1600 = **4600 EGP**.

### `isActive(request)` → Boolean

`true` only when `request.settlementStatus` is `'Paid'` or `'DeferredToNextInstallment'`. Approval alone returns `false` (req 87).

Any code that counts a student's usable hours must use this function.

---

## 7. API endpoints

All routes are mounted at `/api/extra-hours` and need `Authorization: Bearer <token>` from `POST /api/auth/login`. Errors are always `{ message }` (plus `reasons` when eligibility fails).

| Method and path | Who | Req | What |
|---|---|---|---|
| `POST /` | assigned advisor | 83 | Create a request. Body `{ student, courses: [courseId], requestedHours, graduatingWithinYear }`. 201 |
| `POST /preview` | assigned advisor | 83 | Same checks and prices, nothing saved. Returns `{ eligible, reasons, courses, totalHours, totalCost, eligibility }` |
| `GET /courses` | advisor | 83 | Courses to pick from: `{ courses: [{ id, courseCode, name, creditHours }] }` |
| `GET /submitted` | advisor | 83, 95 | The advisor's own requests, same filters and paging as `GET /` |
| `GET /` | coordinator | 84, 86 | All requests. Filters `advisor`, `decision`, `settlementOption` (`PayNow`, `Defer`, `none`), `settlementStatus`, `studentId`; paging `page`, `limit` (≤ 100) |
| `GET /advisors` | coordinator | 86 | Advisors for the filter dropdown |
| `GET /search?studentId=` | coordinator | 85 | One student's requests (details below) |
| `PATCH /:id/decision` | coordinator | 87 | Body `{ decision: 'Approved' \| 'Rejected', note }` (note 1–500 chars) |
| `PATCH /:id/withdraw` | submitting advisor | 96 | No body. Pending only; approved (also paid or deferred), rejected or already withdrawn requests get 409 |
| `GET /mine` | advising student | 88 | Own Approved requests |
| `GET /mine/:id` | advising student | 88 | One own Approved request (others: 404) |
| `POST /mine/:id/settlement` | advising student | 90 | Body `{ option: 'PayNow' \| 'Defer', confirm: true }` |
| `GET /:id/history` | coordinator, submitting advisor, owning advising student | 95 | Current status + history. Staff see names, students see roles |

**Create (req 83) checks, in order:** valid body (unknown fields, prices or totals are rejected) → student exists (404), is advising (400) and is assigned to this advisor (403) → a current term exists (409) → no other open request this term (409) → courses exist with valid credit hours (400) → no course already passed (400) → `requestedHours` equals the courses' total (400) → valid GPA (400) → semester has an allowance (400 for 1–2) → the req 83 rules (400 with `reasons`). Prices come from config: failed before = repeat (EGP 1,000/h), otherwise new (EGP 800/h).

**Decide (req 87):** re-checks eligibility with the student's current data, then saves with one atomic update filtered on `decision: 'Pending'` (a second or simultaneous decision gets 409). Approval moves the request to `AwaitingPaymentChoice` and notifies the student. It never activates hours.

**Withdraw (req 96):** one atomic update filtered on `decision: 'Pending'` sets `decision: 'Withdrawn'` and `withdrawnAt`, and records a `Withdrawn` history entry. If the coordinator decides at the same moment, only one succeeds. A withdrawn request is no longer "open", so a new request can be submitted for the student. Approved requests get "use the cancellation or refund flow" (that flow belongs to the payment side, reqs 91–94).

**Settle (req 90):** saves only the choice; the status stays `AwaitingPaymentChoice`. Allowed only while Approved and Awaiting Payment Choice (409 otherwise); switching between options is allowed.

### `GET /api/extra-hours/search?studentId=64-12345` (req 85)

Coordinator searches every extra-hours request of one student by their student ID.

- **Who:** `coordinator` only (`protect` + `authorizeRoles('coordinator')`).
- **Input:** `studentId` query parameter. Spaces around it are trimmed. It must match `^\d{2}-\d{4,5}$`, the same format as `Student.studentId`. It is an **exact match**, not a partial search.
- **Order:** newest request first.
- **Service:** `searchRequestsByStudentId(studentId)` in `extraHoursService.js`.

| Case | Status | Body |
|---|---|---|
| Found (with or without requests) | 200 | `{ student, requests }` |
| `studentId` missing, empty or sent twice | 400 | `{ "message": "Enter a student ID, for example 64-12345." }` |
| Wrong format | 400 | `{ "message": "Student ID must look like 64-12345." }` |
| No student with that ID | 404 | `{ "message": "No student found with this ID." }` |
| No or invalid token | 401 | `{ "message": "Not authorized, ..." }` |
| Role is not coordinator | 403 | `{ "message": "Access denied for this role" }` |

Response shape (200):

```json
{
  "student": { "id": "...", "studentId": "64-12345", "fullName": "...", "email": "...@student.guc.edu.eg", "studentType": "Advising", "currentSemester": 5 },
  "requests": [
    {
      "id": "...",
      "advisor": { "id": "...", "fullName": "...", "email": "...@guc.edu.eg" },
      "term": null,
      "courses": [{ "course": { "id": "..." }, "creditHours": 3, "isRepeat": true, "pricePerHour": 1000, "subtotal": 3000 }],
      "totalHours": 3, "totalCost": 3000,
      "eligibility": { "...": "snapshot, see section 5" },
      "decision": "Pending", "decisionNote": null, "decidedBy": null, "decidedAt": null, "withdrawnAt": null,
      "settlementOption": null, "settlementStatus": "NotApplicable", "settledAt": null,
      "createdAt": "...", "updatedAt": "..."
    }
  ]
}
```

Notes:

- Users (`advisor`, `decidedBy`) are populated with `fullName` and `email` only, so passwords and reset codes can never be returned.
- `course` gets `courseCode` and `name`, and `term` gets `academicYear` and `season`: from the models when they are loaded, otherwise read from the `courses` and `terms` collections (see [section 2](#2-files)). An id that cannot be found is returned as `{ id }`.

---

## 8. Rules for anyone continuing this code

1. **Branch:** work only on `feature/extra-hours-requests`. Never commit to `main`. Never use `git push --force`, `git reset --hard` or rebase.
2. **Push:** only push when the owner asks, and only to `origin feature/extra-hours-requests`.
3. **Prices and totals always come from the server** (`calculateCost`). Never read `pricePerHour`, `subtotal`, `totalHours` or `totalCost` from a request body.
4. **Repeat or new is decided by the server** from the student's academic history, never by the client.
5. **Hours are active only when `isActive(request)` is true.** Never activate hours on approval.
6. **Rule logic goes in `services/`.** Controllers stay thin: read input, call a service, send the response.
7. **Response format** (same as the rest of the project): success returns plain JSON; errors return `{ message }` with the correct status code.
8. **Auth:** use `protect` from `server/middleware/authMiddleware.js`. It sets `req.user` (password excluded). Never return passwords, hashes, OTPs or tokens.
9. **Do not invent rules.** If the documents do not say something, ask the owner (see section 9).
10. **No new npm packages** without asking the owner first.
11. **Frontend colours** come only from CSS variables in `client/src/styles/theme.css`, never raw hex.

---

## 9. Decisions and open questions

The course documents do not specify these. The owner decided:

| Topic | Decision |
|---|---|
| Missing models | Do not merge. Read teammates' collections directly (section 2) |
| Who may create | Only the student's **assigned** advisor (`Student.advisor`), otherwise 403 |
| Repeated course | A **failed** result makes it a repeat; an already **passed** course is rejected (400); no history means new |
| Graduating within one year | The **advisor answers** it on the form; saved in the eligibility snapshot |
| Term | The term with **`isCurrent: true`**; 409 if none is set |
| Semesters 1–2 | Rejected with 400 (no allowance defined) |
| Probation | **GPA ≥ 3.70**; a missing GPA gives 400 |
| Not eligible | **400** with `reasons` |
| Open requests | Only **one open** request (Pending, or Approved and Awaiting Payment Choice) per student per term, otherwise 409 |
| Response note (req 87) | Required for both decisions, 1–500 characters |
| Approval re-check (req 87) | Uses current semester and GPA; "current extra hours" = active requests in the same term |
| Notifications | The **student** is notified of the coordinator's decision |
| Student visibility | Req 88 list: Approved only. Req 95 history: all of the student's own requests |
| History names (req 95) | Staff see names; students see roles only |
| Req 90 | **Choice only**: the status stays Awaiting Payment Choice until reqs 91/92 pay or confirm the deferral |
| Req 96 | Only the advisor who **submitted** the request may withdraw it (same rule as the req 95 history); others get 404. Nobody is notified |

Still open:

| # | Question |
|---|---|
| 1 | Which data model does the team share for payments? Teammates' `Extra-hours-checkout` uses `ExtraHoursApproval` and `ExtraHoursCharge`. Until that is agreed, reqs 91/92 are not connected to these requests |
| 2 | Should coordinators be notified when a request is created? |
| 3 | May administrators see the request history (currently 403)? |
| 4 | The one-open-request rule is checked before saving. Two submissions in the same instant could both pass; a unique index would need a team decision on the model |
| 5 | Req 59's "25% fewer hours, decimals rounded up" for probation (allowance rounded up, or reduction rounded up)? Not needed yet, since probation students are refused extra hours either way |
| 6 | The req 73 draft scheduler (teammate branch) counts approved-but-unpaid hours; it should count only active ones (`isActive`) |

### Role note

On `main`, advisors have `role: 'advisor'`. On `origin/sprint1-final`, there is no `advisor` role: an advisor is a user with `role: 'ta'` and `inAdvisingSystem: true`, checked by `requireAdvisor` and `isAdvisor()` in `server/utils/roles.js`. Use whichever version is on this branch when you add role checks.

---

## 10. How to check the rule functions

There is no test framework in the project. From the `server` folder, run:

```bash
node -e "
const r = require('./services/extraHoursRules');
const s = (semester, gpa, graduatingWithinYear) => ({ semester, gpa, graduatingWithinYear, currentExtraHours: 0 });
console.log('1 probation        ', r.checkEligibility(s(5, 3.7, false), 1).passed, '(expect false)');
console.log('2 sem5 30+3=33     ', r.checkEligibility(s(5, 2.0, false), 3).passed, '(expect true)');
console.log('3 sem5 30+4=34     ', r.checkEligibility(s(5, 2.0, false), 4).passed, '(expect false)');
console.log('4 sem3 34+1=35     ', r.checkEligibility(s(3, 2.0, false), 1).passed, '(expect false)');
console.log('5 sem7 grad 28+6=34', r.checkEligibility(s(7, 2.0, true), 6).passed, '(expect true)');
console.log('6 sem7 grad 28+7=35', r.checkEligibility(s(7, 2.0, true), 7).passed, '(expect false)');
console.log('cost 3 repeat+2 new', r.calculateCost([{ creditHours: 3, isRepeat: true }, { creditHours: 2, isRepeat: false }]).totalCost, '(expect 4600)');
"
```

To check that the server starts, run `npm run dev` in `server`, then `GET http://localhost:5000/api/health` should return `200 {"status":"ok"}`.
