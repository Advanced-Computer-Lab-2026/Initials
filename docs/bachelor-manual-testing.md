# Normal-student bachelor testing

Run `npm.cmd run seed:bachelor-demo` from `server` to add these database fixtures. It preserves existing results and schedules on reruns. Newly created student accounts use password `1234`; their email uses `firstname.lastname.studentid@student.guc.edu.eg`, with the dash removed from the student ID.

Sign in as a coordinator, open **Students**, search by ID, then open **Bachelor schedule**. Add the project on behalf of the student.

| Student ID | Name | Expected result |
| --- | --- | --- |
| 65-81001 | Omar Hassan | Eligible, semester 8; try adding the project without accompanying courses. |
| 65-81002 | Laila Adel | Blocked: normal students take the project only in semester 8 or 10. |
| 65-81003 | Nour Samir | Eligible, semester 10; use Spring 2026-2027 for the course-limit tests below. |
| 65-81004 | Hana Tarek | Semester 7: eligibility notice, no builder. |
| 65-81005 | Karim Wael | RPW incomplete: eligibility notice, no builder. |
| 65-81006 | Salma Nabil | Three failed early courses: eligibility notice, no builder. |
| 65-81007 | Youssef Omar | Inactive account: reactivation notice, no builder. |

Eligibility is calculated from actual catalogue, curriculum and result documents. There are no special cases for these IDs in application code. Nour has two failed early humanities, with every English course passed, which exercises the permitted one-or-two-failure exception.

## Add a project and test course limits

For **65-81003**, select **Spring 2026-2027** and **Create draft**.

1. Add **CSEN 1001 — Computer and Network Security** (4h), **CSEN 1002 — Advanced Computer Lab** (4h), **DE 404 — German 4** (4h), and **MNGT 601 — Introduction to Management** (2h).
2. Click **Add bachelor project**. Expect success, four retained courses, and **14 extra hours** awaiting approval/payment. Reload the page: the project and selections should remain.
3. Try adding **CSEN 1003 — Compiler**. Expect rejection: a third core course is not allowed.
4. Remove CSEN 1001; add CSEN 1003. Expect success: two core courses again.
5. Try adding **HUMA 1001 — Project Management**. Expect rejection: a third humanities course is not allowed.
6. Remove MNGT 601; add HUMA 1001. Expect success and **16 extra hours**.
7. Select Winter 2026-2027 in the project selector. Expect a message that the project is already scheduled in Spring; another active attempt must be blocked.
8. Return to Spring and assign the available lecture/tutorial/lab sessions. Clashing or full sessions must be rejected. Removing a course with assigned sessions must release its seats.

For an isolated category check, reduce the schedule to two core courses and attempt a third core; repeat with two humanities and a third humanities. This distinguishes category limits from the overall four-course cap.

The seed does not pre-create drafts or approvals. Final processing and payment approval require the corresponding team workflows to be integrated.

## Exchange semesters 8 and 10

Use Omar Hassan (**65-81001**, semester 8). Before selecting draft courses, choose **Semester 10 — take semester-10 coursework in semester 8** in the bachelor semester selector. Select **Spring 2026-2027**. The course builder now uses published semester-10 offerings, including electives, under regular credit-hour rules. Standard group assignment also looks up semester-10 templates while the student's current semester remains 8. Prerequisites, completion, publication, offering season and capacities still apply.

Adding the project in this coursework semester must be blocked. When the student progresses to semester 10, their saved choice makes that the project semester, with at most two core and two permitted humanities. Semester 9 is allowed only for advising students, not normal students. Existing courses and slots are never silently deleted when changing the semester choice; a nonempty draft or an existing project blocks changes.
