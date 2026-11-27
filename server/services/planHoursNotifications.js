const mongoose = require('mongoose');
const Plan = require('../models/GraduationPlan');
const Student = require('../models/Student');
const User = require('../models/User');
const Notification = require('../models/Notification');
const planning = require('./graduationPlanRules');
const { matchingReview, sameCourses } = require('../utils/planHours');
const { EVENTS } = require('../utils/notificationEvents');

const editable = ['Draft', 'Rejected'];
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const termLabel = term => `${term.season} ${term.academicYear}`;
const content = (type, payload) => ({ type, title: EVENTS[type].title, message: EVENTS[type].message(payload) });

async function termContext(plan, termId) {
  const student = await Student.findById(plan.student);
  if (!student?.isActive || student.studentType !== 'Advising') fail(409, 'This student is no longer active in advising.');
  const ctx = await planning.loadPlanningContext(student);
  const check = planning.checkPlan(ctx, plan.terms.map(entry => ({ termId: String(entry.term), courseIds: entry.courses.map(String) })), { allowExtraHours: true });
  if (check.errors.length) fail(409, check.errors.join(' '));
  const term = ctx.nextTerms.find(term => String(term._id) === String(termId));
  const entry = plan.terms.find(entry => String(entry.term) === String(termId));
  if (!term || !entry) fail(409, 'Choose a saved upcoming term in this plan.');
  const totalHours = entry.courses.reduce((sum, id) => sum + ctx.courses.get(String(id)).creditHours, 0);
  const hours = Math.max(0, totalHours - ctx.creditLimit);
  if (!hours) fail(409, 'This term does not need extra hours.');
  return { student, ctx, term, entry, totalHours, hours };
}

// The notification is the approval action. No ExtraHoursRequest or payment is created.
async function notifyCoordinator(planId, advisorId, termId) {
  if (![planId, termId].every(mongoose.isObjectIdOrHexString)) fail(400, 'Choose a valid plan and academic term.');
  return mongoose.connection.transaction(async session => {
    const plan = await Plan.findOne({ _id: planId, advisor: advisorId, status: { $in: editable } }).session(session);
    if (!plan) fail(404, 'Your saved graduation-plan draft was not found.');
    const { student, ctx, term, entry, totalHours, hours } = await termContext(plan, termId);
    let review = matchingReview(plan.hoursReviews, termId, entry.courses, ctx.creditLimit, totalHours);
    if (review?.status === 'Approved') fail(409, 'These extra hours are already approved.');
    if (review?.status !== 'Pending') {
      review = { _id: new mongoose.Types.ObjectId(), term: term._id, courses: entry.courses,
        standardHours: ctx.creditLimit, totalHours, hours, status: 'Pending', sentAt: new Date() };
      const saved = await Plan.findOneAndUpdate(
        { _id: planId, advisor: advisorId, status: { $in: editable }, updatedAt: plan.updatedAt },
        { $push: { hoursReviews: review } }, { session, returnDocument: 'after', runValidators: true }
      );
      if (!saved) fail(409, 'The draft changed. Refresh it before notifying the coordinator.');
    }
    const coordinators = await User.find({ role: 'coordinator', isActive: true }).select('_id').session(session).lean();
    if (!coordinators.length) fail(409, 'No active coordinator is available. The notification was not sent.');
    const codes = entry.courses.map(id => ctx.courses.get(String(id)).courseCode).join(', ');
    for (const coordinator of coordinators) await Notification.updateOne(
      { recipient: coordinator._id, dedupeKey: `plan-hours:${review._id}` },
      { $setOnInsert: { ...content('PLAN_EXTRA_HOURS_PENDING', { studentName: student.fullName,
        details: `${termLabel(term)}: ${hours} extra hours (${totalHours} selected, ${ctx.creditLimit} allowed). Courses: ${codes}.` }),
        isRead: false, planHours: { plan: plan._id, review: review._id } } }, { upsert: true, session }
    );
    const reviews = [...(plan.hoursReviews || [])];
    if (!reviews.some(row => String(row._id) === String(review._id))) reviews.push(review);
    return { message: 'Coordinator notified. Awaiting approval.', hoursReviews: reviews };
  });
}

