// Req. 118: warn a student who has been on probation for two consecutive semesters.
//
// Each run (1) records who is on probation in the current semester term, then (2) warns
// every student who is on probation now AND was on probation in the previous semester
// term. Summer rounds are extra terms, not semesters, so they are ignored.
// The dedupeKey (student + term) means the warning goes out once per term.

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

async function runProbationCheck({ now = new Date(), dryRun = false } = {}, overrides = {}) {
  const d = resolveDependencies(overrides);

  const terms = await d.Term.find().lean();
  const term = pickCurrentTerm(terms, now);
  if (!term) return { skipped: 'no current term' };
  if (!isSemesterTerm(term)) return { skipped: 'current term is a summer round' };

  const onProbation = await d.Student.find({ isActive: true, gpa: { $gte: PROBATION_GPA, $lte: 5 } }).select('fullName').lean();
  const ids = onProbation.map((s) => s._id);

  // Step 1: keep this term's record up to date (also fixes a student who has since recovered).
  if (!dryRun) {
    for (const id of ids) {
      await d.ProbationRecord.updateOne({ student: id, term: term._id }, { $set: { standing: PROBATION } }, { upsert: true });
    }
    await d.ProbationRecord.updateMany(
      { term: term._id, standing: PROBATION, student: { $nin: ids } },
      { $set: { standing: GOOD } }
    );
  }

  // Step 2: who was on probation in the previous semester term too?
  const previous = previousSemesterTerm(terms, term);
  const result = { term: term._id, onProbation: ids.length, previousTerm: previous?._id || null, toWarn: 0, delivered: 0, dryRun };
  if (!previous || !ids.length) return { ...result, students: [] };

  const before = await d.ProbationRecord.find({ term: previous._id, standing: PROBATION, student: { $in: ids } }).lean();
  const wasOnProbation = new Set(before.map((r) => String(r.student)));
  const toWarn = onProbation.filter((s) => wasOnProbation.has(String(s._id)));
  result.toWarn = toWarn.length;
  if (dryRun) return { ...result, students: toWarn.map((s) => s.fullName) };

  for (const student of toWarn) {
    const sent = await d.safeEmit('PROBATION_WARNING', {
      studentId: student._id,
      dedupeKey: `${student._id}:${term._id}`,
    });
    result.delivered += sent.delivered;
    if (!sent.delivered) (result.notSent ||= []).push({ student: student.fullName, reason: sent.skipped });
  }
  return result;
}

module.exports = { previousSemesterTerm, runProbationCheck };
