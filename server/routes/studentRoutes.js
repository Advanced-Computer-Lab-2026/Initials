const express = require('express');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');
const {
  listStudentWorkflowStatuses,
  getPendingWork,
  searchStudents,
  getStudentDetails,
  getFilterOptions,
} = require('../controllers/studentController');
const { listHistory, exportHistory } = require('../controllers/scheduleHistoryController');

const router = express.Router();

router.use(protect, authorizeRoles('coordinator', 'administrator'));

router.get('/workflow-status', listStudentWorkflowStatuses);
// Coordinator only (req 122); the router above also admits administrators.
router.get('/pending-work', authorizeRoles('coordinator'), getPendingWork);
// Read-only for coordinators and administrators, which the router already enforces (req 123).
router.get('/schedule-history', listHistory);
// The same entries as a CSV file, all pages, read-only (req 126).
router.get('/schedule-history/export', exportHistory);
router.get('/filter-options', getFilterOptions);
router.get('/search', searchStudents);
// Keep last so it doesn't catch the fixed paths above.
router.get('/:id', getStudentDetails);

module.exports = router;
