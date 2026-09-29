const express = require("express");

const {
  createScheduleTemplate,
  updateScheduleTemplate,
  getScheduleTemplate,
} = require("../controllers/scheduleTemplateController");

const router = express.Router();

router.post("/", createScheduleTemplate);
router.put("/:id", updateScheduleTemplate);
router.get("/:id", getScheduleTemplate);

module.exports = router;