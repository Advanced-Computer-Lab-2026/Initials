const express = require('express');
const { getCareerPaths, getRecommendations } = require('../controllers/careerController');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');

// Mounted at /api. Middleware is attached per route (not with router.use) so that
// other /api requests pass through this router untouched.
const router = express.Router();

// Any signed-in user can see the career paths and their skills.
router.get('/career-paths', protect, getCareerPaths);

// Normal and advising students both have role 'student'.
router.post('/career/recommendations', protect, authorizeRoles('student'), getRecommendations);

module.exports = router;
