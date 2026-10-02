const express = require('express');
const requireRole = require('../middleware/requireRole');
const { listStudentWorkflowStatuses, searchStudents } = require('../controllers/studentController');

const router = express.Router();

router.get('/workflow-status', requireRole('coordinator', 'admin'), listStudentWorkflowStatuses);
router.get('/search', requireRole('coordinator', 'admin'), searchStudents);

module.exports = router;
