import express from "express";
import { assignStudentToGroup } from "../controllers/studentScheduleController.js";

const router = express.Router();

// Req 30: Assign or reassign a Normal student to a standard schedule group.
router.post("/:studentId/assign-schedule-group", assignStudentToGroup);

export default router;