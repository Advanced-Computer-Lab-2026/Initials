const express = require("express");

const {
createScheduleTemplate,
getScheduleTemplate,
} = require("../controllers/scheduleTemplateController");

const router = express.Router();

router.post("/", createScheduleTemplate);
router.get("/:id", getScheduleTemplate);

module.exports = router;