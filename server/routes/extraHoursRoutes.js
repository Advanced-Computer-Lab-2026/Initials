const express = require('express');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');
const { searchByStudentId } = require('../controllers/extraHoursController');

// Mounted at /api/extra-hours in src/app.js.
const router = express.Router();

// Req 85: coordinator searches extra-hours requests by student ID.
router.get('/search', protect, authorizeRoles('coordinator'), searchByStudentId);

module.exports = router;