async function decide(notificationId, coordinatorId, decision) {
  if (!mongoose.isObjectIdOrHexString(notificationId)) fail(400, 'Invalid notification.');
  if (!['Approved', 'Rejected'].includes(decision)) fail(400, 'Choose approve or reject.');
  return mongoose.connection.transaction(async session => {
    const notice = await Notification.findOne({ _id: notificationId, recipient: coordinatorId, type: 'PLAN_EXTRA_HOURS_PENDING' }).session(session);
    if (!notice?.planHours?.plan) fail(404, 'Approval notification not found in your inbox.');
    const plan = await Plan.findById(notice.planHours.plan).session(session);
    const review = plan?.hoursReviews?.find(row => String(row._id) === String(notice.planHours.review));
    if (!review) fail(404, 'This graduation-plan approval is no longer available.');
    if (review.status !== 'Pending') fail(409, 'A coordinator has already decided. Refresh your notifications.');
    if (!editable.includes(plan.status)) fail(409, 'The graduation plan is no longer a draft.');
    const { student, ctx, term, entry, totalHours, hours } = await termContext(plan, review.term);
    if (!sameCourses(review.courses, entry.courses) || review.standardHours !== ctx.creditLimit || review.totalHours !== totalHours || review.hours !== hours) {
      fail(409, 'The courses or allowance changed. The advisor must notify you again from the updated plan.');
    }
    const saved = await Plan.findOneAndUpdate(
      { _id: plan._id, status: { $in: editable }, updatedAt: plan.updatedAt, hoursReviews: { $elemMatch: { _id: review._id, status: 'Pending' } } },
      { $set: { 'hoursReviews.$.status': decision, 'hoursReviews.$.decidedBy': coordinatorId, 'hoursReviews.$.decidedAt': new Date() } },
      { session, returnDocument: 'after', runValidators: true }
    );
    if (!saved) fail(409, 'The plan or approval changed. Refresh your notifications.');
    await Notification.updateMany({ 'planHours.plan': plan._id, 'planHours.review': review._id }, { $set: { isRead: true } }, { session });
    await Notification.updateOne(
      { recipient: plan.advisor, dedupeKey: `plan-hours-decision:${review._id}` },
      { $setOnInsert: { ...content('PLAN_EXTRA_HOURS_DECIDED', { studentName: student.fullName,
        details: `${decision}: ${hours} extra hours for ${termLabel(term)}.${decision === 'Approved' ? ' You can submit the completed plan.' : ' Reduce the hours or obtain approval before submitting.'}` }),
        isRead: false, link: `/advisor/graduation-plans/${plan._id}` } }, { upsert: true, session }
    );
    return { message: `Extra hours ${decision.toLowerCase()}. The advisor has been notified.`, status: decision };
  });
}

async function addReviewStatus(rows) {
  const notices = rows.map(row => row.toObject ? row.toObject() : row);
  const actionable = notices.filter(row => row.planHours?.plan);
  if (!actionable.length) return notices;
  const plans = await Plan.find({ _id: { $in: actionable.map(row => row.planHours.plan) } }).select('status terms hoursReviews').lean();
  for (const notice of actionable) {
    const plan = plans.find(row => String(row._id) === String(notice.planHours.plan));
    const review = plan?.hoursReviews?.find(row => String(row._id) === String(notice.planHours.review));
    const entry = plan?.terms.find(row => String(row.term) === String(review?.term));
    notice.planHours.status = review?.status || 'Unavailable';
    if (review?.status === 'Pending' && (!editable.includes(plan.status) || !entry || !sameCourses(entry.courses, review.courses))) notice.planHours.status = 'Outdated';
  }
  return notices;
}

module.exports = { notifyCoordinator, decide, addReviewStatus };
