import express from "express";
import {
  createScheduleTemplate,
  updateScheduleTemplate,
  getScheduleTemplate,
  publishScheduleTemplate,
  unpublishScheduleTemplate,
} from "../controllers/scheduleTemplateController.js";

const router = express.Router();

router.post("/", createScheduleTemplate);
router.put("/:id", updateScheduleTemplate);
router.patch("/:id/publish", publishScheduleTemplate);
router.patch("/:id/unpublish", unpublishScheduleTemplate);
router.get("/:id", getScheduleTemplate);

export default router;