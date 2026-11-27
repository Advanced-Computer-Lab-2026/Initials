// ============================================================
// Reqs 103-106: Advisor creates, edits, deletes and saves private draft
// graduation plans. Submission and review (107, 110-114) are in
// graduationPlanController.js.
// ============================================================

const mongoose = require('mongoose');
const GraduationPlan = require('../models/GraduationPlan');
const Student = require('../models/Student');
const planning = require('../services/graduationPlanRules');

// Req 113: a rejected plan returns to its advisor as a private draft, so it is editable too.
const EDITABLE = ['Draft', 'Rejected'];

// Student ID ("61-1004") or MongoDB _id.
function findStudent(value) {
const key = typeof value === 'string' ? value.trim() : '';
if (!key) return null;
return mongoose.isValidObjectId(key) ? Student.findById(key) : Student.findOne({ studentId: key });
}

function isCreator(plan, user) {
return String(plan.advisor?._id || plan.advisor) === String(user._id);
}

function populatePlan(query) {
return query
    .populate('student', 'studentId fullName email major currentSemester')
    .populate('advisor', 'fullName email')
    .populate('terms.term', 'academicYear season termStart termEnd')
    .populate('terms.courses', 'courseCode name creditHours')
    .populate('exitExam.course', 'courseCode name');
}

function sendError(res, error, fallback) {
if (error.status) return res.status(error.status).json({ message: error.message });
console.error(fallback, error.message);
return res.status(500).json({ message: fallback });
}

// Options for the plan editor: remaining courses, the next terms and the credit limit.
// GET /api/graduation-plans/students/:studentId/planning-options
exports.getPlanningOptions = async (req, res) => {
try {
    const student = await findStudent(req.params.studentId);
    if (!student) return res.status(404).json({ message: 'Student not found' });
    if (student.studentType !== 'Advising') {
    return res.status(400).json({ message: 'Graduation plans are only for advising students' });
    }

    const ctx = await planning.loadPlanningContext(student);
    return res.json({
    student: { id: student._id, studentId: student.studentId, fullName: student.fullName },
    creditLimit: ctx.creditLimit,
    creditApprovals: ctx.creditApprovals,
    nextTerms: ctx.nextTerms.map((t) => ({ id: t._id, season: t.season, academicYear: t.academicYear, termStart: t.termStart })),
    requirements: ctx.requirements.map((r) => ({
        label: r.label,
        needed: r.remainingCount,
        courses: r.courseIds.map((id) => {
        const c = ctx.courses.get(id);
        return c && {
            id: c._id,
            courseCode: c.courseCode,
            name: c.name,
            creditHours: c.creditHours,
            offeringSeason: c.offeringSeason,
            prerequisites: (c.prerequisites || []).map(String),
        };
        }).filter(Boolean),
    })),
    exitExamCourseId: ctx.exitExamCourseId,
    failedRemaining: [...ctx.failedRemaining],
    });
} catch (error) {
    return sendError(res, error, 'Could not load planning options');
}
};

// Reqs 103 + 106: create a plan. Unfinished plans are saved as private drafts.
// POST /api/graduation-plans   body: { studentId, terms: [{ termId, courseIds }] }
exports.createGraduationPlan = async (req, res) => {
try {
    const { studentId, terms = [] } = req.body || {};

    const student = await findStudent(studentId);
    if (!student) return res.status(404).json({ message: 'Student not found' });
    if (student.studentType !== 'Advising') {
    return res.status(400).json({ message: 'Graduation plans are only for advising students' });
    }

    const active = await GraduationPlan.exists({ student: student._id, status: { $in: ['Submitted', 'Accepted'] } });
    if (active) {
    return res.status(409).json({ message: 'This student already has a submitted or accepted graduation plan' });
    }
    const mine = await GraduationPlan.exists({ student: student._id, advisor: req.user._id, status: { $in: EDITABLE } });
    if (mine) {
    return res.status(409).json({ message: 'You already have a draft plan for this student. Edit it instead.' });
    }

    const ctx = await planning.loadPlanningContext(student);
    const check = planning.checkPlan(ctx, terms, { allowExtraHours: true });
    if (check.errors.length) {
    return res.status(400).json({ message: 'The plan breaks the planning rules', errors: check.errors });
    }

    const plan = await GraduationPlan.create({
    student: student._id,
    advisor: req.user._id,
    status: 'Draft',
    terms: check.terms,
    });

    return res.status(201).json({
    message: check.extraHours.length ? 'Draft saved. Notify the coordinator to approve the extra hours before submitting.' : check.complete ? 'Graduation plan saved. It is ready to submit.' : 'Graduation plan saved as a private draft.',
    complete: check.complete,
    coveredByExitExam: check.coveredByExitExam,
    missing: check.missing,
    plan: await populatePlan(GraduationPlan.findById(plan._id)),
    });
} catch (error) {
    return sendError(res, error, 'Could not create the graduation plan');
}
};

// Req 106: the advisor's own private drafts.
// GET /api/graduation-plans/drafts
exports.listMyDrafts = async (req, res) => {
try {
    const plans = await populatePlan(
    GraduationPlan.find({ advisor: req.user._id, status: { $in: EDITABLE } }).sort({ updatedAt: -1 })
    );
    return res.json({ count: plans.length, plans });
} catch (error) {
    return sendError(res, error, 'Could not load your draft plans');
}
};

