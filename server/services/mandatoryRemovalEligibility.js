const policy = require('../../shared/mandatoryRemovalPolicy.json');
const idOf = value => String(value?._id || value);

function calculateRemovalEligibility({ student, candidates, courses, results, terms = [], concurrentCourseIds = [], restrictedPairs = policy.restrictedPairs, restrictAllPairsWithinSubjects = policy.restrictAllPairsWithinSubjects }) {
  const completed = new Set(results.filter(r => r.countsTowardCompletion && ['passed', 'exempt'].includes(r.outcome)).map(r => idOf(r.course)));
  const failed = new Set(results.filter(r => r.outcome === 'failed' && !completed.has(idOf(r.course))).map(r => idOf(r.course)));
  const byId = new Map(courses.map(course => [idOf(course), course]));
  let completedHours = 0;
  for (const id of completed) {
    const hours = byId.get(id)?.creditHours;
    if (!Number.isFinite(hours) || hours < 0) { completedHours = null; break; }
    completedHours += hours;
  }
  const concurrent = new Set(concurrentCourseIds.map(id => byId.get(idOf(id))?.courseCode).filter(Boolean));
  const subject = code => /^CS(?:EN|IS)?\s*\d/i.test(code || '') ? 'CS' : /^MATH\s*\d/i.test(code || '') ? 'Math' : /^PHYS[TP]?\s*\d/i.test(code || '') ? 'Physics' : null;
  const termStart = row => new Date(terms.find(t => idOf(t) === idOf(row.term))?.termStart || row.createdAt || 0).getTime();
  const examOrder = { regular: 0, 'first-makeup': 1, 'second-makeup': 2 };
  return {
    failedCourseCount: failed.size, completedHours, restrictedPairsConfigured: restrictedPairs.length > 0 || restrictAllPairsWithinSubjects.length > 0,
    courses: candidates.filter(candidate => !candidate.removalApproved).map(candidate => {
      const id = idOf(candidate.id || candidate._id);
      const attempts = results.filter(r => idOf(r.course) === id).sort((a,b) => termStart(b)-termStart(a) || (b.attemptNumber || 0)-(a.attemptNumber || 0) || (examOrder[b.examType] || 0)-(examOrder[a.examType] || 0));
      const latest = attempts[0];
      const allowed = new Set();
      if (failed.has(id) && latest?.outcome === 'failed') {
        if (latest.examType === 'regular') allowed.add('first-makeup');
        if (latest.examType === 'first-makeup' && failed.size >= 1 && failed.size <= 2) allowed.add('second-makeup');
      }
      if (completedHours !== null && completedHours > 157) allowed.add('over-157-hours');
      const code = byId.get(id)?.courseCode;
      const conflictingCodes = restrictedPairs.filter(pair => Array.isArray(pair) && pair.length === 2 && pair.includes(code)).map(pair => pair.find(other => other !== code)).filter(other => concurrent.has(other));
      if (restrictAllPairsWithinSubjects.includes(subject(code)) && concurrent.has(code)) {
        conflictingCodes.push(...[...concurrent].filter(other => other !== code && subject(other) === subject(code)));
      }
      if (conflictingCodes.length) allowed.add('restricted-pair');
      return { courseId: id, code: candidate.code, cases: policy.cases.filter(item => allowed.has(item.value)), conflictingCourses: conflictingCodes };
    }),
  };
}

async function loadRemovalEligibility(student, termId) {
  const Course = require('../models/Course');
  const Result = require('../models/CourseResult');
  const Term = require('../models/Term');
  const Schedule = require('../models/StudentSchedule');
  const Registration = require('../models/Registration');
  const { pickCurrentTerm } = require('../utils/termRules');
  const { loadMandatorySelection } = require('./mandatorySelectionService');
  const terms = await Term.find().lean();
  const term = termId ? terms.find(t => idOf(t) === idOf(termId)) : pickCurrentTerm(terms);
  if (!term) throw Object.assign(new Error('Choose a valid academic term.'), { status: 400 });
  const [selection, courses, results, schedule, registrations] = await Promise.all([
    loadMandatorySelection(student, term._id), Course.find().lean(), Result.find({ student: student._id }).lean(),
    Schedule.findOne({ student: student._id, term: term._id }).lean(), Registration.find({ student: student._id, term: term._id, status: 'current' }).lean(),
  ]);
  const selected = new Set((schedule?.courses || []).map(row => idOf(row.courseOffering)));
  const concurrentCourseIds = [...selection.mandatory.filter(c => c.requiredThisTerm).map(c => c.id), ...selection.offerings.filter(o => selected.has(idOf(o))).map(o => o.course._id), ...registrations.map(r => r.course)];
  return { termId: term._id, ...calculateRemovalEligibility({ student, candidates: selection.mandatory, courses, results, terms, concurrentCourseIds }) };
}
module.exports = { calculateRemovalEligibility, loadRemovalEligibility };
