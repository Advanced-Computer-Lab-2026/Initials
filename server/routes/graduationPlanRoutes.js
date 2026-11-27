const express = require('express');
const { 
  submitGraduationPlan, 
  getSubmittedPlans, 
  reviewGraduationPlan, 
  getMyAcceptedPlan 
} = require('../controllers/graduationPlanController');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');
const requireAdvisor = require('../middleware/requireAdvisor');
const planHours = require('../controllers/planHoursNotificationController');

const router = express.Router();
router.post('/:planId/notify-extra-hours', protect, requireAdvisor, planHours.notifyCoordinator);

// Req 107: Advisor submits finalized plan
router.patch(
  "/:planId/submit", 
  protect, 
  requireAdvisor, 
  submitGraduationPlan
);

// Reqs 110, 111, 112: View, filter, search plans
// SECURITY FIX: Added authorizeRoles to block students from seeing everyone's plans
router.get(
  "/submitted", 
  protect, 
  authorizeRoles('ta', 'coordinator'), 
  getSubmittedPlans
);

// Req 113: Coordinator reviews plan
router.patch(
  "/:planId/review", 
  protect, 
  authorizeRoles('coordinator'), 
  reviewGraduationPlan
);

// Req 114: Student views their accepted plan
router.get(
  "/students/:studentId/accepted", 
  protect, 
  getMyAcceptedPlan
);

module.exports = router;
