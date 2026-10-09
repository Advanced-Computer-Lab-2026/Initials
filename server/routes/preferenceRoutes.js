const express = require("express");
const {
  getMyPreferences,
  saveMyPreferences,
  getStudentPreferences,
} = require("../controllers/preferenceController");

const { protect, authorizeRoles } = require('../middleware/authMiddleware');

const router = express.Router();

router.get("/me", protect, authorizeRoles('student'), getMyPreferences);
router.put("/me", protect, authorizeRoles('student'), saveMyPreferences);

// Must stay AFTER GET /me. Express checks routes top to bottom and uses the
// first match. "/:studentId" matches any single word, so if it came first,
// a request to "/me" would be treated as a student id called "me".
router.get("/:studentId", protect, authorizeRoles('advisor', 'coordinator'), getStudentPreferences);

module.exports = router;
