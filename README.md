# GUC Advising Project

## Shared names for Req. 50–53

Use these names across feature branches so the student list, search, filters, and details view can integrate cleanly.

### Student data

Use the existing MongoDB/API field names as the canonical student shape:

| Name | Meaning |
| --- | --- |
| `advisingStudent` | One advising student object |
| `advisingStudents` | Array of advising student objects |
| `studentId` | Student ID in `XX-XXXXX` format |
| `fullName` | Student's full name |
| `email` | Student's GUC email |
| `major` | Student's major |
| `assignedAdvisor` | Assigned advisor object, or `null` |
| `assignedAdvisor.fullName` | Assigned advisor's full name |
| `assignedAdvisor.email` | Assigned advisor's GUC email |
| `workflowStatus` | Current advising workflow status |
| `blockingStep` | Step currently blocking progress, or empty string |
| `workflowUpdatedAt` | Time of the last advising workflow update |

Keep `workflowStatus` distinct from `scheduleStatus`; Req. 52 filters on schedule status. Do not rename the existing API/model fields when adding search or details.

### Req. 51–52 search and filters

Use these client state names and filter keys:

| Name | Meaning |
| --- | --- |
| `studentSearchQuery` | Search input for student ID, full name, or GUC email |
| `studentFilters` | Combined filter state |
| `studentFilters.advisor` | Advisor filter; use the current advisor's email for “My assigned students” |
| `studentFilters.major` | Major filter |
| `studentFilters.advisingReason` | Advising reason filter |
| `studentFilters.scheduleStatus` | Schedule status filter |
| `studentFilters.pendingRequestType` | Pending request type filter |

Use the same camelCase keys for API query parameters. An empty search query or filter value means that criterion is not applied.

### Req. 53 student details

Use `selectedAdvisingStudentId` for the selected student's ID and `selectedAdvisingStudent` for the loaded detail object. Open details from a result using the canonical `studentId`; any Advisor may open any advising student.

### General naming and merge conventions

- JavaScript variables and object fields use `camelCase`; React components and Mongoose models use `PascalCase`.
- CSS custom properties use `--kebab-case`. The shared palette tokens are `--palette-deepest`, `--palette-dark`, `--palette-pine`, `--palette-forest`, `--palette-sage`, and `--palette-mint`.
- The list endpoint is `GET /api/advisor/students` and returns `{ students }`.
- Keep feature-specific UI in separate components where practical; avoid duplicating or renaming the shared student fields during merges.
- Server environment variable names are `PORT` and `MONGODB_URI`; keep real values in `.env`, never in committed files.

## Starting the client

From `client/`, run `npm.cmd run dev` and open the local URL printed by Vite. The student list requires the server, MongoDB data, and Advisor authentication to display records.
