const express = require('express');
const requireRole = require('../middleware/requireRole');
const {
  listStudentWorkflowStatuses,
  searchStudents,
  getStudentDetails,
} = require('../controllers/studentController');

const router = express.Router();

router.get('/workflow-status', requireRole('coordinator', 'admin'), listStudentWorkflowStatuses);
router.get('/search', requireRole('coordinator', 'admin'), searchStudents);
// Keep last so it doesn't catch the fixed paths above.
router.get('/:id', requireRole('coordinator', 'admin'), getStudentDetails);

module.exports = router;
