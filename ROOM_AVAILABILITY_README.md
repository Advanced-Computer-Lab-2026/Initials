# Room Availability (Feature 02) — Attributes & Variables

Reference for everything added on the `feature/room-availability` branch (started from `Financial-records-dashboard`).

**Feature:** select a day and slot, and find rooms with no assigned academic slot. No reservation workflow.

**Actors:** students and every other signed-in portal user.

No new environment variables are needed.

---

## 1. What this branch covers

| Workflow step | Status |
|---|---|
| 01 Open room availability | ✅ Done: the Room availability page, using the room inventory and the term's published slots |
| 02 Choose a day and slot | ✅ Weekday or date; consecutive slots or a custom time interval |
| 03 Filter occupied rooms | ✅ Done |
| 04 View available rooms | ✅ Done: room codes and location details, the selected day and slot, the number of results, and an empty state. Changing the selection refreshes the list |
| 05 Check after teaching hours | ✅ A custom interval is compared with actual assigned slot times |
| Building filter | ✅ Filter the available room list by inventory building |

Date selections are mapped to their weekday and must fall on a configured study day. Custom intervals are checked against published teaching times; the result does not establish room access or authorization.

---

## 2. Data sources

| Data | Where it comes from |
|---|---|
| Room inventory | The new `rooms` collection (`Room` model). Every room, including rooms with no teaching slot |
| Teaching slots | `Slot` documents listed in the `slots` of the term's **published** `CourseOffering`s. Uses `day`, `startTime`, `endTime` and `room` |
| Terms | The existing `GET /api/schedule-lookups/terms` |
| Slot definitions | **There are none in the system**: each offering's slots carry their own times. A term's slots are the distinct start/end times in its published timetable, numbered in time order |

`Slot.room` is text. A slot's room matches an inventory room by `code`, ignoring case and surrounding spaces. Slot rooms that aren't in the inventory (for example the placeholders like `CSEN1001-1-lecture`) are not rooms and are ignored.

---

## 3. Database model

### `Room` (`server/models/Room.js`)

Saved in the `rooms` collection.

**Constant**

| Name | Value |
|---|---|
| `ROOM_TYPES` | `['Lecture hall', 'Classroom', 'Lab']` (also exported as `Room.ROOM_TYPES`) |

**Attributes**

| Attribute | Type | Rules / meaning |
|---|---|---|
| `code` | String | required, unique, trimmed. The room code, as written in `Slot.room` (e.g. `C7-204`) |
| `building` | String | required, trimmed. e.g. `C7`, `D4`, `Lecture halls` |
| `roomType` | String | required, one of `ROOM_TYPES` |
| `capacity` | Number | optional, min `1` |
| `createdAt` / `updatedAt` | Date | automatic (`timestamps: true`) |

---

## 4. Rules (`server/utils/roomAvailability.js`)

Pure functions, so they are tested without a database.

| Name | Parameters | Returns / meaning |
|---|---|---|
| `STUDY_DAYS` | | `['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday']`, from `utils/groupRules.js` |
| `normalizeRoomCode(code)` | a room code | The code trimmed and upper-cased (`" c7-204 "` → `"C7-204"`) |
| `buildSlotOptions(slots)` | slots with `startTime`, `endTime` | `[{ number, label, startTime, endTime }]`, one per distinct time pair, sorted by time, labelled `Slot 1`, `Slot 2`… |
| `intervalsOverlap(first, second)` | two `{ startTime, endTime }` | `true` when `startA < endB` and `startB < endA`. Back-to-back slots don't overlap |
| `occupiedRoomCodes(slots, { day, startTime, endTime })` | the term's slots and the chosen period | `Set` of normalised room codes with a slot on that day overlapping the period |
| `availableRooms(rooms, occupied)` | inventory rooms and the occupied set | Every room whose code isn't occupied. A room with no slot at all is included |
| `isStudyDay(day)` | a day | `true` if it is one of `STUDY_DAYS` |

Uses `toMinutes` from `utils/groupRules.js` to compare `"HH:MM"` times.

---

## 5. API

Routes in `server/routes/roomRoutes.js`, mounted at **`/api/rooms`** in `server/src/app.js`, with handlers in `server/controllers/roomAvailabilityController.js`.

Every route uses `protect` only, so **every signed-in user** can use them. They only read data: there is no booking, approval or cancellation.

| Method & path | Controller | Purpose |
|---|---|---|
| `GET /api/rooms/slot-options?term=` | `getSlotOptions` | The days and teaching slots to choose from in the term |
| `GET /api/rooms/availability` | `getRoomAvailability` | Rooms with no assigned slot in the requested interval |

### `GET /api/rooms/slot-options?term=`

| Query parameter | Meaning |
|---|---|
| `term` | The term's id |

| Response field | Meaning |
|---|---|
| `term` | `{ id, name }`, e.g. `"Spring 2025-2026"` |
| `days` | `STUDY_DAYS` |
| `slots` | `buildSlotOptions` of the term's published slots: `[{ number, label, startTime, endTime }]` |

### `GET /api/rooms/availability`

