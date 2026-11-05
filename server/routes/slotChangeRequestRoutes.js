const express = require('express');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');
const {
  getMySlotChangeRequests,
  withdrawMySlotChangeRequest,
} = require('../controllers/slotChangeRequestController');

const router = express.Router();

router.get('/me', protect, authorizeRoles('student'), getMySlotChangeRequests);
router.post('/:requestId/withdraw', protect, authorizeRoles('student'), withdrawMySlotChangeRequest);

module.exports = router;
