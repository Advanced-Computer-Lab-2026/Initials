# Semester 7 schedule-swap testing

Select **Winter 2026-2027**. Adham and Hana now have the full published CS semester-7 curriculum, matching the 40 new CS semester-7 students.

| Student | Email | Tutorial | Password |
|---|---|---|---|
| Adham Elhagrasy | `adham.elhagrasy@student.guc.edu.eg` | 41 | Existing password |
| Hana Tarek | `hana.tarek.6581004@student.guc.edu.eg` | 51 | Existing password |
| Ahmed Shawky | `ahmed.shawky.6750241@student.guc.edu.eg` | 41 | 1234 |
| Amr Shawky | `amr.shawky.6750261@student.guc.edu.eg` | 51 | 1234 |

All four take **CSEN 701, CSEN 702, CSEN 703 and CSEN 704**, including every required lecture, tutorial and lab. Matching destinations are tutorials **41, 42, 51 and 52**, excluding the student's current tutorial. Tutorials 41/42 belong to lecture group 5; 51/52 belong to lecture group 6.

## Test requirements 35–39

1. **35** — As Adham, select tutorial 51 and optionally another destination. Review and submit. Your current timetable is read-only; the open-request note explains why another request is blocked.
2. **36** — As Hana, open Available swaps. Adham's request should appear anonymously because her tutorial is a desired destination and their subjects match.
3. **37** — Review and accept. Adham moves to tutorial 51 and Hana to 41. Check all lecture/tutorial/lab assignments, registrations and seat counts. The same request cannot complete twice. Use other students in tutorial 51 in a second browser to test competing completions.
4. **38** — Both see completed history. Other students cannot see their personal history.
5. **39** — Submit a fresh request and withdraw it. It should disappear from available swaps and show Withdrawn in history. Completed, expired and withdrawn requests cannot be withdrawn again.

The initial assignments change as you test. No sample open swap requests are created in advance.

## Teaching staff

All **466** sessions from the larger intake now have instructors. Thirteen additional TA accounts were added to cover the previously unassigned sessions; existing lecturers are retained. Newly assigned staff have no overlapping classes in this term. Their directory entries and course-offering instructor lists are linked.

New TA credentials are in [demo/intake-teaching-staff.md](demo/intake-teaching-staff.md), password **1234**. Existing account passwords were not changed. Previously synced Google Calendar events need another Sync now to reflect the updated schedules and staff.

## Seed commands

From `server`, preview the staffing and Adham/Hana update with `npm.cmd run seed:swaps`. To apply, use `npm.cmd run seed:swaps -- --apply`. It does not create duplicate staff. Reapplying restores Adham and Hana's initial 41/51 assignments and withdraws their current open requests, since those describe the old assignments. Local backups are saved under the ignored `server/demo/backups/` folder.

For the full 400-student roster and other semesters, see [NORMAL_STUDENT_TEST_DATA.md](NORMAL_STUDENT_TEST_DATA.md). The separate `Swap demo 35-39` terms and fictional course-code dataset were removed earlier.
