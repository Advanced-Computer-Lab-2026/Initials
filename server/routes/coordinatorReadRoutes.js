import express from "express";
import {
  listTerms,
  listScheduleTemplates,
  listCourseOfferings,
  listStudents,
} from "../controllers/coordinatorReadController.js";

const router = express.Router();

router.get("/terms", listTerms);
router.get("/schedule-templates", listScheduleTemplates);
router.get("/course-offerings", listCourseOfferings);
router.get("/students", listStudents);

export default router;