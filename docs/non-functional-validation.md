# UI and UX validation

This checklist maps the university's Sprint 2 non-functional rubric to the portal. Visual quality and satisfaction still require human review; automated checks do not guarantee a grade.

## Rubric coverage

| Criterion | Implementation and evaluation check |
| --- | --- |
| Information architecture | Existing role-based navigation, student sections, related tabs, filter drawers and pagination are retained. Academic-term filters wrap on smaller screens; timeline labels stay inside the page. Failed loads are distinguished from genuinely empty lists. |
| Feedback and responsiveness | Shared centered loading indicators, readable service/network/timeout messages, field validation and retry actions. Pending requests retain their existing disabled controls and progress labels. |
| Reversible navigation | Linked breadcrumbs and explicit Back/Cancel/Home controls. Unknown addresses show a named recovery page. Rendering errors retain the portal navigation and offer Reload/Home rather than a blank screen. |
| Learnability | Consistent action names and page titles. Empty filtered term lists offer “Show all terms”; they do not incorrectly ask users to create their first term. |
| Visibility | Visible keyboard focus, named pagination controls, associated field errors, and focus on the first invalid term field. Mobile navigation supports Escape and returns focus to its trigger. |
| Efficiency | Existing list search, filters, pagination and lazy-loaded pages remain available. Pagination constructs only its visible page buttons instead of allocating an array for every possible page. |
| Design for errors | Retry for failed loads, clear missing-response messages, and a page error boundary. Timeout messages tell users to check the action's status before retrying; a delayed response is not treated as proof that a payment failed. |
| Satisfaction | Existing Poppins typography, forest-green palette, rounded controls and light/dark theme variables are preserved. Recovery screens use compact content rather than stretching empty panels. |
| Consistent UI elements | Common PageHeader, Loading, ErrorNotice, pagination, focus styles and recovery actions apply across roles. Scheduling pages reuse the shared loading component. |
| Professional appearance | Consistent alignment, spacing, typography and responsive controls. No new decorative dashboard totals or unrelated content were introduced to fill empty space. |
| Smooth application flow | Server regression suite: 472 passed, 2 skipped. These automated checks complement manual end-to-end evaluation; skipped tests are not counted as verified behavior. |

## Checks performed

- Frontend automated tests: 47 passed, including breadcrumb coverage across roles and safe error/recovery messages.
- Production frontend build passed.
- Read-only browser audit of portal navigation pages for Administrator, Coordinator, Advisor, Normal Student and Advising Student at desktop width.
- Representative mobile pages at 390px: terms, catalog, offerings, students, groups, advisor requests/plans, registered courses, swaps, payments and wallet. Checked page overflow and JavaScript rendering errors.
- Mobile navigation: keyboard focus remains in the open navigation; Escape closes it and restores trigger focus.
- Academic terms: checked small-screen overflow, focus on the first invalid field, and Cancel without saving.
- Simulated wallet service failure: readable message, retry, then successful recovery. No real wallet transaction was performed.
- Simulated rendering failure: recovery controls remain visible and the Home link returns to a working page.

## Final demonstration checklist

1. Sign in under each evaluated role. Use the in-app menus and breadcrumbs to open a page and return without the browser Back button.
2. Search/filter a list, clear its filters and change pages. Verify empty results are clearly distinct from loading or a server error.
3. Submit an incomplete form. Verify its error is visible and the affected field is identified; correct it and cancel without saving if this is only a demonstration.
4. Build and save a partial advising draft, assign course times, review validation, and share only when valid. Check the student's own read-only view.
5. Check the existing approval, payment, graduation-plan and swap workflows with their intended test accounts. Use sandbox payments only.
6. Check narrow and desktop widths, keyboard navigation, and both color themes. A wide timetable/table may scroll within its own container; the whole page should not require horizontal scrolling.

The browser audit did not submit schedules, alter academic terms, make payments, reverse charges or send financial requests. Transactional workflows are covered by the regression suite and still need the team's final demonstration with the selected test data.
