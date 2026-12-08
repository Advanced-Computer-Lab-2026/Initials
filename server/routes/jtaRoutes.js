const router = require('express').Router();
const { isObjectIdOrHexString, Types } = require('mongoose');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');
const Instructor = require('../models/Instructor');
const Student = require('../models/Student');
const User = require('../models/User');
const CourseOffering = require('../models/CourseOffering');
const Term = require('../models/Term');
const CourseResult = require('../models/CourseResult');
const JTAOffer = require('../models/JTAOffer');
const { Slot } = require('../models/Slot');
const { assertJTA, sameId, labsOverlap, rejectedSlots, pendingSlots, labAvailability, editOffer, decideOffer } = require('../services/jtaRecruitment');

const instructorOnly = authorizeRoles('dr');
const taOnly = authorizeRoles('ta');
const studentOnly = authorizeRoles('student');
const offerRoles = authorizeRoles('dr', 'ta', 'student');
const labFields = 'day startTime endTime room groupNumber instructor';
const offeringFields = {
  path: 'courseOffering', select: 'course term',
  populate: [{ path: 'course', select: 'courseCode name' }, { path: 'term', select: 'season academicYear' }],
};

function handler(action) {
  return async (req, res, next) => {
    try {
      await action(req, res);
    } catch (error) {
      if (!error.jtaStatus) return next(error);
      return res.status(error.jtaStatus).json({ message: error.message });
    }
  };
}

function objectId(value) {
  assertJTA(isObjectIdOrHexString(value), 400, 'Invalid identifier.');
  return new Types.ObjectId(value);
}

function futureDeadline(value, label) {
  const deadline = new Date(value);
  assertJTA(typeof value === 'string' && /(?:Z|[+-]\d{2}:\d{2})$/i.test(value)
    && deadline > new Date(), 400, 'Enter a future ' + label + ' with a time zone.');
  return deadline;
}

function slotIds(values) {
  assertJTA(Array.isArray(values) && values.length > 0, 400, 'Choose at least one lab slot.');
  const ids = values.map(objectId);
  assertJTA(new Set(ids.map(String)).size === ids.length, 400, 'Each lab slot can be selected once.');
  return ids;
}

function previousExperience(input) {
  if (input == null) return undefined;
  const course = typeof input.course === 'string' ? input.course.trim() : '';
  const supervisor = typeof input.supervisor === 'string' ? input.supervisor.trim() : '';
  assertJTA(course.length && course.length <= 120 && supervisor.length && supervisor.length <= 120,
    400, 'Enter the previous course and supervisor name, up to 120 characters each.');
  return { course, supervisor };
}

async function teachingEntry(user) {
  return Instructor.findOne({ email: user.email, staffType: user.role }).select('_id').lean();
}

async function requireOffering(offeringId, user) {
  const offering = await CourseOffering.findById(offeringId).select('course term slots instructors').lean();
  assertJTA(offering, 404, 'Course offering not found.');
  if (user) {
    const entry = await teachingEntry(user);
    assertJTA(entry && offering.instructors.some(id => sameId(id, entry._id)), 403, 'You must teach this offering.');
  }
  return offering;
}

const currentTermId = async () => (await Term.findOne({ isCurrent: true }).select('_id').lean())?._id;

async function requireCurrentOffering(offering) {
  assertJTA(sameId(offering.term, await currentTermId()) && offering.term, 409,
    'JTA recruitment is only available for the current semester.');
}

function assignedLabTAs(offering, labs) {
  const assigned = new Set(offering.instructors.map(String));
  const ids = labs.map(lab => lab.instructor).filter(id => id && assigned.has(String(id)));
  return Instructor.find({ _id: { $in: ids }, staffType: 'ta' }).select('email').lean();
}

function scopeOfferToTA(offer, entry) {
  return { ...offer, labs: offer.labs.filter(lab => lab.slot && sameId(lab.slot.instructor, entry?._id)) };
}

function labsFor(offering, ids = offering.slots) {
  const assigned = new Set(offering.slots.map(String));
  return Slot.find({ _id: { $in: ids.filter(id => assigned.has(String(id))) }, type: 'lab' })
    .select(labFields).lean();
}

