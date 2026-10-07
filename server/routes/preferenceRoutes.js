const express = require("express");
const {
  getMyPreferences,
  saveMyPreferences,
  getStudentPreferences,
} = require("../controllers/preferenceController");

// TEMPORARY: the real auth middleware will replace this one line.
const auth = require("../middleware/fakeAuth");

const router = express.Router();

router.get("/me", auth, getMyPreferences);
router.put("/me", auth, saveMyPreferences);

// Must stay AFTER GET /me. Express checks routes top to bottom and uses the
// first match. "/:studentId" matches any single word, so if it came first,
// a request to "/me" would be treated as a student id called "me".
router.get("/:studentId", auth, getStudentPreferences);

module.exports = router;
