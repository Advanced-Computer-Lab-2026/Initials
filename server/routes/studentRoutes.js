const express = require('express');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');
const {
  listStudentWorkflowStatuses,
  getPendingWork,
  searchStudents,
  getStudentDetails,
  getFilterOptions,
} = require('../controllers/studentController');

const router = express.Router();

router.use(protect, authorizeRoles('coordinator', 'administrator'));

router.get('/workflow-status', listStudentWorkflowStatuses);
// Coordinator only (req 122); the router above also admits administrators.
router.get('/pending-work', authorizeRoles('coordinator'), getPendingWork);
router.get('/filter-options', getFilterOptions);
router.get('/search', searchStudents);
// Keep last so it doesn't catch the fixed paths above.
router.get('/:id', getStudentDetails);

module.exports = router;