function applicationView(application, labIds = application.selectedLabSlotIds.map(String)) {
  const visible = ids => ids.filter(id => labIds.includes(String(id)));
  const selectedLabSlotIds = visible(application.selectedLabSlotIds);
  const acceptedLabSlotIds = visible(application.acceptedLabSlotIds);
  const rejectedLabSlotIds = visible(rejectedSlots(application));
  const pendingLabSlotIds = visible(pendingSlots(application));
  return {
    id: application._id,
    selectedLabSlotIds, acceptedLabSlotIds, rejectedLabSlotIds, pendingLabSlotIds,
    status: pendingLabSlotIds.length ? 'pending' : acceptedLabSlotIds.length ? 'accepted' : 'rejected',
    createdAt: application.createdAt,
    decidedAt: application.decidedAt,
    previousExperience: application.previousExperience,
  };
}

const decisionLink = '/student/jta?view=applications';
const labSchedule = lab => lab.day + ' ' + lab.startTime + ' to ' + lab.endTime + ', ' + lab.room;

function rejectPendingForFilledLabs(offer, labs) {
  const filled = new Map(labs.map(lab => [String(lab._id), lab]));
  if (!filled.size) return;
  for (const row of offer.applications) {
    const rejected = applicationView(row).pendingLabSlotIds.filter(id => filled.has(String(id)));
    if (!rejected.length) continue;
    row.rejectedLabSlotIds.push(...rejected);
    row.status = applicationView(row).status;
    row.decidedAt = new Date();
    const schedules = rejected.map(id => labSchedule(filled.get(String(id))));
    offer.pendingNotifications.push({
      recipient: row.student, title: 'JTA lab request rejected',
      message: 'No JTA places remain for ' + schedules.join('; ') + '.',
      link: decisionLink,
    });
  }
}

function closeGloballyFilledLabs(offer, ids) {
  for (const lab of offer.labs) {
    if (ids.has(String(lab.slot))) lab.filledAcrossOffers = true;
  }
}

function offerView(offer) {
  const availability = labAvailability(offer);
  const labs = offer.labs.filter(lab => lab.slot).map(({ slot: { _id, day, startTime, endTime, room, groupNumber } }) => ({
    _id, day, startTime, endTime, room, groupNumber,
    isFull: availability.get(String(_id)).remaining === 0,
  }));
  const now = new Date();
  const canReview = Boolean(offer.deadline && offer.deadline <= now && offer.reviewDeadline > now && !offer.reviewFinalizedAt);
  const status = !offer.deadline || !offer.reviewDeadline ? 'draft'
    : offer.reviewDeadline <= now || offer.reviewFinalizedAt ? 'closed' : canReview ? 'review'
    : labs.some(lab => !lab.isFull) ? 'open' : 'filled';
  return {
    id: offer._id, courseOffering: offer.courseOffering, deadline: offer.deadline ?? null,
    reviewDeadline: offer.reviewDeadline ?? null, status, labs, canReview,
  };
}

const withOfferDetails = query => query.populate(offeringFields).populate('labs.slot', labFields).lean();

async function profilesFor(students, course) {
  const [accounts, results] = await Promise.all([
    Student.find({ _id: { $in: students } }).select('fullName studentId email').lean(),
    CourseResult.find({ student: { $in: students }, course, finalGrade: { $exists: true, $ne: null } })
      .select('student term attemptNumber examType finalGrade updatedAt')
      .populate('term', 'termStart').lean(),
  ]);
  const examOrder = { regular: 0, 'first-makeup': 1, 'second-makeup': 2 };
  results.sort((a, b) => (b.term?.termStart || 0) - (a.term?.termStart || 0)
    || b.attemptNumber - a.attemptNumber || examOrder[b.examType] - examOrder[a.examType]
    || b.updatedAt - a.updatedAt);
  const grades = new Map();
  for (const result of results) {
    if (!grades.has(String(result.student))) grades.set(String(result.student), result.finalGrade);
  }
  return new Map(accounts.map(account => [String(account._id), {
    fullName: account.fullName, studentId: account.studentId, email: account.email,
    previousGrade: grades.get(String(account._id)) ?? null,
  }]));
}

