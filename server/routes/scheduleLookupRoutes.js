const express = require('express');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');
const { listTerms, listStudents, listSchedulableOfferings } = require('../controllers/scheduleLookupController');

// Read-only lookups for the schedule screens' dropdowns.
const router = express.Router();

router.use(protect);

// Every signed-in user picks a term; the term management routes are administrator-only.
router.get("/terms", listTerms);
router.get("/students", authorizeRoles('coordinator'), listStudents);
router.get("/offerings", authorizeRoles('coordinator'), listSchedulableOfferings);

module.exports = router;
