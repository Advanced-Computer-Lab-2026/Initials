const router = require('express').Router();
const { isObjectIdOrHexString, Types } = require('mongoose');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');
const Instructor = require('../models/Instructor');
const Student = require('../models/Student');
const User = require('../models/User');
const CourseOffering = require('../models/CourseOffering');
const CourseResult = require('../models/CourseResult');
const JTAOffer = require('../models/JTAOffer');
const { Slot } = require('../models/Slot');
const { assertJTA, sameId, labAvailability, editOffer } = require('../services/jtaRecruitment');

const instructorOnly = authorizeRoles('dr');
const taOnly = authorizeRoles('ta');
const studentOnly = authorizeRoles('student');
const offerRoles = authorizeRoles('dr', 'ta', 'student');
const labFields = 'day startTime endTime room groupNumber';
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

function slotIds(values, { allowEmpty = false } = {}) {
  assertJTA(Array.isArray(values) && (allowEmpty || values.length > 0), 400, 'Choose at least one lab slot.');
  const ids = values.map(objectId);
  assertJTA(new Set(ids.map(String)).size === ids.length, 400, 'Each lab slot can be selected once.');
  return ids;
}

async function teachingEntry(user) {
  return Instructor.findOne({ email: user.email, staffType: user.role }).select('_id').lean();
}

async function requireOffering(offeringId, user) {
  const offering = await CourseOffering.findById(offeringId).select('course slots instructors').lean();
  assertJTA(offering, 404, 'Course offering not found.');
  if (user) {
    const entry = await teachingEntry(user);
    assertJTA(entry && offering.instructors.some(id => sameId(id, entry._id)), 403, 'You must teach this offering.');
  }
  return offering;
}

function labsFor(offering, ids = offering.slots) {
  const assigned = new Set(offering.slots.map(String));
  return Slot.find({ _id: { $in: ids.filter(id => assigned.has(String(id))) }, type: 'lab' })
    .select(labFields).lean();
}

function applicationView(application) {
  return {
    id: application._id,
    selectedLabSlotIds: application.selectedLabSlotIds,
    acceptedLabSlotIds: application.acceptedLabSlotIds,
    status: application.status,
    createdAt: application.createdAt,
    decidedAt: application.decidedAt,
  };
}

function offerView(offer) {
  const availability = labAvailability(offer);
  const labs = offer.labs.filter(lab => lab.slot).map(lab => ({
    ...lab.slot,
    ...availability.get(String(lab.slot._id)),
  }));
  const status = offer.deadline && offer.deadline <= new Date() ? 'closed'
    : labs.some(lab => lab.remaining !== 0) ? 'open' : 'filled';
  return { id: offer._id, courseOffering: offer.courseOffering, deadline: offer.deadline ?? null, status, labs };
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
  res.json({ labs: await labsFor(offering) });
}));

router.post('/offers', instructorOnly, handler(async (req, res) => {
  const { courseOfferingId, labs, deadline } = req.body ?? {};
  const ids = slotIds(Array.isArray(labs) ? labs.map(lab => lab?.slotId) : null);
  for (const lab of labs) {
    assertJTA(lab.vacancies == null || (Number.isSafeInteger(lab.vacancies) && lab.vacancies > 0),
      400, 'Vacancies must be a positive whole number.');
  }
  const deadlineDate = deadline == null ? undefined : new Date(deadline);
  assertJTA(deadline == null || (typeof deadline === 'string' && /(?:Z|[+-]\d{2}:\d{2})$/i.test(deadline)
    && deadlineDate > new Date()), 400, 'Enter a future deadline with a time zone.');
  const offering = await requireOffering(objectId(courseOfferingId), req.user);
  const validLabs = await labsFor(offering, ids);
  assertJTA(validLabs.length === ids.length, 400, 'Every selected slot must be a lab in this offering.');
  const offer = await JTAOffer.create({
    courseOffering: offering._id, createdBy: req.user._id, deadline: deadlineDate,
    labs: labs.map((lab, index) => ({ slot: ids[index], vacancies: lab.vacancies ?? undefined })),
  });
  res.status(201).json({ offer: offerView(await withOfferDetails(JTAOffer.findById(offer._id))) });
}));