router.use(protect);

router.get('/course-offerings/:id/labs', instructorOnly, handler(async (req, res) => {
  const offering = await requireOffering(objectId(req.params.id), req.user);
  await requireCurrentOffering(offering);
  const labs = await labsFor(offering);
  const tas = new Set((await assignedLabTAs(offering, labs)).map(ta => String(ta._id)));
  res.json({ labs: labs.map(({ instructor, ...lab }) => ({ ...lab, canRecruit: tas.has(String(instructor)) })) });
}));

router.post('/offers', instructorOnly, handler(async (req, res) => {
  const { courseOfferingId, deadline, reviewDeadline } = req.body ?? {};
  const deadlineDate = futureDeadline(deadline, 'application deadline');
  const reviewDate = futureDeadline(reviewDeadline, 'TA decision deadline');
  assertJTA(reviewDate > deadlineDate, 400, 'The TA decision deadline must be after the application deadline.');
  const offering = await requireOffering(objectId(courseOfferingId), req.user);
  await requireCurrentOffering(offering);
  assertJTA(!await JTAOffer.exists({ courseOffering: offering._id }), 409, 'This course already has a JTA offer.');
  const labs = await labsFor(offering);
  assertJTA(labs.length, 409, 'This course has no scheduled lab slots.');
  await JTAOffer.init();
  let offer;
  try {
    offer = await JTAOffer.create({
      courseOffering: offering._id, createdBy: req.user._id, deadline: deadlineDate, reviewDeadline: reviewDate,
      labs: labs.map(lab => ({ slot: lab._id })),
    });
  } catch (error) {
    if (error.code !== 11000 || !error.keyPattern?.courseOffering) throw error;
    assertJTA(false, 409, 'This course already has a JTA offer.');
  }
  res.status(201).json({ offer: offerView(await withOfferDetails(JTAOffer.findById(offer._id))) });
}));

router.get('/offers', offerRoles, handler(async (req, res) => {
  const filter = {};
  const term = await currentTermId();
  if (!term) return res.json({ offers: [] });
  let entry;
  if (req.user.role !== 'student') {
    entry = await teachingEntry(req.user);
    const ids = entry ? await CourseOffering.distinct('_id', { instructors: entry._id, term }) : [];
    filter.courseOffering = { $in: ids };
  } else {
    filter.courseOffering = { $in: await CourseOffering.distinct('_id', { term }) };
    filter.deadline = { $gt: new Date() };
  }
  const rows = await withOfferDetails(JTAOffer.find(filter).sort({ createdAt: -1 }));
  const offers = rows.filter(offer => offer.courseOffering)
    .map(offer => req.user.role === 'ta' ? scopeOfferToTA(offer, entry) : offer)
    .filter(offer => offer.labs.length).map(offerView);
  res.json({ offers: req.user.role === 'student' ? offers.filter(offer => offer.status === 'open') : offers });
}));

router.get('/applications/mine', studentOnly, handler(async (req, res) => {
  const rows = await withOfferDetails(JTAOffer.find({ 'applications.student': req.user._id }).sort({ createdAt: -1 }));
  res.json({ applications: rows.flatMap(offer => offer.applications
    .filter(application => sameId(application.student, req.user._id))
    .map(application => ({ ...applicationView(application), offer: offerView(offer) }))) });
}));

router.get('/offers/:id', offerRoles, handler(async (req, res) => {
  const offer = await withOfferDetails(JTAOffer.findById(objectId(req.params.id)));
  assertJTA(offer?.courseOffering, 404, 'JTA offer not found.');
  if (req.user.role !== 'student') {
    await requireCurrentOffering(await requireOffering(offer.courseOffering._id, req.user));
    const visible = req.user.role === 'ta' ? scopeOfferToTA(offer, await teachingEntry(req.user)) : offer;
    assertJTA(visible.labs.length, 403, 'No labs in this offer are assigned to you.');
    return res.json({ offer: offerView(visible) });
  }
  const view = offerView(offer);
  const application = offer.applications.find(row => sameId(row.student, req.user._id));
  assertJTA(application || (view.status === 'open' && sameId(offer.courseOffering.term?._id, await currentTermId())),
    404, 'JTA offer is no longer open.');
  const identities = await profilesFor([req.user._id], offer.courseOffering.course?._id);
  res.json({ offer: view, profile: identities.get(String(req.user._id)), application: application ? applicationView(application) : null });
}));

