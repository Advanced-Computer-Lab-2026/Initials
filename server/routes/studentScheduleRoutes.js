const express = require('express');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');
const { assignStudentToGroup } = require('../controllers/studentScheduleController');
const { getProcessedWeeklySchedule } = require('../controllers/weeklyScheduleController');
const { getRegisteredCourses } = require('../controllers/registeredCoursesController');
const { getRegisteredCourseDetails } = require('../controllers/registeredCourseDetailsController');
const { getSwapEligibleGroups } = require('../controllers/swapEligibleGroupsController');

// Mounted on /api/students ahead of studentRoutes, so protect is applied per route
// and the student list, search and details requests fall through untouched.
const router = express.Router();

// Req 30: Assign or reassign a Normal student to a standard schedule group.
router.post("/:studentId/assign-schedule-group", protect, authorizeRoles('coordinator'), assignStudentToGroup);

// Req 31: View a student's current weekly schedule.
router.get("/:studentId/schedule", protect, getProcessedWeeklySchedule);

// Req 32: View a student's registered courses and credit hours.
router.get("/:studentId/registered-courses", protect, getRegisteredCourses);

// Req 33: View a registered course's assigned lecture/tutorial/lab details.
router.get("/:studentId/registered-courses/:courseOfferingId", protect, getRegisteredCourseDetails);

// Req 34: View eligible destination group numbers and their weekly schedules.
router.get("/:studentId/swap-eligible-groups", protect, getSwapEligibleGroups);

module.exports = router;
