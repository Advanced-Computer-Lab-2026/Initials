import mongoose from 'mongoose';
import Term from '../models/Term.js';

const FIELDS = [
  'academicYear', 'season', 'termStart', 'termEnd',
  'teachingStart', 'teachingEnd', 'advisingDeadline', 'scheduleSwapDeadline',
];
const DATE_FIELDS = FIELDS.slice(2);

// Keep only the fields a term is allowed to have
const pickFields = (body) =>
  Object.fromEntries(FIELDS.filter((k) => body[k] !== undefined).map((k) => [k, body[k]]));

// Returns an error message, or null if the dates are consistent
const checkDates = (t) => {
  for (const k of DATE_FIELDS) {
    if (!t[k] || isNaN(new Date(t[k]))) return `${k} is required and must be a valid date.`;
  }
  const d = Object.fromEntries(DATE_FIELDS.map((k) => [k, new Date(t[k]).getTime()]));
  if (d.termEnd <= d.termStart) return 'Term end must be after term start.';
  if (d.teachingStart < d.termStart) return 'Teaching cannot start before the term starts.';
  if (d.teachingEnd <= d.teachingStart) return 'Teaching end must be after teaching start.';
  if (d.teachingEnd > d.termEnd) return 'Teaching cannot end after the term ends.';
  for (const k of ['advisingDeadline', 'scheduleSwapDeadline']) {
    if (d[k] < d.termStart || d[k] > d.termEnd) return `${k} must fall within the term.`;
  }
  return null;
};

const sendError = (res, error, action) => {
  if (error.name === 'ValidationError') return res.status(400).json({ message: error.message });
  if (error.code === 11000) {
    return res.status(400).json({ message: 'A term for this academic year and season already exists.' });
  }
  return res.status(500).json({ message: `Server error ${action} term.`, error: error.message });
};

// Req 16: Create an academic term and its registration/advising dates
const createTerm = async (req, res) => {
  try {
    const data = pickFields(req.body);
    if (!data.academicYear || !data.season) {
      return res.status(400).json({ message: 'Academic year and season are required.' });
    }
    const problem = checkDates(data);
    if (problem) return res.status(400).json({ message: problem });

    const existing = await Term.findOne({ academicYear: data.academicYear, season: data.season });
    if (existing) {
      return res.status(400).json({ message: 'A term for this academic year and season already exists.' });
    }

    const newTerm = await Term.create(data);
    res.status(201).json(newTerm);
  } catch (error) {
    sendError(res, error, 'creating');
  }
};

// Req 17: Update an academic term and its registration/advising dates
const updateTerm = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) return res.status(400).json({ message: 'Invalid term id.' });

    const term = await Term.findById(id);
    if (!term) return res.status(404).json({ message: 'Term not found.' });

    // Merge the changes onto the current term, then validate the combined result
    const merged = { ...term.toObject(), ...pickFields(req.body) };
    const problem = checkDates(merged);
    if (problem) return res.status(400).json({ message: problem });

    const clash = await Term.findOne({
      academicYear: merged.academicYear,
      season: merged.season,
      _id: { $ne: id },
    });
    if (clash) {
      return res.status(400).json({ message: 'A term for this academic year and season already exists.' });
    }

    term.set(pickFields(req.body));
    const updatedTerm = await term.save();
    res.status(200).json(updatedTerm);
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

export { createTerm, updateTerm, getAllTerms };