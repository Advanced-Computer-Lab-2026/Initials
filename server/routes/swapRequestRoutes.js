const express = require('express');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');
const {
  getMySwapRequest,
  createSwapRequest,
  listOpenSwapRequests,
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

module.exports = router;
