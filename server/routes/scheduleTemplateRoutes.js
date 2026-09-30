import express from "express";

import {
createScheduleTemplate,
getScheduleTemplate,
} from "../controllers/scheduleTemplateController.js";

const router = express.Router();

router.post("/", createScheduleTemplate);
router.get("/:id", getScheduleTemplate);

export default router;