router.get('/offers', offerRoles, handler(async (req, res) => {
  const filter = {};
  if (req.user.role !== 'student') {
    const entry = await teachingEntry(req.user);
    const ids = entry ? await CourseOffering.distinct('_id', { instructors: entry._id }) : [];
    filter.courseOffering = { $in: ids };
  } else {
    filter.$or = [{ deadline: null }, { deadline: { $gt: new Date() } }];
  }
  const rows = await withOfferDetails(JTAOffer.find(filter).sort({ createdAt: -1 }));
  const offers = rows.filter(offer => offer.courseOffering).map(offerView);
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
  const view = offerView(offer);
  if (req.user.role !== 'student') {
    await requireOffering(offer.courseOffering._id, req.user);
    return res.json({ offer: view });
  }
  const application = offer.applications.find(row => sameId(row.student, req.user._id));
  assertJTA(view.status === 'open' || application, 404, 'JTA offer is no longer open.');
  const identities = await profilesFor([req.user._id], offer.courseOffering.course?._id);
  res.json({ offer: view, profile: identities.get(String(req.user._id)), application: application ? applicationView(application) : null });
}));

router.post('/offers/:id/applications', studentOnly, handler(async (req, res) => {
  const selected = slotIds(req.body?.selectedLabSlotIds);
  const application = await editOffer(objectId(req.params.id), async offer => {
    assertJTA(!offer.applications.some(row => sameId(row.student, req.user._id)), 409, 'You already applied to this offer.');
    const availability = labAvailability(offer);
    assertJTA(selected.every(id => availability.has(String(id))), 400, 'Choose lab slots from this offer.');
    assertJTA(selected.every(id => availability.get(String(id)).remaining !== 0), 409, 'A selected lab has no vacancies left.');
    const offering = await requireOffering(offer.courseOffering);
    assertJTA((await labsFor(offering, selected)).length === selected.length, 409, 'A selected lab is no longer scheduled.');
    const row = offer.applications.create({ student: req.user._id, selectedLabSlotIds: selected });
    offer.applications.push(row);
    const taEmails = await Instructor.distinct('email', { _id: { $in: offering.instructors }, staffType: 'ta' });
    const taIds = await User.distinct('_id', { email: { $in: taEmails }, role: 'ta', isActive: true });
    for (const recipient of taIds) {
      offer.pendingNotifications.push({
        recipient, title: 'New JTA application',
        message: req.user.fullName + ' applied for a JTA offer in one of your courses.',
      });
    }
    return applicationView(row);
  }, { applying: true });
  res.status(201).json({ application });
}));

router.get('/offers/:id/applications', taOnly, handler(async (req, res) => {
  const offer = await withOfferDetails(JTAOffer.findById(objectId(req.params.id)));
  assertJTA(offer?.courseOffering, 404, 'JTA offer not found.');
  await requireOffering(offer.courseOffering._id, req.user);
  const profiles = await profilesFor(offer.applications.map(row => row.student), offer.courseOffering.course?._id);
  res.json({
    offer: offerView(offer),
    applications: offer.applications.map(row => ({
      ...applicationView(row), applicant: profiles.get(String(row.student)) ?? null,
    })),
  });
}));

router.patch('/applications/:id', taOnly, handler(async (req, res) => {
  const id = objectId(req.params.id);
  const { status, acceptedLabSlotIds } = req.body ?? {};
  assertJTA(status === 'accepted' || status === 'rejected', 400, 'Choose accepted or rejected.');
  const accepted = slotIds(acceptedLabSlotIds ?? [], { allowEmpty: status === 'rejected' });
  assertJTA(status !== 'rejected' || accepted.length === 0, 400, 'A rejected application cannot assign lab slots.');
  const existing = await JTAOffer.findOne({ 'applications._id': id }).select('_id courseOffering').lean();
  assertJTA(existing, 404, 'JTA application not found.');
  const offering = await requireOffering(existing.courseOffering, req.user);
  const application = await editOffer(existing._id, async offer => {
    const row = offer.applications.id(id);
    assertJTA(row?.status === 'pending', 409, 'This application has already been decided.');
    const selected = new Set(row.selectedLabSlotIds.map(String));
    assertJTA(accepted.every(slot => selected.has(String(slot))), 400, 'Choose only labs the student applied for.');
    const availability = labAvailability(offer);
    assertJTA(accepted.every(slot => availability.has(String(slot)) && availability.get(String(slot)).remaining !== 0),
      409, 'A selected lab has no vacancies left.');
    const labs = accepted.length ? await labsFor(offering, accepted) : [];
    assertJTA(labs.length === accepted.length, 409, 'A selected lab is no longer scheduled.');
    row.status = status;
    row.acceptedLabSlotIds = accepted;
    row.decidedBy = req.user._id;
    row.decidedAt = new Date();
    const labText = labs.map(lab => lab.day + ' ' + lab.startTime + '–' + lab.endTime + ', ' + lab.room).join('; ');
    offer.pendingNotifications.push({
      recipient: row.student, title: 'JTA application ' + status,
      message: labText ? 'You were selected for ' + labText + '.' : 'Your JTA application was rejected.',
    });
    return applicationView(row);
  });
  res.json({ application });
}));

module.exports = router;
