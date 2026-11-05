const express = require('express');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');
const {
  listStudentWorkflowStatuses,
  searchStudents,
  getStudentDetails,
  getFilterOptions,
} = require('../controllers/studentController');

const router = express.Router();

router.use(protect, authorizeRoles('coordinator', 'administrator'));

router.get('/workflow-status', listStudentWorkflowStatuses);
router.get('/filter-options', getFilterOptions);
router.get('/search', searchStudents);
// Keep last so it doesn't catch the fixed paths above.
router.get('/:id', getStudentDetails);

module.exports = router;
