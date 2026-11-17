# Advising schedule validation and finalization (79–82)

Advisors in the advising system and coordinators can perform these actions for **any active advising student**, regardless of advisor assignment. Normal-student bachelor drafts are a separate flow.

## Lifecycle

1. **Draft:** staff can edit; students cannot view or submit session-change requests.
2. **Ready for Student Review:** all structural validation passes. Courses and slots become read-only; the student can view the schedule and submit or withdraw pre-processing session-change requests.
3. **Processed:** fresh validation passes, every Pending request/required approval is resolved, and extra hours are approved and Paid or Deferred. The student can view and download the final schedule; new pre-processing requests are rejected by the backend.
4. **Reopen:** requires a nonblank reason (up to 2000 characters). Returns to Draft, clears readiness/processing dates, and hides the schedule from the student. Courses and reserved seats are preserved. The reason is stored with the REOPENED audit action and appears in student scheduling history. Sharing requires validation and marking ready again.

A schedule shared for review can also be **returned to Draft to fix issues**, without processing it first. This requires a reason and records REVIEW_WITHDRAWN. Pending session-change requests are marked Cancelled with that reason in the same transaction, keeping their history while preventing stale requests from blocking the corrected schedule. This also repairs older drafts whose workflow history still marks them shared/locked.

Every transition saves the schedule and its audit action in one transaction. Request submission and withdrawal write the same schedule document, so processing cannot race past a newly Pending request. Existing editing endpoints require Draft status inside their transactions.

## Staff APIs

All paths start `/api/advising-drafts/:studentId` and require staff authentication.

| Method/path | Payload | Result |
| --- | --- | --- |
| GET `/validation?termId=...` | — | All issues, schedule status, freshness timestamp, action availability |
| POST `/ready` | `{termId, expectedUpdatedAt?}` | Marks a structurally valid Draft ready |
| POST `/process` | `{termId, expectedUpdatedAt?}` | Finalizes a ready schedule after all processing checks |
| POST `/reopen` | `{termId, reason, expectedUpdatedAt?}` | Reopens a processed schedule with an audit reason |
| POST `/return-to-draft` | `{termId, reason, expectedUpdatedAt?}` | Withdraws review, restores editing, hides the schedule and cancels stale Pending requests |

Issues have `code`, `message`, `blocksReady`, and `blocksProcessing`, with course/slot IDs where applicable. Validation covers required courses (approved removals remain optional), required lecture/tutorial/lab counts, prerequisites, completed/duplicate courses, published offerings, term/season/major/semester eligibility, every timetable overlap, missing/invalid sessions, seat counts, and current/approved credits. A full session is valid when the student already holds a reserved seat. All applicable issues are returned together.

Required courses due **in the selected term** must be selected. Earlier curriculum courses that cannot yet be scheduled because of prerequisites, season, publication or major/semester eligibility are returned separately as `deferredCourses`; they remain in the curriculum and are shown under an expandable Later courses list. They do not generate missing-course blockers for this term. Selecting such a course anyway still triggers the applicable prerequisite/offering validation errors. A currently taken prerequisite is not a completed prerequisite and never grants concurrent eligibility.

Payment-choice and Pending-request issues block processing, rather than preventing a completed schedule from being shared for review. Academic credit limits require actual course-specific extra-hour approval to exceed the standard allowance. Bachelor accompanying hours need approval/payment even below that allowance.

## Student request APIs

`/api/advising-slot-requests` uses the signed-in student's identity; a supplied `studentId` is ignored. Only advising students are allowed.

- GET `?termId=...`: own request history.
- GET `/options?termId=...&originalSlotId=...`: same-course, same-type alternatives, capacity and clash information while Ready for Student Review.
- POST `{termId, originalSlotId, replacementSlotId}`: creates a Pending request without changing assigned slots or reserving the replacement seat.
- DELETE `/:requestId` with `{termId}`: withdraws the student's own Pending request before processing.

## Staff slot-change decisions (48)

Under `/api/advising-drafts/:studentId/slot-requests`:

- GET `?termId=...`: all requests for this student/term, including original/requested/approved sessions and any response note.
- GET `/:requestId/options?termId=...`: current same-course, same-type alternatives, remaining capacities and clash flags.
- POST `/:requestId/decision` with `{termId, decision: "approve" | "reject", replacementSlotId?, responseNote?}`: records the decision. Approval requires the exact replacement ID; the note is optional and limited to 2000 characters.

An active advisor or coordinator may decide requests for any advising student. Only Pending requests on a schedule physically Ready for Student Review can be decided. Approval revalidates the selected replacement, reserves its seat using a guarded atomic increment, releases the original seat, checks the updated schedule and saves the schedule/request/audit in one transaction. Every failure rolls back all changes. Rejection changes no courses or seat counts. The student's requested replacement is preserved separately from the exact approved replacement. The weekly schedule continues to report Ready for Student Review; the separate workflow status can report remaining Pending requests.

The schedule remains Ready for Student Review after either decision. Remaining Pending requests continue to block processing. Processed/reopened schedules reject decisions, and duplicate decisions cannot consume another seat. Students see the decision and response note in My schedule. To test reopening: submit a request as the student, decide it as staff, resolve all Pending requests, process, and then reopen with a reason.

## Integration contracts

These features consume approval/payment state; they never create or approve payments on a student's behalf.

- `mandatoryremovalrequests`: existing reader consumes Approved/approved decisions by student/course. Pending/pending decisions block processing for the selected term; legacy decisions without a term are also considered.
- `extrahoursapprovals`: student, term, courses, hours, status Approved/approved. Coverage is course-specific and cannot be double-counted. Pending/pending records block processing.
- `StudentSchedule.extraHours`: current total, approvalStatus **Approved**, and paymentStatus **Paid** or **Deferred** are required when extra hours exist. Financial workflows must update these authoritative fields after the corresponding confirmed approval/settlement; draft changes invalidate old choices through the existing course-selection handlers.
- Approval/request/settlement writers merged later must participate in the shared schedule transaction lock and enforce the Ready/Draft/Processed state gates. Writing an unrelated collection alone cannot serialize a new unresolved request against processing.

Missing approvals or payment decisions never default to success. Verify final field/collection names with the approval and payment owners when merging.

## Checks

Run `npm.cmd test` in `server`. To exercise the actual transaction race against an isolated, automatically cleaned-up database, set `RUN_MONGO_WORKFLOW_TESTS=1` and run `node --test tests/advisingWorkflowMongo.test.js`. It validates student visibility, request ownership/duplicates, Pending-request and approval/payment blocks, finalization, reopening reasons, preservation of seats, and sharing again after reopening.