| Query parameter | Meaning |
|---|---|
| `term` | The term's id |
| `day` or `date` | One study weekday, or a valid `YYYY-MM-DD` date on a study day |
| `slot` or `startSlot` | The starting slot `number` from `slot-options` |
| `slotCount` | Number of consecutive back-to-back slots (defaults to `1`) |
| `startTime`, `endTime` | A custom interval instead of teaching slots; end must be later than start |
| `building` | Optional exact building name from the room inventory |

**Algorithm:** 1. resolve the term and weekday (mapping a selected date when supplied); 2. resolve a consecutive slot range or custom interval; 3. take published teaching slots overlapping that interval; 4. collect their rooms into an occupied set; 5. return every inventory room not in that set, optionally scoped to one building.

| Response field | Meaning |
|---|---|
| `term` | `{ id, name }` |
| `day` | The chosen day |
| `slot` | The chosen slot for a single-slot query, otherwise `null` |
| `slots` | Selected consecutive teaching slots; empty for a custom interval |
| `period` | The checked interval: `{ label, startTime, endTime }` |
| `date` | The requested date, or `null` for weekday-only queries |
| `building` | The selected building, or `null` |
| `buildings` | All building names in the inventory |
| `totalRooms` | Rooms in the inventory |
| `occupiedCount` | Inventory rooms with a class then |
| `rooms` | Free rooms, sorted by code: `[{ id, code, building, roomType, capacity }]` (`capacity` is `null` if not recorded) |

### Errors

| Status | When |
|---|---|
| `400` | Invalid `term`; `day` not a study day; `slot` not a slot of the term (the message gives the range, or says the term has no published timetable) |
| `401` | Not signed in |
| `404` | Term not found |
| `500` | Unexpected error |

### Controller names

| Name | Meaning |
|---|---|
| `RequestError` | Error with an HTTP `status`, turned into a response by `sendError` |
| `sendError(res, error, fallback)` | Sends a `RequestError`'s status and message, or logs and sends `500` |
| `loadTerm(termId)` | Checks the id and loads the term (`season`, `academicYear`) |
| `loadPublishedSlots(termId)` | The slots of the term's published course offerings (`day`, `startTime`, `endTime`, `room`) |
| `termSummary(term)` | `{ id, name }` |
| `day` | The chosen day |
| `slots` | The term's published slots |
| `options` | `buildSlotOptions(slots)` |
| `slotNumber` / `selected` | The requested slot number, and the matching option |
| `rooms` | The whole room inventory |
| `occupied` | `occupiedRoomCodes` for the chosen day and slot |
| `available` | `availableRooms(rooms, occupied)` |

---

## 6. Client

### Page

| | |
|---|---|
| File | `client/src/pages/RoomAvailability.jsx` |
| Address | `/rooms` for everyone except administrators, who use `/admin/rooms` (`/rooms` sends them there) |
| Sidebar | **Room availability**, in a **Campus** group, for every role (`client/src/navigation.js`, `search` icon) |
| Routes | `client/src/App.jsx`: lazy `RoomAvailability`; `/rooms` through `AccountPage page="rooms"`; `rooms` under `/admin` |

### `RoomAvailability.jsx`

**State**

| State | Initial | Meaning |
|---|---|---|
| `terms` | `null` | Terms from `/schedule-lookups/terms` |
| `termId` | `''` | Chosen term. Starts on the current term |
| `day` | `'Sunday'` | Chosen weekday |
| `slot` | `'1'` | Starting slot number. Reset to the first slot if the term does not have it |
| `slotCount` | `'1'` | Number of consecutive back-to-back timetable slots |
| `dateMode`, `date` | weekday mode, empty | Choose a weekday or a calendar date mapped to its weekday |
| `searchMode` | `'slots'` | Choose teaching slots or a custom interval, including after-hours |
| `startTime`, `endTime` | empty | Custom interval boundaries |
| `building` | `''` | Optional filter over returned rooms |
| `reload` | `0` | Increased by **Try again** to load everything again |
| `loadedOptions` | `{ key: '', data: null }` | Slot options, with the selection they belong to |
| `loadedResult` | `{ key: '', data: null }` | Availability result, with the selection it belongs to |
| `failure` | `{ key: '', message: '' }` | The last error, with the request it belongs to |

**Other names**

| Name | Meaning |
|---|---|
| `quiet` | `{ feedback: false }`, so loading doesn't show success or error toasts |
| `messageOf(error)` | The server's `message`, or the error's own message |
| `optionsKey` / `resultKey` | The current selection as text. An answer is only shown if its key matches, so a stale answer never appears |
| `options` / `result` / `error` | The loaded options, result and error for the current selection |
| `ready` | `true` once the options are loaded and contain the chosen slot |
| `noTimetable` | `true` when the term has no published slots |
| `when` | e.g. `"Sunday, Slot 2 (10:00–12:00)"`, used in the count and empty state |

**What it shows**

- Term and weekday/date controls. Users can search consecutive teaching slots or enter a custom time interval.
- A building filter for available rooms.
- The count: "N rooms have no class on Sunday, Slot 2 (10:00–12:00) · X of Y rooms are in use".
- One card per free room: the code, the building, the room type and the capacity.
- **Empty states:** "No free rooms at this time" when every room is in use, and "No timetable for this term" when the term has no published offerings.
- A loading message while checking, and an error with **Try again**.

