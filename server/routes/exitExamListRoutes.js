const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { listExitExamRequests } = require('../controllers/exitExamListController');

const router = express.Router();

// GET /api/exit-exam-requests  (coordinator: all, advisor: their own)
router.get('/', protect, listExitExamRequests);

module.exports = router;
