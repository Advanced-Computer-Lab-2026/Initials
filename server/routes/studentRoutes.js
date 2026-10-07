const express = require('express');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');
const {
  listStudentWorkflowStatuses,
  searchStudents,
  getStudentDetails,
} = require('../controllers/studentController');

const router = express.Router();

router.use(protect, authorizeRoles('coordinator', 'administrator'));

router.get('/workflow-status', listStudentWorkflowStatuses);
router.get('/search', searchStudents);
// Keep last so it doesn't catch the fixed paths above.
router.get('/:id', getStudentDetails);

module.exports = router;