router.post('/offers/:id/applications', studentOnly, handler(async (req, res) => {
  const selected = slotIds(req.body?.selectedLabSlotIds);
  const experience = previousExperience(req.body?.previousExperience);
  const application = await editOffer(objectId(req.params.id), async offer => {
    assertJTA(!offer.applications.some(row => sameId(row.student, req.user._id)), 409, 'You already applied to this offer.');
    const availability = labAvailability(offer);
    assertJTA(selected.every(id => availability.has(String(id))), 400, 'Choose lab slots from this offer.');
    assertJTA(selected.every(id => availability.get(String(id)).remaining !== 0), 409, 'A selected lab has no vacancies left.');
    const offering = await requireOffering(offer.courseOffering);
    await requireCurrentOffering(offering);
    const requestedLabs = await labsFor(offering, selected);
    assertJTA(requestedLabs.length === selected.length, 409, 'A selected lab is no longer scheduled.');
    const tas = await assignedLabTAs(offering, requestedLabs);
    const row = offer.applications.create({
      student: req.user._id, selectedLabSlotIds: selected, previousExperience: experience,
    });
    offer.applications.push(row);
    const taEmails = tas.map(ta => ta.email);
    const taIds = await User.distinct('_id', { email: { $in: taEmails }, role: 'ta', isActive: true });
    for (const recipient of taIds) {
      offer.pendingNotifications.push({
        recipient, title: 'New JTA application',
        message: req.user.fullName + ' applied for a JTA offer in one of your courses.',
        link: '/teaching/jta?offer=' + offer._id,
      });
    }
    return applicationView(row);
  }, { applying: true });
  res.status(201).json({ application });
}));

router.get('/offers/:id/applications', taOnly, handler(async (req, res) => {
  const offer = await withOfferDetails(JTAOffer.findById(objectId(req.params.id)));
  assertJTA(offer?.courseOffering, 404, 'JTA offer not found.');
  await requireCurrentOffering(await requireOffering(offer.courseOffering._id, req.user));
  const visible = scopeOfferToTA(offer, await teachingEntry(req.user));
  assertJTA(visible.labs.length, 403, 'No labs in this offer are assigned to you.');
  const labIds = visible.labs.map(lab => String(lab.slot._id));
  const rows = offer.applications.filter(row => row.selectedLabSlotIds.some(id => labIds.includes(String(id))));
  const profiles = await profilesFor(rows.map(row => row.student), offer.courseOffering.course?._id);
  res.json({
    offer: offerView(visible),
    applications: rows.map(row => ({
      ...applicationView(row, labIds), applicant: profiles.get(String(row.student)) ?? null,
    })),
  });
}));

