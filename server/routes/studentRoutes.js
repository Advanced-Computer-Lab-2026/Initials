const express = require('express');
const requireRole = require('../middleware/requireRole');
const { listStudentWorkflowStatuses } = require('../controllers/studentController');

const router = express.Router();

router.get('/workflow-status', requireRole('coordinator', 'admin'), listStudentWorkflowStatuses);

module.exports = router;
