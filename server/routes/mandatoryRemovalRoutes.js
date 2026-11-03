const express = require('express');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');
const {
createRemovalRequest,
listRemovalRequests,
} = require('../controllers/mandatoryRemovalController');

const router = express.Router();

router.post('/', protect, authorizeRoles('advisor'), createRemovalRequest);
router.get('/', protect, authorizeRoles('coordinator'), listRemovalRequests);

module.exports = router;