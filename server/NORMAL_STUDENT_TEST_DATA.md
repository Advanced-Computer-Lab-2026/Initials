# Normal student test accounts

Term: **Winter 2026-2027**. Password: **1234** for all new accounts.

400 new Normal students have processed schedules and registrations. Existing students, passwords, schedules, courses and terms are preserved. Names are realistic fictional test identities.

## Accounts to start with

| Name | Email | Major | Semester | Tutorial |
|---|---|---|---|---|
| Ahmed Mansour | ahmed.mansour.6750001@student.guc.edu.eg | CS | 1 | 41 |
| Amr Mansour | amr.mansour.6750021@student.guc.edu.eg | CS | 1 | 51 |
| Ahmed El Sherif | ahmed.el.sherif.6750041@student.guc.edu.eg | DMET | 1 | 61 |
| Amr El Sherif | amr.el.sherif.6750061@student.guc.edu.eg | DMET | 1 | 71 |
| Ahmed Fawzy | ahmed.fawzy.6750081@student.guc.edu.eg | CS | 3 | 41 |
| Amr Fawzy | amr.fawzy.6750101@student.guc.edu.eg | CS | 3 | 51 |
| Ahmed Abdel Aziz | ahmed.abdel.aziz.6750121@student.guc.edu.eg | DMET | 3 | 61 |
| Amr Abdel Aziz | amr.abdel.aziz.6750141@student.guc.edu.eg | DMET | 3 | 71 |
| Ahmed El Masry | ahmed.el.masry.6750161@student.guc.edu.eg | CS | 5 | 41 |
| Amr El Masry | amr.el.masry.6750181@student.guc.edu.eg | CS | 5 | 51 |
| Ahmed Helmy | ahmed.helmy.6750201@student.guc.edu.eg | DMET | 5 | 61 |
| Amr Helmy | amr.helmy.6750221@student.guc.edu.eg | DMET | 5 | 71 |
| Ahmed Shawky | ahmed.shawky.6750241@student.guc.edu.eg | CS | 7 | 41 |
| Amr Shawky | amr.shawky.6750261@student.guc.edu.eg | CS | 7 | 51 |
| Ahmed Salah | ahmed.salah.6750281@student.guc.edu.eg | DMET | 7 | 61 |
| Amr Salah | amr.salah.6750301@student.guc.edu.eg | DMET | 7 | 71 |
| Ahmed Abdel Rahman | ahmed.abdel.rahman.6750321@student.guc.edu.eg | CS | 9 | 41 |
| Amr Abdel Rahman | amr.abdel.rahman.6750341@student.guc.edu.eg | CS | 9 | 51 |
| Ahmed El Sayed | ahmed.el.sayed.6750361@student.guc.edu.eg | DMET | 9 | 61 |
| Amr El Sayed | amr.el.sayed.6750381@student.guc.edu.eg | DMET | 9 | 71 |

Full roster: [demo/normal-students-roster.csv](demo/normal-students-roster.csv).

Adham Elhagrasy is now assigned to CS semester 7 tutorial **41**, and Hana Tarek to **51**, with CSEN 701, CSEN 702, CSEN 703 and CSEN 704. Their existing passwords are unchanged. They can swap with each other or the new semester-7 CS students. See [SWAP_TEST_DATA.md](SWAP_TEST_DATA.md).

## Course coverage

- **CS, semester 1** — 40 students; tutorials 41, 42, 51, 52; all available published subjects: AS 102, CHEMp 102, CHEMt 102, CSEN 102, DE 101, EDPT 201, MATH 103, PHYS 101, SM 101.
- **DMET, semester 1** — 40 students; tutorials 61, 62, 71, 72; all available published subjects: AS 102, CHEMp 102, CHEMt 102, CSEN 102, DE 101, EDPT 201, MATH 103, SM 101.
- **CS, semester 3** — 40 students; tutorials 41, 42, 51, 52; all available published subjects: CSEN 301, DE 303, ELCT 301, MATH 301, PHYSp 301, PHYSt 301.
- **DMET, semester 3** — 40 students; tutorials 61, 62, 71, 72; all available published subjects: CSEN 301, DE 303, ELCT 301, MATH 301, PHYSp 301, PHYSt 301.
- **CS, semester 5** — 40 students; tutorials 41, 42, 51, 52; all available published subjects: CSEN 502, CSEN 503, CSEN 605, DMET 501, DMET 502, MATH 501.
- **DMET, semester 5** — 40 students; tutorials 61, 62, 71, 72; all available published subjects: CSEN 503, CSEN 605, DMET 501, DMET 502, MATH 501.
- **CS, semester 7** — 40 students; tutorials 41, 42, 51, 52; all available published subjects: CSEN 701, CSEN 702, CSEN 703, CSEN 704.
- **DMET, semester 7** — 40 students; tutorials 61, 62, 71, 72; all available published subjects: CSEN 704, DMET 702, DMET 703, DMET 704, DMET 706.
- **CS, semester 9** — 40 students; tutorials 41, 42, 51, 52; all available published subjects: CSEN 901, CSEN 903, CSEN 907, CSEN 909, CSEN 911, DMET 901, DMET 905, DMET 907.
- **DMET, semester 9** — 40 students; tutorials 61, 62, 71, 72; all available published subjects: CSEN 907, CSEN 909, CSEN 911, DMET 901, DMET 902, DMET 904, DMET 905, DMET 907.

Only published offerings for the current season and the course's recommended semester are scheduled. Unpublished courses, courses without usable session workloads, and Spring-only courses are not activated. CS semester 4: only non-lecture courses are available this term; DMET semester 4: only non-lecture courses are available this term. No fabricated subjects are added. A subsequent staffing update added **13 teaching assistants**; all **466 sessions** now have instructors, with no clashes in the new assignments. New teaching account credentials: [demo/intake-teaching-staff.md](demo/intake-teaching-staff.md).

## Test schedule swaps (35–39)

Pick two accounts above with the **same major and semester** but different tutorials. As the first, select the second's tutorial and submit a request. As the second, open Available swaps and accept it. Check both full schedules and histories. Submit another request to test withdrawing it. Many students occupy each tutorial, so you can also test competing completions in two browsers. No swap requests are created in advance.

## Rerun

From server, preview using `npm.cmd run seed:normal-intake`. Insert missing records using `npm.cmd run seed:normal-intake -- --apply`. Reruns preserve existing accounts and swap progress. Local rollback metadata is stored in the ignored demo/backups folder.
