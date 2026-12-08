const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const router = require('../routes/jtaRoutes');
const Instructor = require('../models/Instructor');
const CourseOffering = require('../models/CourseOffering');
const JTAOffer = require('../models/JTAOffer');
const Notification = require('../models/Notification');
const User = require('../models/User');
const { Slot } = require('../models/Slot');
const { labAvailability } = require('../services/jtaRecruitment');

const newId = () => new mongoose.Types.ObjectId();
const leanQuery = value => ({ select: () => ({ lean: async () => value }) });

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
  const offering = { _id: newId(), course: newId(), slots, instructors: [instructorId] };
  t.mock.method(Instructor, 'findOne', () => leanQuery({ _id: instructorId }));
  t.mock.method(CourseOffering, 'findById', () => leanQuery(offering));
  return offering;
}

test('publishing rejects lecture slots and staff outside the offering', async t => {
  const [lab, lecture] = [newId(), newId()];
  const offering = assignedStaff(t, [lab, lecture]);
  t.mock.method(Slot, 'find', filter => {
    assert.equal(filter.type, 'lab');
    return leanQuery([{ _id: lab }]);
  });
  const create = t.mock.method(JTAOffer, 'create', async () => assert.fail('Invalid offer was published.'));
  const req = {
    user: { _id: newId(), role: 'dr', email: 'instructor@example.com' },
    body: { courseOfferingId: offering._id, labs: [{ slotId: lab }, { slotId: lecture }] },
  };
  assert.equal((await request('post', '/offers', req)).statusCode, 400);
  offering.instructors = [newId()];
  assert.equal((await request('post', '/offers', req)).statusCode, 403);
  assert.equal(create.mock.callCount(), 0);
});

test('an application cannot include an unoffered lab, duplicate submission, or expired offer', async t => {
  const [lab, student, otherLab] = [newId(), newId(), newId()];
  const offer = new JTAOffer({
    courseOffering: newId(), createdBy: newId(), labs: [{ slot: lab }],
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

test('simultaneous staff decisions cannot both claim the last lab vacancy', async t => {
  const lab = newId();
  const offering = assignedStaff(t, [lab]);
  let saved = new JTAOffer({
    courseOffering: offering._id, createdBy: newId(), labs: [{ slot: lab, vacancies: 1 }],
    applications: [newId(), newId()].map(student => ({ student, selectedLabSlotIds: [lab] })),
  }).toObject();
  saved.__v = 0;
  t.mock.method(JTAOffer, 'findOne', () => leanQuery(saved));
  t.mock.method(JTAOffer, 'findById', async () => JTAOffer.hydrate(saved));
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
  t.mock.method(Slot, 'find', () => leanQuery([{ _id: lab, day: 'Monday', startTime: '09:00', endTime: '10:30', room: 'C1' }]));
  const results = await Promise.all(saved.applications.map(row => request('patch', '/applications/:id', {
    user: { _id: newId(), email: 'ta@example.com', role: 'ta' }, params: { id: row._id },
    body: { status: 'accepted', acceptedLabSlotIds: [lab] },
  })));
  assert.deepEqual(results.map(res => res.statusCode).sort(), [200, 409]);
  assert.equal(saved.applications.filter(row => row.status === 'accepted').length, 1);
  assert.equal(labAvailability(saved).get(String(lab)).remaining, 0);
  assert.equal(notify.mock.callCount(), 1);
  assert.match(notify.mock.calls[0].arguments[1].$setOnInsert.message, /Monday.*C1/);
});

test('TAs cannot publish and instructors cannot review or decide applications', async () => {
  assert.equal((await request('post', '/offers', { user: { role: 'ta' } })).statusCode, 403);
  assert.equal((await request('get', '/offers/:id/applications', { user: { role: 'dr' } })).statusCode, 403);
  assert.equal((await request('patch', '/applications/:id', { user: { role: 'dr' } })).statusCode, 403);
});

test('new applications notify the active TA accounts assigned to the course offering', async t => {
  const [lab, studentId, taId, publisherId] = [newId(), newId(), newId(), newId()];
  const offering = assignedStaff(t, [lab]);
  const offer = JTAOffer.hydrate(new JTAOffer({
    courseOffering: offering._id, createdBy: publisherId, labs: [{ slot: lab }],
  }).toObject());
  t.mock.method(JTAOffer, 'findById', async () => offer);
  t.mock.method(offer, 'save', async () => offer);
  t.mock.method(JTAOffer, 'updateOne', async () => ({}));
  t.mock.method(Slot, 'find', () => leanQuery([{ _id: lab }]));
  t.mock.method(Instructor, 'distinct', async (field, filter) => {
    assert.equal(field, 'email');
    assert.deepEqual(filter, { _id: { $in: offering.instructors }, staffType: 'ta' });
    return ['ta@example.com'];
  });
  t.mock.method(User, 'distinct', async (field, filter) => {
    assert.equal(field, '_id');
    assert.deepEqual(filter, { email: { $in: ['ta@example.com'] }, role: 'ta', isActive: true });
    return [taId];
  });
  const notify = t.mock.method(Notification, 'updateOne', async () => ({}));
  const response = await request('post', '/offers/:id/applications', {
    user: { _id: studentId, role: 'student', fullName: 'Student Name' },
    params: { id: offer._id },
    body: { selectedLabSlotIds: [lab] },
  });
  assert.equal(response.statusCode, 201);
  assert.equal(notify.mock.callCount(), 1);
  assert.equal(String(notify.mock.calls[0].arguments[0].recipient), String(taId));
});
