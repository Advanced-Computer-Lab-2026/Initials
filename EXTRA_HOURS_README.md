# Extra Credit Hours — Attributes & Variables

Reference for everything added on the `feature/extra-hours-requests` branch for the **Extra Credit Hours** feature (requirements 83, 84, 85, 86, 87, 88, 90, 96 and 97).

Read this before you edit any extra-hours file. It lists every constant, attribute and function, the rules they come from, what is finished, what is not, and the open questions that must be answered before the next step.

---

## 1. Status

| Part | Status |
|---|---|
| Foundation: config, model, rules service, empty route (commit `e01d15b`) | ✅ Done and pushed |
| Req 83: advisor creates an extra-hours request (`POST /api/extra-hours`) | ⏸ On hold, see [section 9](#9-open-questions-must-be-answered-before-req-83) |
| Req 85: coordinator searches requests by student ID (`GET /api/extra-hours/search`) | ✅ Backend done, see [section 7](#7-api-endpoints). No frontend yet |
| Reqs 84, 86, 87, 88, 90, 96, 97 | ⏳ Not started |
| Frontend | ⏳ Not started (no extra-hours page exists yet) |

Because req 83 is on hold, there is no API to create requests yet, so the database has no real extra-hours requests.

---

## 2. Files

| File | What it holds |
|---|---|
| `server/config/extraHours.js` | Every fixed number of the feature (limits, prices, allowance table) |
| `server/models/ExtraHoursRequest.js` | The Mongoose model for one extra-hours request |
| `server/services/extraHoursRules.js` | Pure rule functions (no database calls) |
| `server/services/extraHoursService.js` | Database work (search by student ID) and the response shape |
| `server/controllers/extraHoursController.js` | Thin handlers: `searchByStudentId` |
| `server/routes/extraHoursRoutes.js` | Routes with auth and role checks |
| `server/src/app.js` | Mounts the router: `app.use('/api/extra-hours', extraHoursRoutes)` |

No npm packages were added.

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
| `PROBATION_REDUCTION` | `0.25` | Req 59. **Defined but not used yet**, see [section 9](#9-open-questions-must-be-answered-before-req-83) |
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
| `term` | ObjectId → `Term` | optional. The team's term model is named `Term` (there is no `AcademicTerm` model) |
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
| `currentExtraHours` | Number | hours already in this student's other open requests |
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

All routes are mounted at `/api/extra-hours` and need `Authorization: Bearer <token>` from `POST /api/auth/login`.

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
- `course` gets `courseCode` and `name`, and `term` gets `academicYear` and `season`, **only when the `Course` and `Term` models are loaded**. They are not on this branch yet, so for now only `{ id }` is returned. This switches on by itself once those models are merged in.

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

## 9. Open questions (must be answered before req 83)

These are **not specified by the course documents**. Ask the owner; do not guess.

| # | Question |
|---|---|
| 1 | **Missing models (blocker).** This branch is based on `main`, which has no `Course`, `Term`, GPA field or course history (`CourseResult`). They exist on `origin/sprint1-final`, which is not merged into `main`. Merge `sprint1-final` into this branch, or wait for the team to merge it into `main`? |
| 2 | May **any** advisor create a request, or only the student's **assigned** advisor (`Student.advisor`)? |
| 3 | How is a **repeated course** detected? Any earlier `CourseResult` for that course, or only a failed one? Reject if the course was already passed? What if the student has no history? |
| 4 | How is **"graduating within one year"** decided? No data for it exists anywhere. |
| 5 | Which **term** is a request for: the current term, or one the advisor picks? |
| 6 | What happens for students in **semesters 1–2** (not in the allowance table)? |
| 7 | Probation check: GPA only, or also `academicStanding === 'Probation'`? What if GPA is missing? |
| 8 | Not-eligible response: **400** or **422**? |
| 9 | May a student have **more than one open request per term**? |
| 10 | Should coordinators be **notified** when a request is created (the notification service exists)? |
| 11 | Req 59 says probation students get "25% fewer hours, decimals rounded up". Does that mean the allowance is rounded up (30 × 0.75 = 22.5 → 23) or the reduction is rounded up (7.5 → 8, so 22)? Not needed yet, since probation students are refused extra hours either way. |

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
