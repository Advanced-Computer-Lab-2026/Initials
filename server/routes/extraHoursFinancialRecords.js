const express = require('express');
const mongoose = require('mongoose');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');
const Student = require('../models/Student');
const payments = require('../services/extraHoursSettlement');

const router = express.Router();

// Requirement 98: staff may review financial records for a selected student.
router.get('/', protect, authorizeRoles('coordinator', 'administrator'), async (req, res) => {
  const filters = Object.fromEntries(['q', 'date', 'option', 'status']
    .map(key => [key, typeof req.query[key] === 'string' ? req.query[key].trim() : ''])
    .filter(([, value]) => value));
  const allowedOptions = new Set(['wallet', 'gateway', 'installment', 'not selected']);
  const allowedStatuses = new Set(['unpaid', 'pending', 'paid', 'deferred', 'failed', 'cancelled', 'refunded']);
  if ((filters.option && !allowedOptions.has(filters.option)) || (filters.status && !allowedStatuses.has(filters.status)) ||
    (filters.date && !/^\d{4}-\d{2}-\d{2}$/.test(filters.date))) {
    return res.status(400).json({ message: 'Use a valid date, settlement option, or status filter.' });
  }
  try {
    const records = await payments.financialRecords(filters);
    res.set('Cache-Control', 'no-store').json(records);
  } catch (error) {
    console.error('Failed to load extra-hours financial records:', error);
    res.status(500).json({ message: 'Extra-hours financial records could not be loaded.' });
  }
});

router.get('/charge/:chargeId', protect, authorizeRoles('coordinator', 'administrator'), async (req, res) => {
  try {
    const record = await payments.financialRecord(req.params.chargeId);
    res.set('Cache-Control', 'no-store').json(record);
  } catch (error) {
    res.status(error.status || 500).json({ message: error.status ? error.message : 'Financial record details could not be loaded.' });
  }
});

router.post('/charge/:chargeId/reverse', protect, authorizeRoles('coordinator', 'administrator'), async (req, res) => {
  try {
    const result = await payments.reverse({ id: req.user._id, role: req.user.role }, req.params.chargeId, req.body?.reason);
    res.set('Cache-Control', 'no-store').json(result);
  } catch (error) {
    res.status(error.status || 500).json({ message: error.status ? error.message : 'The financial record could not be reversed. Please try again.' });
  }
});

router.get('/student/:studentId', protect, authorizeRoles('coordinator', 'administrator'), async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.studentId)) return res.status(404).json({ message: 'Student not found.' });
  try {
    const student = await Student.findById(req.params.studentId).select('_id studentType').lean();
    if (!student) return res.status(404).json({ message: 'Student not found.' });
    const records = await payments.history(student._id);
    res.set('Cache-Control', 'no-store').json(records);
  } catch (error) {
    console.error('Failed to load extra-hours financial records:', error);
    res.status(500).json({ message: 'Extra-hours financial records could not be loaded.' });
  }
});

module.exports = router;
