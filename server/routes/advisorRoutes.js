const router = require('express').Router();
const { protect, authorizeRoles } = require('../middleware/authMiddleware');
const { findAdvisorByEmail, assignAdvisor, getAssignedAdvisor } = require('../controllers/advisorController');
router.use(protect);
router.get('/me', authorizeRoles('student'), getAssignedAdvisor);
router.use(authorizeRoles('coordinator'));
router.get('/search', findAdvisorByEmail);
router.post('/assign', assignAdvisor);
module.exports = router;