**Styling:** the same building blocks as the rest of the app (`page`, `PageHeader`, `form-grid`, `field`, `staff-count`, `EmptyState`), and the same `student-record` cards as the Financial records page (`StudentCards.css`). No new CSS.

---

## 7. Room inventory (`server/seed/seedRooms.js`)

Run with `node seed/seedRooms.js` in `server/`. It only **adds** rooms: a room whose code already exists is skipped and left unchanged (`$setOnInsert`), and no other collection is touched.

| Name | Meaning |
|---|---|
| `ROOMS` | The 22 rooms below |
| `added` | How many rooms were new |

| Code | Building | Type | Capacity | Teaching slots |
|---|---|---|---|---|
| `C7-204` | C7 | Classroom | 40 | Yes (already in `Slot.room`) |
| `C7-205` | C7 | Classroom | 40 | Yes |
| `D4.101` | D4 | Lab | 30 | Yes |
| `D4.103` | D4 | Lab | 30 | Yes |
| `H19` | Lecture halls | Lecture hall | 250 | Yes |
| `H1`, `H2` | Lecture halls | Lecture hall | 300 | None |
| `H12`, `H13` | Lecture halls | Lecture hall | 250 | None |
| `C7-201`, `C7-202`, `C7-203`, `C7-206` | C7 | Classroom | 40 | None |
| `C5-101`, `C5-102`, `C5-103` | C5 | Classroom | 35 | None |
| `C3-201`, `C3-202` | C3 | Classroom | 45 | None |
| `D4.102`, `D4.104` | D4 | Lab | 30 | None |
| `D3.201`, `D3.202` | D3 | Lab | 25 | None |

These 22 rooms are already in the team database (added on this branch).

---

## 8. Real data for the demo

The current term is **Spring 2025-2026**. Its timetable has six slots: Slot 1 08:00–10:00, Slot 2 10:00–12:00, Slot 3 12:00–14:00, Slot 4 14:00–16:00, Slot 5 16:00–18:00, Slot 6 18:00–20:00.

| Selection | Result |
|---|---|
| Sunday, Slot 1 | 21 of 22 rooms free. `C7-205` is in use (CSEN 602 lecture) |
| Sunday, Slot 2 | 22 of 22 free: `C7-205` becomes available |
| Thursday, Slot 6 | 21 of 22 free. `C7-204` is in use (CSEN 602 lecture) |
| Any | `H1` and the other new rooms have no slot anywhere in the timetable |

**Students whose schedules use inventory rooms** (Spring 2025-2026; no schedule was changed):

| Student | ID | Rooms |
|---|---|---|
| Mazen Anwar (Advising) | 66-2021 | `C7-204` |
| Youssef Adel, Salma Nabil, Omar Khaled, Mariam Tarek, Nour Hany | 99-1001 to 99-1004, 99-1006 | `H19`, `D4.103` |
| Karim Fathy, Hassan Ali, Farah Mostafa, Ziad Samir | 99-1005, 99-1007 to 99-1009 | `H19` |
| Laila Sami | 99-1010 | `H19`, `D4.101` |

The `H19` and `D4` slots belong to CSEN 790 and CSEN 791, which are **not published**. Only published offerings count, so those rooms show as free.

---

## 9. Tests (`server/tests/roomAvailability.test.js`)

Run with `npm test` in `server/`. They use mocked database calls and don't change MongoDB.

| Test | Checks |
|---|---|
| Slot options | Distinct timetable times, numbered in time order |
| Overlap | `startA < endB` and `startB < endA`; back-to-back slots don't overlap |
| Occupied and unassigned | An occupied room is excluded; a room with no slot anywhere is included |
| Other day / other slot | The same room is free on another day and in another slot of the same day |
| Room codes | Matched ignoring case and spaces |
| No matching rooms | When every room is in use, nothing is returned |
| Access | Needs a signed-in user |
| Sunday Slot 1 | Uses only the term's published offerings; returns the free rooms and counts |
| Slot 1 → Slot 2 | The room that was occupied becomes available |
| Slot options endpoint | Slots come from the term's timetable |
| Bad input | Invalid term, day or slot gives `400` with a clear message |

**Test helpers:** `slot()`, `ROOMS`, `TERM_ID`, `USER_ID`, `chain()`, `startServer()`, `TIMETABLE`.

---

## 10. Files on this branch

| File | Change |
|---|---|
| `server/models/Room.js` | New |
| `server/utils/roomAvailability.js` | New |
| `server/controllers/roomAvailabilityController.js` | New |
| `server/routes/roomRoutes.js` | New |
| `server/seed/seedRooms.js` | New (room inventory) |
| `server/tests/roomAvailability.test.js` | New |
| `client/src/pages/RoomAvailability.jsx` | New |
| `server/src/app.js` | One line: mounts `/api/rooms` |
| `client/src/App.jsx` | The page import and its two routes |
| `client/src/navigation.js` | The Campus group with Room availability |
