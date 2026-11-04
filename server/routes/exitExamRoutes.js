const express = require('express');
const { requestExitExam, reviewExitExam, getMyExitExamRequests } = require('../controllers/exitExamController');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');
const requireAdvisor = require('../middleware/requireAdvisor');

const router = express.Router();

// Req 108: Advisor (ta) requests exit exam
router.post(
  "/students/:studentId/exit-exam-requests", 
  protect, 
  requireAdvisor, 
  requestExitExam
);

// Req 109: Coordinator reviews exit exam
router.patch(
  "/exit-exam-requests/:requestId", 
  protect, 
  authorizeRoles('coordinator'), 
  reviewExitExam
);

// Req 115: Student views exit exam requests
router.get(
  "/students/:studentId/exit-exam-requests", 
  protect, 
  getMyExitExamRequests
);

module.exports = router;