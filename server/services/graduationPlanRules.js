// ============================================================
// Req 103 rules for graduation plans, shared by create (103), update (104)
// and save-as-draft (106). Req 107 (submit) can call checkPlan too and refuse
// when `complete` is false.
//
// A plan is a list of { term, courses }. Rules:
//   - only the student's remaining courses (not completed, not currently registered)
//   - only the next Winter, Spring and Summer terms (the earliest not-yet-started term of each season)
//   - each course in a term whose season the course is offered in
//   - prerequisites completed, currently registered, or placed in an earlier plan term
//   - each term within the student's credit-hour limit
//   - an approved exit exam may replace the single failed course it covers
// ============================================================

const mongoose = require('mongoose');
const Curriculum = require('../models/Curriculum');
const Course = require('../models/Course');
const CourseResult = require('../models/CourseResult');
const Registration = require('../models/Registration');
const Term = require('../models/Term');
const ExitExamRequest = require('../models/ExitExamRequest');

const MAX_HOURS = 34; // Req 83: no student may exceed 34 hours.
const { PROBATION_GPA } = require('../config/extraHours');
const ExtraHoursApproval = require('../models/ExtraHoursApproval');
const { matchingReview } = require('../utils/planHours');

function planError(status, message) {
return Object.assign(new Error(message), { status });
}

// Req 59 standard allowance (same rule as Group A's calculateAllowance in
// services/advisingEligibility.js; switch to that function once it is merged).
// Probation is GPA 3.70 or above on the GUC scale: 25% fewer hours, rounded up.
function creditLimitFor(student) {
const semester = student.currentSemester;
let standard = MAX_HOURS;
if (Number.isInteger(semester)) {
    if (semester >= 8) standard = 24;
    else if (semester === 7) standard = 28;
    else if (semester >= 5) standard = 30;
}
const onProbation = Number.isFinite(student.gpa) && student.gpa >= PROBATION_GPA;
  return onProbation ? Math.ceil(standard * 0.75) : standard;
}

function courseLabel(course) {
return course ? course.courseCode : 'A course';
}

// Everything checkPlan needs about one student.
async function loadPlanningContext(student) {
if (!student.curriculum) {
    throw planError(409, 'Academic records are incomplete: the student has no curriculum.');
}

const [curriculum, results, registrations, terms, exitExam, creditApprovals] = await Promise.all([
    Curriculum.findById(student.curriculum).lean(),
    CourseResult.find({ student: student._id }).lean(),
    Registration.find({ student: student._id, status: 'current' }).lean(),
    // Only terms that haven't started yet: the current term can't be planned.
    Term.find({ termStart: { $gt: new Date() } }).sort({ termStart: 1 }).lean(),
    ExitExamRequest.find({ student: student._id, status: 'Approved' }).lean(),
    ExtraHoursApproval.find({ student: student._id, status: 'approved', activatedAt: { $ne: null } }).lean(),
]);

if (!curriculum || !Array.isArray(curriculum.requirements)) {
    throw planError(409, 'Academic records are incomplete: the curriculum could not be found.');
}

const completed = new Set(results.filter((r) => r.countsTowardCompletion).map((r) => String(r.course)));
const current = new Set(registrations.map((r) => String(r.course)));
const failedRemaining = new Set(
    results
    .filter((r) => r.outcome === 'failed' && !completed.has(String(r.course)))
    .map((r) => String(r.course))
);


const requirements = [];
for (const requirement of curriculum.requirements) {
    const ids = (requirement.courseIds || []).map(String);
    const done = ids.filter((id) => completed.has(id) || current.has(id)).length;
    const remainingCount = Math.max(0, requirement.requiredCount - done);
    if (remainingCount === 0) continue;
    requirements.push({
    key: requirement.key,
    label: requirement.label,
    remainingCount,
    courseIds: ids.filter((id) => !completed.has(id) && !current.has(id)),
    });
}
  // Keep unresolved failures even when an elective pool was filled by another course.
for (const id of failedRemaining) {
    if (!current.has(id) && !requirements.some(requirement => requirement.courseIds.includes(id))) {
    requirements.push({ key: `failed-${id}`, label: 'Failed course', remainingCount: 1, courseIds: [id] });
    }
}

const remainingIds = new Set(requirements.flatMap((r) => r.courseIds));
const courseDocs = await Course.find({ _id: { $in: [...remainingIds] } })
    .select('courseCode name creditHours offeringSeason prerequisites')
    .lean();
const courses = new Map(courseDocs.map((c) => [String(c._id), c]));

  // The next term of each season: "the next Winter, Spring or Summer term".
const nextTerms = [];
const seenSeasons = new Set();
for (const term of terms) {
    if (seenSeasons.has(term.season)) continue;
    seenSeasons.add(term.season);
    nextTerms.push(term);
}

const approvedExitExam = failedRemaining.size === 1 ? exitExam.find(request => failedRemaining.has(String(request.course))) : null;
return {
    student,
    requirements,
    remainingIds,
    courses,
    completed,
    current,
    failedRemaining,
    nextTerms,
    creditLimit: creditLimitFor(student),
    creditApprovals,
    exitExamCourseId: approvedExitExam ? String(approvedExitExam.course) : null,
    exitExamRequestId: approvedExitExam?._id || null,
};
}

