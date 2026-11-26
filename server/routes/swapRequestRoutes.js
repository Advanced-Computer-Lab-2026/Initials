const express = require('express');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');
const {
  getMySwapRequest,
  createSwapRequest,
  listOpenSwapRequests,
  listMySwapRequests,
  withdrawSwapRequest,
  completeSwapRequest,
} = require('../controllers/swapRequestController');

// Whole-schedule swap requests. Students act only on their own account (req.user),
// so no student id appears in these paths.
const router = express.Router();

router.use(protect, authorizeRoles('student'));

// Req 35: the request form's data, then submitting the request.
router.get('/mine', getMySwapRequest);
router.post('/', createSwapRequest);

// Req 36: open requests the student is eligible to complete.
router.get('/open', listOpenSwapRequests);

// Req 38: the student's submitted and completed requests, with statuses.
router.get('/history', listMySwapRequests);

// Req 37: exchange both processed schedules atomically.
router.post('/:id/complete', completeSwapRequest);

// Req 39: withdraw the student's own open request.
router.post('/:id/withdraw', withdrawSwapRequest);

module.exports = router;
