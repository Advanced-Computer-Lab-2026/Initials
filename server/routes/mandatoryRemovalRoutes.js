const express = require('express');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');
const requireAdvisor = require('../middleware/requireAdvisor');
const {
createRemovalRequest,
listRemovalRequests,
} = require('../controllers/mandatoryRemovalController');

const router = express.Router();

// Req 64: advisors (TAs in the advising system), using Sprint 1's check.
router.post('/', protect, requireAdvisor, createRemovalRequest);

// Reqs 65-67: coordinators.
router.get('/', protect, authorizeRoles('coordinator'), listRemovalRequests);

module.exports = router;