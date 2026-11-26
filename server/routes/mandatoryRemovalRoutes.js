const express = require('express');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');
// Sprint 1's advisor check: role 'ta' AND inAdvisingSystem (see utils/roles.js).
const requireAdvisor = require('../middleware/requireAdvisor');
const {
createRemovalRequest,
getRemovalEligibility,
listRemovalRequests,
getRemovalRequest,
decideRemovalRequest,
} = require('../controllers/mandatoryRemovalController');

const router = express.Router();
const coordinatorOnly = [protect, authorizeRoles('coordinator')];

// Req 64: advisors.
router.post('/', protect, requireAdvisor, createRemovalRequest);
router.get('/eligibility/:studentId', protect, requireAdvisor, getRemovalEligibility);

// Reqs 65-67: coordinators list, search and filter.
router.get('/', coordinatorOnly, listRemovalRequests);

// Req 68: coordinators open one request.
router.get('/:id', coordinatorOnly, getRemovalRequest);

// Req 69: coordinators approve or reject.
router.patch('/:id/decision', coordinatorOnly, decideRemovalRequest);

module.exports = router;
