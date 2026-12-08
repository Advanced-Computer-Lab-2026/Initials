const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const router = require('../routes/jtaRoutes');
const Instructor = require('../models/Instructor');
const Term = require('../models/Term');
const Student = require('../models/Student');
const CourseOffering = require('../models/CourseOffering');
const JTAOffer = require('../models/JTAOffer');
const Notification = require('../models/Notification');
const User = require('../models/User');
const { Slot } = require('../models/Slot');
const { labAvailability, finalizeExpiredOffer } = require('../services/jtaRecruitment');

const newId = () => new mongoose.Types.ObjectId();
function leanQuery(value) {
  const query = { select: () => query, populate: () => query, session: () => query, lean: async () => value, exec: async () => value };
  return query;
}

async function request(method, path, req) {
  const layer = router.stack.find(item => item.route?.path === path && item.route.methods[method]);
  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; },
  };
  let authorized = false;
  layer.route.stack[0].handle(req, res, () => { authorized = true; });
  if (authorized) await layer.route.stack.at(-1).handle(req, res, error => { throw error; });
  return res;
}

function assignedStaff(t, slots) {
  const instructorId = newId();
  const offering = { _id: newId(), course: newId(), slots, term: newId(), instructors: [instructorId] };
  t.mock.method(Instructor, 'findOne', () => leanQuery({ _id: instructorId }));
  t.mock.method(CourseOffering, 'findById', () => leanQuery(offering));
  t.mock.method(Term, 'findOne', () => leanQuery({ _id: offering.term }));
  return offering;
}

test('publishing includes all existing labs, validates both deadlines and allows one offer per current course', async t => {
  const [lab, secondLab, lecture] = [newId(), newId(), newId()];
  const offering = assignedStaff(t, [lab, secondLab, lecture]);
  t.mock.method(Slot, 'find', filter => {
    assert.equal(filter.type, 'lab');
    assert.deepEqual(filter._id.$in, offering.slots);
    return leanQuery([{ _id: lab }, { _id: secondLab }]);
  });
  let published;
  t.mock.method(JTAOffer, 'exists', async () => published);
  t.mock.method(JTAOffer, 'init', async () => {});
  const create = t.mock.method(JTAOffer, 'create', async data => {
    published = { ...data, _id: newId(), applications: [], labs: data.labs.map(value => ({ slot: { _id: value.slot } })) };
    return published;
  });
  t.mock.method(JTAOffer, 'findById', () => leanQuery(published));
  const deadline = new Date(Date.now() + 60_000).toISOString();
  const reviewDeadline = new Date(Date.now() + 120_000).toISOString();
  const req = {
    user: { _id: newId(), role: 'dr', email: 'instructor@example.com' },
    body: { courseOfferingId: offering._id, deadline },
  };
  assert.equal((await request('post', '/offers', req)).statusCode, 400);
  req.body.reviewDeadline = deadline;
  assert.equal((await request('post', '/offers', req)).statusCode, 400);
  req.body.reviewDeadline = reviewDeadline;
  const current = offering.term;
  Term.findOne.mock.mockImplementation(() => leanQuery({ _id: newId() }));
  assert.equal((await request('post', '/offers', req)).statusCode, 409);
  Term.findOne.mock.mockImplementation(() => leanQuery({ _id: current }));
  const result = await request('post', '/offers', req);
  assert.equal(result.statusCode, 201);
  assert.deepEqual(result.body.offer.labs.map(value => value._id), [lab, secondLab]);
  assert.equal((await request('post', '/offers', req)).statusCode, 409);
  offering.instructors = [newId()];
  assert.equal((await request('post', '/offers', req)).statusCode, 403);
  assert.equal(create.mock.callCount(), 1);
});

test('an application cannot include an unoffered lab, duplicate submission, or expired offer', async t => {
  const [lab, student, otherLab] = [newId(), newId(), newId()];
  const offer = new JTAOffer({
    courseOffering: newId(), createdBy: newId(), labs: [{ slot: lab }],
    deadline: new Date(Date.now() + 60_000),
    reviewDeadline: new Date(Date.now() + 120_000),
    applications: [{ student, selectedLabSlotIds: [lab] }],
  });
  t.mock.method(JTAOffer, 'findById', async () => offer);
  const apply = (id, slotId) => request('post', '/offers/:id/applications', {
    user: { _id: id, role: 'student' }, params: { id: offer._id }, body: { selectedLabSlotIds: [slotId], previousGrade: 'A+' },
  });
  assert.equal((await apply(newId(), otherLab)).statusCode, 400);
  assert.equal((await apply(student, lab)).statusCode, 409);
  offer.deadline = new Date(Date.now() - 1000);
  assert.equal((await apply(newId(), lab)).statusCode, 409);
});