// One plan. A draft is visible only to the advisor who created it (Req 106).
// GET /api/graduation-plans/:planId
exports.getGraduationPlan = async (req, res) => {
try {
    const { planId } = req.params;
    if (!mongoose.isValidObjectId(planId)) return res.status(400).json({ message: 'Invalid planId' });

    const plan = await populatePlan(GraduationPlan.findById(planId));
    const notFound = () => res.status(404).json({ message: 'Graduation plan not found' });
    if (!plan) return notFound();

    const role = req.user.role;
    const creator = isCreator(plan, req.user);
    const student = String(plan.student?._id) === String(req.user._id);
    let allowed;
    if (EDITABLE.includes(plan.status)) allowed = creator;
    else if (plan.status === 'Accepted') allowed = creator || role === 'coordinator' || student;
    else allowed = creator || role === 'coordinator';

    // Answer 404, not 403, so others can't tell a private draft exists.
    if (!allowed) return notFound();

    let check;
    if (creator && EDITABLE.includes(plan.status)) {
    const ctx = await planning.loadPlanningContext(await Student.findById(plan.student._id));
    check = planning.checkPlan(ctx, plan.terms.map((t) => ({
        termId: String(t.term?._id || t.term),
        courseIds: t.courses.map((c) => String(c._id || c)),
    })), { allowExtraHours: true, hoursReviews: plan.hoursReviews });
    }

    return res.json({
    plan,
    ...(check && { complete: check.complete, missing: check.missing, problems: check.errors }),
    });
} catch (error) {
    return sendError(res, error, 'Could not load the graduation plan');
}
};

// Reqs 104 + 106: edit your own plan while it is a draft.
// PUT /api/graduation-plans/:planId   body: { terms: [{ termId, courseIds }] }
exports.updateGraduationPlan = async (req, res) => {
try {
    const { planId } = req.params;
    if (!mongoose.isValidObjectId(planId)) return res.status(400).json({ message: 'Invalid planId' });

    const plan = await GraduationPlan.findById(planId);
    if (!plan || (!isCreator(plan, req.user) && EDITABLE.includes(plan.status))) {
    return res.status(404).json({ message: 'Graduation plan not found' });
    }
    if (!isCreator(plan, req.user)) {
    return res.status(403).json({ message: 'You can only update plans you created' });
    }
    if (!EDITABLE.includes(plan.status)) {
    return res.status(400).json({ message: 'A submitted plan cannot be updated' });
    }

    const student = await Student.findById(plan.student);
    if (!student) return res.status(404).json({ message: 'Student not found' });

    const ctx = await planning.loadPlanningContext(student);
    const check = planning.checkPlan(ctx, req.body?.terms, { allowExtraHours: true, hoursReviews: plan.hoursReviews });
    if (check.errors.length) {
    return res.status(400).json({ message: 'The plan breaks the planning rules', errors: check.errors });
    }

    const updated = await GraduationPlan.findOneAndUpdate(
      { _id: planId, advisor: req.user._id, status: { $in: EDITABLE }, updatedAt: plan.updatedAt },
      { $set: { terms: check.terms, status: 'Draft' } },
      { returnDocument: 'after', runValidators: true }
    );
    if (!updated) return res.status(409).json({ message: 'The plan changed or was submitted. Refresh before editing.' });

    return res.json({
    message: check.extraHours.length ? 'Draft saved. Notify the coordinator to approve the extra hours before submitting.' : check.complete ? 'Graduation plan updated. It is ready to submit.' : 'Draft graduation plan updated.',
    complete: check.complete,
    coveredByExitExam: check.coveredByExitExam,
    missing: check.missing,
    plan: await populatePlan(GraduationPlan.findById(plan._id)),
    });
} catch (error) {
    return sendError(res, error, 'Could not update the graduation plan');
}
};

// Req 105: delete your own plan while it is a draft.
// DELETE /api/graduation-plans/:planId
exports.deleteGraduationPlan = async (req, res) => {
try {
    const { planId } = req.params;
    if (!mongoose.isValidObjectId(planId)) return res.status(400).json({ message: 'Invalid planId' });

    const plan = await GraduationPlan.findById(planId);
    if (!plan || (!isCreator(plan, req.user) && EDITABLE.includes(plan.status))) {
    return res.status(404).json({ message: 'Graduation plan not found' });
    }
    if (!isCreator(plan, req.user)) {
    return res.status(403).json({ message: 'You can only delete plans you created' });
    }
    if (!EDITABLE.includes(plan.status)) {
    return res.status(400).json({ message: 'A submitted plan cannot be deleted' });
    }

    const deleted = await GraduationPlan.deleteOne({ _id: planId, advisor: req.user._id, status: { $in: EDITABLE }, updatedAt: plan.updatedAt });
    if (!deleted.deletedCount) return res.status(409).json({ message: 'The plan changed or was submitted. Refresh before deleting.' });
    return res.json({ message: 'Graduation plan deleted' });
} catch (error) {
    return sendError(res, error, 'Could not delete the graduation plan');
}
};
