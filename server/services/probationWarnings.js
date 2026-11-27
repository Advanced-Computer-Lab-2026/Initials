// Req. 118: snapshot semester standing and warn after two completed probation semesters.
const { pickCurrentTerm, SUMMER_ROUNDS } = require('../utils/termRules');
const { PROBATION_GPA } = require('../config/extraHours');

const PROBATION = 'Probation';
const GOOD = 'Good Academic Standing';

// Models and helpers load lazily, only when no fake is passed, so tests need no database.
function resolveDependencies(overrides) {
  const d = { ...overrides };
  d.Term ||= require('../models/Term');
  d.Student ||= require('../models/Student');
  d.ProbationRecord ||= require('../models/ProbationRecord');
  d.safeEmit ||= require('./notificationDispatcher').safeEmit;
  return d;
}

const isSemesterTerm = (term) => !SUMMER_ROUNDS.includes(term.season);

// The semester term right before `current` (summer rounds skipped), or null.
function previousSemesterTerm(terms, current) {
  return (
    terms
      .filter((t) => isSemesterTerm(t) && new Date(t.termStart) < new Date(current.termStart))
      .sort((a, b) => new Date(b.termStart) - new Date(a.termStart))[0] || null
  );
}

async function runProbationCheck({ now = new Date(), dryRun = false, studentId } = {}, overrides = {}) {
  const d = resolveDependencies(overrides);

  const terms = await d.Term.find().lean();
  const term = pickCurrentTerm(terms, now);
  if (!term) return { skipped: 'no current term' };

  const onProbation = await d.Student.find({ studentType: 'Advising', isActive: true, gpa: { $gte: PROBATION_GPA, $lte: 5 }, ...(studentId ? { _id: studentId } : {}) }).select('fullName').lean();
  const ids = onProbation.map((s) => s._id);

  // Step 1: keep this term's record up to date (also fixes a student who has since recovered).
  if (!dryRun && isSemesterTerm(term)) {
    for (const id of ids) {
      await d.ProbationRecord.updateOne({ student: id, term: term._id }, { $set: { standing: PROBATION } }, { upsert: true });
    }
    await d.ProbationRecord.updateMany(
      { term: term._id, standing: PROBATION, student: { $nin: ids, ...(studentId ? { $eq: studentId } : {}) } },
      { $set: { standing: GOOD } }
    );
  }

  // Warn only after the second semester finishes, including when the next term is current.
  const completed = terms.filter(t => isSemesterTerm(t) && new Date(t.termStart) <= new Date(term.termStart) && t.termEnd && new Date(t.termEnd) <= now)
    .sort((a, b) => new Date(b.termStart) - new Date(a.termStart))[0];
  const previous = completed && previousSemesterTerm(terms, completed);
  const result = { term: term._id, warningTerm: completed?._id || null, onProbation: ids.length, previousTerm: previous?._id || null, toWarn: 0, delivered: 0, dryRun };
  if (!previous || !ids.length) return { ...result, students: [] };
  const secondRecords = String(completed._id) === String(term._id)
    ? ids.map(student => ({ student }))
    : await d.ProbationRecord.find({ term: completed._id, standing: PROBATION, student: { $in: ids } }).lean();
  const secondIds = secondRecords.map(record => record.student);
  const before = await d.ProbationRecord.find({ term: previous._id, standing: PROBATION, student: { $in: secondIds } }).lean();
  const wasOnProbation = new Set(before.map((r) => String(r.student)));
  const toWarn = onProbation.filter((s) => wasOnProbation.has(String(s._id)));
  result.toWarn = toWarn.length;
  if (dryRun) return { ...result, students: toWarn.map((s) => s.fullName) };

  for (const student of toWarn) {
    const sent = await d.safeEmit('PROBATION_WARNING', {
      studentId: student._id,
      dedupeKey: `${student._id}:${completed._id}`,
    });
    result.delivered += sent.delivered;
    if (!sent.delivered) (result.notSent ||= []).push({ student: student.fullName, reason: sent.skipped });
  }
  return result;
}

module.exports = { previousSemesterTerm, runProbationCheck };