test('the last vacancy rejects remaining requests for that lab and preserves requests for other labs', async t => {
  const [lab, otherLab] = [newId(), newId()];
  const offering = assignedStaff(t, [lab, otherLab]);
  let saved = new JTAOffer({
    courseOffering: offering._id, createdBy: newId(), labs: [{ slot: lab, vacancies: 1 }, { slot: otherLab, vacancies: 1 }],
    deadline: new Date(Date.now() + 60_000),
    reviewDeadline: new Date(Date.now() + 120_000),
    applications: [
      { student: newId(), selectedLabSlotIds: [lab] },
      { student: newId(), selectedLabSlotIds: [lab, otherLab] },
      { student: newId(), selectedLabSlotIds: [lab] },
    ],
  }).toObject();
  saved.__v = 0;
  t.mock.method(JTAOffer, 'findOne', () => leanQuery(saved));
  t.mock.method(JTAOffer, 'findById', () => ({
    session: async () => JTAOffer.hydrate(saved),
    select: () => ({ lean: async () => saved }),
  }));
  let transaction = Promise.resolve();
  t.mock.method(mongoose, 'startSession', async () => ({
    withTransaction(callback) {
      const next = transaction.then(callback);
      transaction = next.catch(() => {});
      return next;
    },
    async endSession() {},
  }));
  t.mock.method(Student, 'updateOne', async () => ({ matchedCount: 1 }));
  t.mock.method(CourseOffering, 'distinct', () => ({ session: async () => [offering._id] }));
  t.mock.method(JTAOffer, 'find', () => leanQuery([]));
  t.mock.method(Slot, 'updateOne', async () => ({ matchedCount: 1 }));
  t.mock.method(JTAOffer.collection, 'updateOne', async (filter, update) => {
    if (filter.__v !== saved.__v) return { matchedCount: 0 };
    const next = JTAOffer.hydrate(saved);
    for (const [path, value] of Object.entries(update.$set ?? {})) next.set(path, value);
    for (const [path, operation] of Object.entries(update.$push ?? {})) {
      next.get(path).push(...(operation.$each ?? [operation]));
    }
    saved = next.toObject();
    saved.__v += update.$inc?.__v ?? 0;
    return { matchedCount: 1 };
  });
  t.mock.method(JTAOffer, 'updateOne', async () => ({}));
  const notify = t.mock.method(Notification, 'updateOne', async () => ({}));
  const scheduledLab = { _id: lab, instructor: offering.instructors[0], day: 'Monday', startTime: '09:00', endTime: '10:30', room: 'C1' };
  let assignedLabs = [];
  t.mock.method(Slot, 'find', filter => leanQuery(filter.type ? [scheduledLab] : assignedLabs));
  const decide = row => request('patch', '/applications/:id', {
    user: { _id: newId(), email: 'ta@example.com', role: 'ta' }, params: { id: row._id },
    body: { status: 'accepted', acceptedLabSlotIds: [lab] },
  });
  const premature = await decide(saved.applications[0]);
  assert.equal(premature.statusCode, 409);
  assert.match(premature.body.message, /after the application deadline/);
  saved.deadline = new Date(Date.now() - 2000);
  saved.reviewDeadline = new Date(Date.now() - 1000);
  const late = await decide(saved.applications[0]);
  assert.equal(late.statusCode, 409);
  assert.match(late.body.message, /decision deadline has passed/);
  saved.reviewDeadline = new Date(Date.now() + 60_000);
  scheduledLab.instructor = newId();
  assert.equal((await decide(saved.applications[0])).statusCode, 403);
  scheduledLab.instructor = offering.instructors[0];
  assignedLabs = [{ day: 'Monday', startTime: '10:00', endTime: '11:00' }];
  const blocked = await decide(saved.applications[0]);
  assert.equal(blocked.statusCode, 409);
  assert.match(blocked.body.message, /overlaps/);
  assignedLabs = [{ day: 'Monday', startTime: '10:30', endTime: '11:00' }];
  const results = await Promise.all(saved.applications.slice(0, 2).map(decide));
  assert.deepEqual(results.map(res => res.statusCode).sort(), [200, 409]);
  assert.equal(saved.applications.filter(row => row.status === 'accepted').length, 1);
  assert.equal(saved.applications[1].status, 'pending');
  assert.deepEqual(saved.applications[1].rejectedLabSlotIds.map(String), [String(lab)]);
  assert.equal(saved.applications[2].status, 'rejected');
  assert.equal(labAvailability(saved).get(String(lab)).remaining, 0);
  assert.equal(notify.mock.callCount(), 3);
  const notifications = notify.mock.calls.map(call => call.arguments[1].$setOnInsert);
  const acceptedNotification = notifications.find(entry => /accepted/.test(entry.title));
  assert.equal(notifications.filter(entry => /No JTA places remain/.test(entry.message)).length, 2);
  assert.match(acceptedNotification.message, /Monday.*C1/);
  assert.equal(acceptedNotification.link, '/student/jta?view=applications');
  assert.equal(acceptedNotification.isRead, false);
});

