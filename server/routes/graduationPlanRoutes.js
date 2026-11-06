const express = require('express');
const { submitGraduationPlan } = require('../controllers/graduationPlanController');
const { protect } = require('../middleware/authMiddleware');
const requireAdvisor = require('../middleware/requireAdvisor');

const router = express.Router();

// Req 107: Advisor submits finalized plan
router.patch(
  "/:planId/submit", 
  protect, 
  requireAdvisor, 
  submitGraduationPlan
);

module.exports = router;