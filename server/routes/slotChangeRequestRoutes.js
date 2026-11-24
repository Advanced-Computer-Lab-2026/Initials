const express = require('express');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');
const {
  createMySlotChangeRequest,
  getMySlotChangeRequests,
  withdrawMySlotChangeRequest,
} = require('../controllers/slotChangeRequestController');
const {
  getStaffFilterOptions,
  getStaffSlotChangeRequest,
  listStaffSlotChangeRequests,
} = require('../controllers/staffSlotChangeRequestController');
const requireAdvisingStaff = require('../middleware/requireAdvisingStaff');

const router = express.Router();

router.get('/me', protect, authorizeRoles('student'), getMySlotChangeRequests);
router.post('/me', protect, authorizeRoles('student'), createMySlotChangeRequest);
router.post('/:requestId/withdraw', protect, authorizeRoles('student'), withdrawMySlotChangeRequest);
router.get('/staff/options', protect, requireAdvisingStaff, getStaffFilterOptions);
router.get('/staff', protect, requireAdvisingStaff, listStaffSlotChangeRequests);
router.get('/staff/:requestId', protect, requireAdvisingStaff, getStaffSlotChangeRequest);

module.exports = router;