test('TAs cannot publish and instructors cannot review or decide applications', async () => {
  assert.equal((await request('post', '/offers', { user: { role: 'ta' } })).statusCode, 403);
  assert.equal((await request('get', '/offers/:id/applications', { user: { role: 'dr' } })).statusCode, 403);
  assert.equal((await request('patch', '/applications/:id', { user: { role: 'dr' } })).statusCode, 403);
});

test('new applications notify only the TA teaching the requested lab', async t => {
  const [lab, studentId, taId, publisherId] = [newId(), newId(), newId(), newId()];
  const offering = assignedStaff(t, [lab]);
  const offer = JTAOffer.hydrate(new JTAOffer({
    courseOffering: offering._id, createdBy: publisherId, labs: [{ slot: lab }],
    deadline: new Date(Date.now() + 60_000),
    reviewDeadline: new Date(Date.now() + 120_000),
  }).toObject());
  t.mock.method(JTAOffer, 'findById', async () => offer);
  t.mock.method(offer, 'save', async () => offer);
  t.mock.method(JTAOffer, 'updateOne', async () => ({}));
  offering.instructors.push(newId());
  t.mock.method(Slot, 'find', () => leanQuery([{ _id: lab, instructor: offering.instructors[0] }]));
  t.mock.method(Instructor, 'find', filter => {
    assert.deepEqual(filter, { _id: { $in: [offering.instructors[0]] }, staffType: 'ta' });
    return leanQuery([{ _id: offering.instructors[0], email: 'ta@example.com' }]);
  });
  t.mock.method(User, 'distinct', async (field, filter) => {
    assert.equal(field, '_id');
    assert.deepEqual(filter, { email: { $in: ['ta@example.com'] }, role: 'ta', isActive: true });
    return [taId];
  });
  const notify = t.mock.method(Notification, 'updateOne', async () => ({}));
  const incomplete = await request('post', '/offers/:id/applications', {
    user: { _id: studentId, role: 'student', fullName: 'Student Name' },
    params: { id: offer._id },
    body: { selectedLabSlotIds: [lab], previousExperience: { course: 'CSEN 202' } },
  });
  assert.equal(incomplete.statusCode, 400);
  const response = await request('post', '/offers/:id/applications', {
    user: { _id: studentId, role: 'student', fullName: 'Student Name' },
    params: { id: offer._id },
    body: { selectedLabSlotIds: [lab], previousExperience: { course: ' CSEN 202 ', supervisor: ' Dina Sherif ' } },
  });
  assert.equal(response.statusCode, 201);
  assert.equal(offer.applications[0].previousExperience.course, 'CSEN 202');
  assert.equal(response.body.application.previousExperience.supervisor, 'Dina Sherif');
  assert.equal(notify.mock.callCount(), 1);
  assert.equal(String(notify.mock.calls[0].arguments[0].recipient), String(taId));
  assert.equal(notify.mock.calls[0].arguments[1].$setOnInsert.link, '/teaching/jta?offer=' + offer._id);
});

test('the decision deadline rejects only pending lab requests and sends one notice per affected student', async t => {
  const [lab, secondLab] = [newId(), newId()];
  const offer = JTAOffer.hydrate(new JTAOffer({
    courseOffering: newId(), createdBy: newId(), labs: [{ slot: lab }, { slot: secondLab }],
    deadline: new Date(Date.now() - 20_000), reviewDeadline: new Date(Date.now() - 10_000),
    applications: [
      { student: newId(), selectedLabSlotIds: [lab, secondLab], acceptedLabSlotIds: [lab] },
      { student: newId(), selectedLabSlotIds: [lab] },
      { student: newId(), selectedLabSlotIds: [lab], acceptedLabSlotIds: [lab], status: 'accepted' },
    ],
  }).toObject());
  t.mock.method(JTAOffer, 'findById', async () => offer);
  const save = t.mock.method(offer, 'save', async () => offer);
  t.mock.method(JTAOffer, 'updateOne', async () => ({}));
  const notify = t.mock.method(Notification, 'updateOne', async () => ({}));

  await finalizeExpiredOffer(offer._id);
  assert.deepEqual(offer.applications.map(row => row.status), ['accepted', 'rejected', 'accepted']);
  assert.deepEqual(offer.applications[0].rejectedLabSlotIds.map(String), [String(secondLab)]);
  assert.deepEqual(offer.applications[0].acceptedLabSlotIds.map(String), [String(lab)]);
  assert.equal(notify.mock.callCount(), 2);
  assert.ok(offer.reviewFinalizedAt);
  const savedCount = save.mock.callCount();
  offer.$__reset();
  await finalizeExpiredOffer(offer._id);
  assert.equal(save.mock.callCount(), savedCount);
});
