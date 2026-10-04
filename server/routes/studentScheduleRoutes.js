import express from "express";
import { assignStudentToGroup } from "../controllers/studentScheduleController.js";
import { getProcessedWeeklySchedule } from "../controllers/weeklyScheduleController.js";
import { getRegisteredCourses } from "../controllers/registeredCoursesController.js";
import { getRegisteredCourseDetails } from "../controllers/registeredCourseDetailsController.js";
import { getSwapEligibleGroups } from "../controllers/swapEligibleGroupsController.js";

const router = express.Router();

// Req 30: Assign or reassign a Normal student to a standard schedule group.
router.post("/:studentId/assign-schedule-group", assignStudentToGroup);

// Req 31: View a student's current weekly schedule.
router.get("/:studentId/schedule", getProcessedWeeklySchedule);

// Req 32: View a student's registered courses and credit hours.
router.get("/:studentId/registered-courses", getRegisteredCourses);

// Req 33: View a registered course's assigned lecture/tutorial/lab details.
router.get(
  "/:studentId/registered-courses/:courseOfferingId",
  getRegisteredCourseDetails
);

// Req 34: View eligible destination group numbers and their weekly schedules.
router.get("/:studentId/swap-eligible-groups", getSwapEligibleGroups);

export default router;