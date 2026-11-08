const express = require('express');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');
const {
  searchByStudentId,
  listExtraHoursRequests,
  getAdvisors,
  decideExtraHoursRequest,
  listMyExtraHoursRequests,
  getMyExtraHoursRequest,
  getExtraHoursHistory,
} = require('../controllers/extraHoursController');

// Mounted at /api/extra-hours in src/app.js.
const router = express.Router();

// Req 88: an advising student views their own approved requests. Keep these above any
// '/:id' route so Express never reads 'mine' as an id. The advising check is in the service.
router.get('/mine', protect, authorizeRoles('student'), listMyExtraHoursRequests);
router.get('/mine/:id', protect, authorizeRoles('student'), getMyExtraHoursRequest);

// Req 86: coordinator lists and filters extra-hours requests.
router.get('/', protect, authorizeRoles('coordinator'), listExtraHoursRequests);
router.get('/advisors', protect, authorizeRoles('coordinator'), getAdvisors);

// Req 85: coordinator searches extra-hours requests by student ID.
router.get('/search', protect, authorizeRoles('coordinator'), searchByStudentId);

// Req 95: status and decision history. Which requests each role may see is checked in the service.
router.get(
  '/:id/history',
  protect,
  authorizeRoles('student', 'advisor', 'coordinator'),
  getExtraHoursHistory
);

// Req 87: coordinator approves or rejects a request with a response note.
router.patch('/:id/decision', protect, authorizeRoles('coordinator'), decideExtraHoursRequest);

module.exports = router;
