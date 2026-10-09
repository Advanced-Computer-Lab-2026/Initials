const mongoose = require('mongoose');
const Term = require('../models/Term');

// JavaScript can compare Date objects directly. Missing or invalid formats 
// will be caught by Mongoose's built-in schema ValidationErrors later.
const checkDates = (body) => {
  const start = new Date(body.termStart);
  const end = new Date(body.termEnd);
  const teachStart = new Date(body.teachingStart);
  const teachEnd = new Date(body.teachingEnd);
  const advDeadline = new Date(body.advisingDeadline);
  const swapDeadline = new Date(body.scheduleSwapDeadline);

  if (end <= start) return 'Term end must be after term start.';
  if (teachStart < start) return 'Teaching cannot start before the term starts.';
  if (teachEnd <= teachStart) return 'Teaching end must be after teaching start.';
  if (teachEnd > end) return 'Teaching cannot end after the term ends.';
  if (advDeadline < start || advDeadline > end) return 'Advising deadline must fall within the term.';
  if (swapDeadline < start || swapDeadline > end) return 'Schedule swap deadline must fall within the term.';
  
  return null;
};

const sendError = (res, error, action) => {
  if (error.name === 'ValidationError') return res.status(400).json({ message: error.message });
  if (error.code === 11000) return res.status(400).json({ message: 'A term for this academic year and season already exists.' });
  return res.status(500).json({ message: `Server error ${action} term.`, error: error.message });
};

const createTerm = async (req, res) => {
  try {
    if (!req.body.academicYear || !req.body.season) {
      return res.status(400).json({ message: 'Academic year and season are required.' });
    }

    const problem = checkDates(req.body);
    if (problem) return res.status(400).json({ message: problem });

    // Mongoose automatically strips fields not in your schema and throws an 11000 error for duplicates
    const newTerm = await Term.create(req.body);
    res.status(201).json(newTerm);
  } catch (error) {
    sendError(res, error, 'creating');
  }
};

const updateTerm = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) return res.status(400).json({ message: 'Invalid term id.' });

    const term = await Term.findById(id);
    if (!term) return res.status(404).json({ message: 'Term not found.' });

    // Merge the existing document with the incoming updates to ensure dates validate correctly
    const merged = { ...term.toObject(), ...req.body };
    const problem = checkDates(merged);
    if (problem) return res.status(400).json({ message: problem });

    // Apply the new fields and save to trigger schema validation
    Object.assign(term, req.body);
    const updatedTerm = await term.save();
    res.status(200).json(updatedTerm);
  } catch (error) {
    sendError(res, error, 'updating');
  }
};

// PATCH /api/terms/:id/current
// Marks one term as the current term for every student and clears the mark from the others.
const setCurrentTerm = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid term ID.' });
    const term = await Term.findById(req.params.id);
    if (!term) return res.status(404).json({ message: 'Academic term not found.' });

    await Term.updateMany({ _id: { $ne: term._id }, isCurrent: true }, { $set: { isCurrent: false } });
    term.isCurrent = true;
    await term.save();

    res.status(200).json({ message: `${term.season} ${term.academicYear} is now the current term.`, term });
  } catch (error) {
    sendError(res, error, 'updating');
  }
};

const getAllTerms = async (req, res) => {
  try {
    const terms = await Term.find().sort({ termStart: -1 });
    res.status(200).json(terms);
  } catch (error) {
    sendError(res, error, 'fetching');
  }
};

module.exports = { createTerm, updateTerm, getAllTerms, setCurrentTerm };