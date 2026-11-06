const express = require('express');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');
const {
  searchByStudentId,
  listExtraHoursRequests,
  getAdvisors,
  decideExtraHoursRequest,
} = require('../controllers/extraHoursController');

// Mounted at /api/extra-hours in src/app.js.
const router = express.Router();

// Req 86: coordinator lists and filters extra-hours requests.
router.get('/', protect, authorizeRoles('coordinator'), listExtraHoursRequests);
router.get('/advisors', protect, authorizeRoles('coordinator'), getAdvisors);

// Req 85: coordinator searches extra-hours requests by student ID.
router.get('/search', protect, authorizeRoles('coordinator'), searchByStudentId);

// Req 87: coordinator approves or rejects a request with a response note.
router.patch('/:id/decision', protect, authorizeRoles('coordinator'), decideExtraHoursRequest);

module.exports = router;
