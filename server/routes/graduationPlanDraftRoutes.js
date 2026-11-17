const express = require('express');
const { protect } = require('../middleware/authMiddleware');
// Sprint 1's advisor check: role 'ta' AND inAdvisingSystem.
const requireAdvisor = require('../middleware/requireAdvisor');
const {
getPlanningOptions,
createGraduationPlan,
listMyDrafts,
getGraduationPlan,
updateGraduationPlan,
deleteGraduationPlan,
} = require('../controllers/graduationPlanDraftController');

// Reqs 103-106. Mounted on /api/graduation-plans AFTER graduationPlanRoutes,
// so its fixed paths (/submitted, /:planId/submit, ...) are matched first.
const router = express.Router();
const advisorOnly = [protect, requireAdvisor];

router.get('/students/:studentId/planning-options', advisorOnly, getPlanningOptions);
router.get('/drafts', advisorOnly, listMyDrafts); // Req 106
router.post('/', advisorOnly, createGraduationPlan); // Reqs 103, 106
router.get('/:planId', protect, getGraduationPlan); // access checked in the controller
router.put('/:planId', advisorOnly, updateGraduationPlan); // Req 104
router.delete('/:planId', advisorOnly, deleteGraduationPlan); // Req 105

module.exports = router;