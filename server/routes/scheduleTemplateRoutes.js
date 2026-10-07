import express from "express";
import {
  listScheduleTemplates,
  createScheduleTemplate,
  updateScheduleTemplate,
  deleteScheduleTemplate,
  getScheduleTemplate,
  publishScheduleTemplate,
  unpublishScheduleTemplate,
} from "../controllers/scheduleTemplateController.js";

const router = express.Router();

router.get("/", listScheduleTemplates);
router.post("/", createScheduleTemplate);
router.put("/:id", updateScheduleTemplate);
router.delete("/:id", deleteScheduleTemplate);
router.patch("/:id/publish", publishScheduleTemplate);
router.patch("/:id/unpublish", unpublishScheduleTemplate);
router.get("/:id", getScheduleTemplate);

export default router;
