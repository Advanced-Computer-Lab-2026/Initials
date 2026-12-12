const express = require('express');
const {
  getCareerPaths, getCareerExplorer, getRecommendations, getPreference, savePreference, getElectiveMapping, saveElectiveMapping,
  saveElectiveSkills, saveCareerElectives, updatePathMapping, getManagementCatalogue, updateCareerPath, saveSkill, deactivateSkill,
  createCareerPath, addCareerPathSkill, removeCareerPath, removeCareerPathSkill, listElectiveCourses,
} = require('../controllers/careerController');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');

// Mounted at /api. Middleware is attached per route (not with router.use) so that
// other /api requests pass through this router untouched.
const router = express.Router();

// Any signed-in user can see the career paths and their skills.
router.get('/career-paths', protect, getCareerPaths);

const adminOnly = [protect, authorizeRoles('administrator')];
router.get('/career/management', adminOnly, getManagementCatalogue);
router.patch('/career-paths/:pathId', adminOnly, updateCareerPath);
router.post('/career/skills', adminOnly, saveSkill);
router.patch('/career/skills/:skillId', adminOnly, saveSkill);
router.delete('/career/skills/:skillId', adminOnly, deactivateSkill);
router.post('/career-paths', adminOnly, createCareerPath);
router.post('/career-paths/:pathId/skills', adminOnly, addCareerPathSkill);
router.delete('/career-paths/:pathId', adminOnly, removeCareerPath);
router.delete('/career-paths/:pathId/skills/:skillId', adminOnly, removeCareerPathSkill);
router.put('/career-paths/:pathId/electives', adminOnly, saveCareerElectives);
router.put('/career/mappings/:courseId/skills', adminOnly, saveElectiveSkills);
router.get('/career/mappings', adminOnly, listElectiveCourses);
router.get('/career/mappings/:courseId', adminOnly, getElectiveMapping);
router.put('/career/mappings/:courseId', adminOnly, saveElectiveMapping);
router.patch('/career/mappings/:courseId/paths/:pathId', adminOnly, updatePathMapping);

// Normal and advising students both have role 'student'.
router.get('/career/explorer', protect, authorizeRoles('student'), getCareerExplorer);
router.post('/career/recommendations', protect, authorizeRoles('student'), getRecommendations);

// The student's own saved choice. The student id always comes from the token.
router.get('/career/preference', protect, authorizeRoles('student'), getPreference);
router.put('/career/preference', protect, authorizeRoles('student'), savePreference);

module.exports = router;
