const express = require('express');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');
const { listScheduleTemplates, createScheduleTemplate, updateScheduleTemplate, deleteScheduleTemplate, getScheduleTemplate, publishScheduleTemplate, unpublishScheduleTemplate } = require('../controllers/scheduleTemplateController');

const router = express.Router();

// Reqs 28 and 29: only a coordinator manages standard schedule templates.
router.use(protect, authorizeRoles('coordinator'));

router.get("/", listScheduleTemplates);
router.post("/", createScheduleTemplate);
router.put("/:id", updateScheduleTemplate);
router.delete("/:id", deleteScheduleTemplate);
router.patch("/:id/publish", publishScheduleTemplate);
router.patch("/:id/unpublish", unpublishScheduleTemplate);
router.get("/:id", getScheduleTemplate);

module.exports = router;