// termsInput: [{ termId, courseIds: [...] }]
// Returns { errors, missing, complete, coveredByExitExam, terms }.
// `errors` block saving; `missing` only means the draft is unfinished (Req 106).
function checkPlan(ctx, termsInput, { allowExtraHours = false, hoursReviews = [] } = {}) {
const errors = [];
const extraHours = [];

if (!Array.isArray(termsInput)) {
    return { errors: ['terms must be a list of { termId, courseIds }'], missing: [], complete: false, terms: [] };
}

const nextById = new Map(ctx.nextTerms.map((t) => [String(t._id), t]));
const planTerms = [];
const seenTerms = new Set();
  const placedIn = new Map(); // courseId -> term

for (const entry of termsInput) {
    const termId = String(entry?.termId || '');
    const courseIds = Array.isArray(entry?.courseIds) ? entry.courseIds.map(String) : null;

    if (!mongoose.isValidObjectId(termId) || !courseIds || !courseIds.every((id) => mongoose.isValidObjectId(id))) {
    errors.push('Each term needs a valid termId and a list of valid courseIds.');
    continue;
    }
    const term = nextById.get(termId);
    if (!term) {
    errors.push('Courses can only be assigned to the next Winter, Spring or Summer term.');
    continue;
    }
    if (seenTerms.has(termId)) {
    errors.push(`${term.season} ${term.academicYear} appears more than once.`);
    continue;
    }
    seenTerms.add(termId);
    planTerms.push({ term, courseIds });
}

  // Assign courses, checking they're remaining, unique and offered that season.
for (const { term, courseIds } of planTerms) {
    for (const id of courseIds) {
    const course = ctx.courses.get(id);
    if (!ctx.remainingIds.has(id) || !course) {
        errors.push('Only the student\'s remaining courses can be assigned (not completed or current courses).');
        continue;
    }
    if (placedIn.has(id)) {
        errors.push(`${courseLabel(course)} is assigned to more than one term.`);
        continue;
    }
    placedIn.set(id, term);
    if (!(course.offeringSeason || []).includes(term.season)) {
        errors.push(`${courseLabel(course)} is not offered in ${term.season}.`);
    }
    }
}

  // Prerequisite order and credit-hour limits.
for (const { term, courseIds } of planTerms) {
    let hours = 0;
    for (const id of courseIds) {
    const course = ctx.courses.get(id);
    if (!course || placedIn.get(id) !== term) continue;
    hours += course.creditHours || 0;

    for (const prereq of (course.prerequisites || []).map(String)) {
        if (ctx.completed.has(prereq) || ctx.current.has(prereq)) continue;
        const prereqTerm = placedIn.get(prereq);
        if (!prereqTerm || new Date(prereqTerm.termStart) >= new Date(term.termStart)) {
        const name = ctx.courses.get(prereq)?.courseCode || 'a prerequisite';
        errors.push(`${courseLabel(course)} needs ${name} completed or placed in an earlier term.`);
        }
    }
    }
    if (hours > ctx.creditLimit) {
      const needed = hours - ctx.creditLimit;
      const review = matchingReview(hoursReviews, term._id, courseIds, ctx.creditLimit, hours);
      const covered = review?.status === 'Approved' ? review.hours : 0;
      const onProbation = Number.isFinite(ctx.student?.gpa) && ctx.student.gpa >= PROBATION_GPA;
      if (onProbation || hours > MAX_HOURS) {
        errors.push(`${term.season} ${term.academicYear} has ${hours} credit hours; the maximum is ${onProbation ? ctx.creditLimit : MAX_HOURS}.`);
      } else if (needed > covered) {
        extraHours.push({ term: String(term._id), requestedHours: needed - covered });
        if (!allowExtraHours) errors.push(`${term.season} ${term.academicYear} needs coordinator approval for ${needed - covered} extra hours before the plan can be submitted.`);
      }
    }
}

  // Elective pools: not more than needed. Then what's still missing.
const missing = [];
for (const requirement of ctx.requirements) {
    const assigned = requirement.courseIds.filter((id) => placedIn.has(id)).length;
    if (assigned > requirement.remainingCount) {
    errors.push(`Only ${requirement.remainingCount} course(s) are needed from ${requirement.label}.`);
    } else if (assigned < requirement.remainingCount) {
    const unplaced = requirement.courseIds.filter((id) => !placedIn.has(id));
    missing.push({
        requirement: requirement.label,
        needed: requirement.remainingCount - assigned,
        courses: unplaced.map((id) => courseLabel(ctx.courses.get(id))),
        courseIds: unplaced,
    });
    }
}

for (const id of ctx.failedRemaining) {
    if (!ctx.current.has(id) && !placedIn.has(id) && !missing.some(item => item.courseIds.includes(id))) {
      missing.push({ requirement: 'Failed course', needed: 1, courses: [courseLabel(ctx.courses.get(id))], courseIds: [id] });
    }
}

  // Req 103: an approved exit exam may replace the single failed course it covers.
const totalMissing = missing.reduce((sum, m) => sum + m.needed, 0);
const coveredByExitExam =
    ctx.failedRemaining.size === 1 &&
    totalMissing === 1 &&
    missing[0].courseIds.includes(ctx.exitExamCourseId) &&
    ctx.failedRemaining.has(ctx.exitExamCourseId);

return {
    errors: [...new Set(errors)],
    extraHours,
    missing: missing.map(({ courseIds, ...rest }) => rest),
    complete: totalMissing === 0 || coveredByExitExam,
    coveredByExitExam,
    terms: planTerms.map(({ term, courseIds }) => ({ term: term._id, courses: courseIds })),
};
}

module.exports = { loadPlanningContext, checkPlan, creditLimitFor, planError };