router.patch('/applications/:id', taOnly, handler(async (req, res) => {
  const id = objectId(req.params.id);
  const { status, labSlotIds, acceptedLabSlotIds } = req.body ?? {};
  assertJTA(status === 'accepted' || status === 'rejected', 400, 'Choose accepted or rejected.');
  const selected = slotIds(labSlotIds ?? acceptedLabSlotIds);
  const existing = await JTAOffer.findOne({ 'applications._id': id }).select('_id courseOffering').lean();
  assertJTA(existing, 404, 'JTA application not found.');
  const offering = await requireOffering(existing.courseOffering, req.user);
  await requireCurrentOffering(offering);
  const ta = await teachingEntry(req.user);
  const labs = await labsFor(offering, selected);
  assertJTA(ta && labs.length === selected.length && labs.every(lab => sameId(lab.instructor, ta._id)),
    403, 'You can only decide applications for labs you teach.');
  const result = await decideOffer(existing._id, async (offer, session) => {
    const row = offer.applications.id(id);
    assertJTA(row, 404, 'JTA application not found.');
    const pending = applicationView(row).pendingLabSlotIds.map(String);
    assertJTA(selected.every(slot => pending.includes(String(slot))), 409,
      'Choose labs with a pending request for this student.');
    if (status === 'accepted') {
      const availability = labAvailability(offer);
      assertJTA(selected.every(slot => availability.has(String(slot)) && availability.get(String(slot)).remaining > 0),
        409, 'A selected lab has no vacancies left.');

      // Write the same student and lab records before checking assignments across offers.
      // Concurrent decisions retry against the updated schedule and vacancy counts.
      const student = await Student.updateOne({ _id: row.student, isActive: true },
        { $inc: { jtaAssignmentVersion: 1 } }, { session });
      assertJTA(student.matchedCount === 1, 409, 'The applicant no longer has an active student account.');
      const currentOfferings = await CourseOffering.distinct('_id', { term: offering.term }).session(session);
      const assignedOffers = await JTAOffer.find({
        courseOffering: { $in: currentOfferings },
        'applications.student': row.student,
      }).select('applications').session(session).lean();
      const assignedIds = assignedOffers.flatMap(item => item.applications
        .filter(application => sameId(application.student, row.student))
        .flatMap(application => application.acceptedLabSlotIds));
      const assignedLabs = await Slot.find({ _id: { $in: assignedIds } }).select(labFields).session(session).lean();
      const schedulesClash = labs.some((lab, index) =>
        [...assignedLabs, ...labs.slice(0, index)].some(other => labsOverlap(lab, other)));
      assertJTA(!schedulesClash, 409, 'A selected lab overlaps another JTA assignment for this student.');

      for (const labId of [...selected].sort((a, b) => String(a).localeCompare(String(b)))) {
        const locked = await Slot.updateOne({ _id: labId, instructor: ta._id }, { $inc: { jtaAssignmentVersion: 1 } }, { session });
        assertJTA(locked.matchedCount === 1, 409, 'A selected lab is no longer assigned to you.');
      }
      const overlappingOffers = await JTAOffer.find({
        _id: { $ne: offer._id }, 'labs.slot': { $in: selected },
      }).session(session).exec();
      const globallyFilled = [];
      for (const labId of selected) {
        const otherFilled = overlappingOffers.flatMap(item => item.applications)
          .filter(application => application.acceptedLabSlotIds.some(slot => sameId(slot, labId))).length;
        const totalFilled = otherFilled + availability.get(String(labId)).filled;
        assertJTA(totalFilled < 2, 409,
          'A selected lab already has two JTA assignments.');
        if (totalFilled + 1 === 2) globallyFilled.push(labs.find(lab => sameId(lab._id, labId)));
      }
      row.acceptedLabSlotIds.push(...selected);
      const fullLabIds = new Set(globallyFilled.map(lab => String(lab._id)));
      closeGloballyFilledLabs(offer, fullLabIds);
      rejectPendingForFilledLabs(offer, labs.filter(lab =>
        fullLabIds.has(String(lab._id)) || availability.get(String(lab._id)).remaining === 1));
      if (globallyFilled.length) {
        for (const related of overlappingOffers) {
          closeGloballyFilledLabs(related, fullLabIds);
          rejectPendingForFilledLabs(related, globallyFilled);
          if (related.isModified()) await related.save({ session });
        }
      }
    } else {
      row.rejectedLabSlotIds.push(...selected);
    }
    row.status = applicationView(row).status;
    row.decidedBy = req.user._id;
    row.decidedAt = new Date();
    const labText = labs.map(labSchedule).join('; ');
    offer.pendingNotifications.push({
      recipient: row.student, title: 'JTA lab request ' + status,
      message: status === 'accepted' ? 'You were selected for ' + labText + '.' : 'Your request for ' + labText + ' was rejected.',
      link: decisionLink,
    });
    return applicationView(row, selected.map(String));
  });
  res.json({ application: result });
}));

module.exports = router;
