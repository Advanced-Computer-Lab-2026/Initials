const express = require('express');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');
const { listLectureGroups, getLectureGroup, createLectureGroup, updateLectureGroup, deleteLectureGroup } = require('../controllers/lectureGroupController');

const router = express.Router();

// Reqs 28 and 29: only a coordinator manages standard schedule groups.
router.use(protect, authorizeRoles('coordinator'));

router.get("/", listLectureGroups);
router.post("/", createLectureGroup);
router.get("/:id", getLectureGroup);
router.put("/:id", updateLectureGroup);
router.delete("/:id", deleteLectureGroup);

module.exports = router;
