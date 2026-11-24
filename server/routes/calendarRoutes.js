const express = require('express');
const {
  getAuthUrl,
  handleCallback,
  getStatus,
  createTestEvent,
  syncSchedule,
  disconnect,
} = require('../controllers/calendarController');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');

const router = express.Router();

// Public on purpose: Google redirects the browser here without a token.
// The signed `state` query value identifies the user instead.
router.get('/callback', handleCallback);

// Req. 116 is for students only (Normal and Advising).
router.use(protect, authorizeRoles('student'));

router.get('/auth-url', getAuthUrl);
router.get('/status', getStatus);
router.post('/test-event', createTestEvent);
router.post('/sync', syncSchedule);
router.delete('/', disconnect);

module.exports = router;