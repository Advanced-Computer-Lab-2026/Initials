const { test } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const Student = require('../models/Student');
const Term = require('../models/Term');
const StudentSchedule = require('../models/StudentSchedule');
const ScheduleTemplate = require('../models/ScheduleTemplate');
const SwapRequest = require('../models/SwapRequest');
const WorkflowAction = require('../models/WorkflowAction');
const { swapDeadlinePassed, parseDesiredGroups, canSeeSwapRequest } = require('../utils/swapRules');
const app = require('../src/app');

// ---------- Pure rules ----------

test('requests are accepted only strictly before the swap deadline', () => {
  const term = { scheduleSwapDeadline: new Date('2026-10-18T12:00:00Z') };
  assert.equal(swapDeadlinePassed(term, new Date('2026-10-18T11:59:59Z')), false);
  assert.equal(swapDeadlinePassed(term, new Date('2026-10-18T12:00:00Z')), true);
  assert.equal(swapDeadlinePassed({}, new Date()), true);
});

test('desired groups must be one or more whole group numbers', () => {
  assert.deepEqual(parseDesiredGroups(['5', 3, ' 3 ']), { groups: ['3', '5'] });
  assert.ok(parseDesiredGroups([]).error);
  assert.ok(parseDesiredGroups('3').error);
  assert.ok(parseDesiredGroups(['abc']).error);
  assert.ok(parseDesiredGroups(['0']).error);
});

test('a request is visible only to students in a desired group with the exact same courses', () => {
  const request = { currentGroup: '2', desiredGroups: ['3', '4'] };
  const base = { request, requesterGroup: '2', requesterCodes: ['CSEN701', 'CSEN702'], viewerGroup: '3', viewerCodes: ['CSEN702', 'CSEN701'] };
  assert.equal(canSeeSwapRequest(base), true);
  assert.equal(canSeeSwapRequest({ ...base, viewerGroup: '5' }), false, 'viewer group not desired');
  assert.equal(canSeeSwapRequest({ ...base, viewerCodes: ['CSEN701'] }), false, 'different course set');
  assert.equal(canSeeSwapRequest({ ...base, viewerCodes: ['CSEN701', 'CSEN702', 'CSEN703'] }), false, 'extra course');
  assert.equal(canSeeSwapRequest({ ...base, requesterGroup: '6' }), false, 'requester moved since requesting');
});

// ---------- HTTP, with mocked database calls ----------

const TERM_ID = '670000000000000000000a01';
const VIEWER_ID = '670000000000000000000b01';
const FUTURE = new Date('2099-01-01');
const PAST = new Date('2020-01-01');

function slot(id, type, groupNumber, day, startTime, endTime) {
  const data = { _id: id, type, groupNumber, day, startTime, endTime, room: 'C7.01' };
  return { ...data, toObject: () => ({ ...data }) };
}

const course = (courseCode) => ({ courseCode, name: courseCode + ' course' });

// A processed schedule in tutorial `group` taking `codes`.
function schedule(id, group, codes) {
  return {
    _id: id,
    studyGroup: group,
    courses: codes.map((code, index) => ({
      courseOffering: { course: course(code) },
      lectureSlots: [slot(`${id}l${index}`, 'lecture', 1, 'Sunday', '08:30', '10:00')],
      tutorialSlots: [slot(`${id}t${index}`, 'tutorial', Number(group), 'Monday', '10:15', '11:45')],
      labSlots: [],
    })),
  };
}

// A published template for tutorial `group` taking `codes`.
function template(group, codes) {
  return {
    _id: 'tpl' + group,
    studyGroup: group,
    slots: codes.map((code, index) => ({
      _id: `tpl${group}s${index}`, type: 'tutorial', groupNumber: Number(group), day: 'Tuesday',
      startTime: '08:30', endTime: '10:00', room: 'C7.02', courseOffering: { course: course(code) },
    })),
  };
}

async function startServer(t, studentType = 'Normal', deadline = FUTURE) {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'swap-test-secret';
  const viewer = { _id: VIEWER_ID, role: 'student', isActive: true };
  const student = { _id: VIEWER_ID, fullName: 'Test Student', studentType, major: 'CS', currentSemester: 7 };

  t.mock.method(User, 'findById', () => ({ select: async () => viewer }));
  t.mock.method(Student, 'findById', () => ({ select: async () => student }));
  t.mock.method(Term, 'findById', () => ({
    select: () => ({ lean: async () => ({ _id: TERM_ID, season: 'Winter', academicYear: '2026-2027', scheduleSwapDeadline: deadline }) }),
  }));

  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); }));
  t.after(() => { if (previousSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = previousSecret; });

  return {
    base: `http://127.0.0.1:${server.address().port}/api/swap-requests`,
    headers: { Authorization: 'Bearer ' + jwt.sign({ id: VIEWER_ID }, process.env.JWT_SECRET), 'Content-Type': 'application/json' },
  };
}

test('swap request routes need a signed-in Normal student', async (t) => {
  const { base, headers } = await startServer(t, 'Advising');
  assert.equal((await fetch(`${base}/mine?termId=${TERM_ID}`)).status, 401);
  const response = await fetch(`${base}/mine?termId=${TERM_ID}`, { headers });
  assert.equal(response.status, 403);
});

test('a request after the swap deadline is refused', async (t) => {
  const { base, headers } = await startServer(t, 'Normal', PAST);
  const response = await fetch(base, { method: 'POST', headers, body: JSON.stringify({ termId: TERM_ID, desiredGroups: ['3'] }) });
  assert.equal(response.status, 409);
  assert.match((await response.json()).message, /deadline/);
});

test('a student with an active request cannot submit another', async (t) => {
  const { base, headers } = await startServer(t);
  t.mock.method(SwapRequest, 'find', () => ({ populate: async () => [] }));
  t.mock.method(SwapRequest, 'exists', async () => ({ _id: 'existing' }));
  const response = await fetch(base, { method: 'POST', headers, body: JSON.stringify({ termId: TERM_ID, desiredGroups: ['3'] }) });
  assert.equal(response.status, 409);
  assert.match((await response.json()).message, /only have one/);
});

test('a request stores the current group from the processed record and only eligible desired groups', async (t) => {
  const { base, headers } = await startServer(t);
  const codes = ['CSEN701', 'CSEN702'];
  let saved = null;
  const actions = [];

  t.mock.method(SwapRequest, 'find', () => ({ populate: async () => [] }));
  t.mock.method(SwapRequest, 'exists', async () => null);
  t.mock.method(StudentSchedule, 'findOne', () => ({ populate: async () => schedule('sch1', '2', codes) }));
  // Tutorial 3 matches; tutorial 4 has an extra course, so it isn't eligible.
  t.mock.method(ScheduleTemplate, 'find', () => ({ populate: async () => [template('3', codes), template('4', [...codes, 'CSEN703'])] }));
  t.mock.method(mongoose, 'startSession', async () => ({ withTransaction: async (fn) => fn(), endSession: async () => {} }));
  t.mock.method(SwapRequest, 'create', async ([doc]) => { saved = doc; return [{ ...doc, _id: 'req1', status: 'Open', createdAt: new Date() }]; });
  t.mock.method(WorkflowAction, 'create', async ([doc]) => { actions.push(doc); return [doc]; });

  const notEligible = await fetch(base, { method: 'POST', headers, body: JSON.stringify({ termId: TERM_ID, desiredGroups: ['4'] }) });
  assert.equal(notEligible.status, 400);
  assert.equal(saved, null);

  // currentGroup in the body is ignored: it always comes from the processed schedule.
  const response = await fetch(base, { method: 'POST', headers, body: JSON.stringify({ termId: TERM_ID, desiredGroups: ['3'], currentGroup: '9' }) });
  assert.equal(response.status, 201);
  assert.equal(saved.currentGroup, '2');
  assert.deepEqual(saved.desiredGroups, ['3']);
  assert.deepEqual(saved.courseCodes, codes);
  assert.equal(actions[0].action, 'SWAP_REQUESTED');
});

test('open requests show only eligible ones, without the requester identity', async (t) => {
  const { base, headers } = await startServer(t);
  const codes = ['CSEN701', 'CSEN702'];

  // The viewer is in tutorial 3.
  t.mock.method(StudentSchedule, 'findOne', () => ({ populate: async () => schedule('mine', '3', codes) }));
  t.mock.method(SwapRequest, 'find', () => ({
    select: () => ({
      lean: async () => [
        { _id: 'r1', student: 'someone', schedule: 's1', currentGroup: '2', desiredGroups: ['3', '5'] },
        { _id: 'r2', student: 'other', schedule: 's2', currentGroup: '4', desiredGroups: ['3'] },
        { _id: 'r3', student: 'third', schedule: 's3', currentGroup: '6', desiredGroups: ['3'] },
      ],
    }),
  }));
  t.mock.method(StudentSchedule, 'find', () => ({
    populate: async () => [
      schedule('s1', '2', codes), // eligible
      schedule('s2', '4', [...codes, 'CSEN703']), // different course set
      // s3 is missing: no longer processed in this term
    ],
  }));

  const response = await fetch(`${base}/open?termId=${TERM_ID}`, { headers });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.myGroup, '3');
  assert.deepEqual(body.requests.map((request) => request.id), ['r1']);

  const [request] = body.requests;
  assert.deepEqual(Object.keys(request).sort(), ['currentGroup', 'daysOff', 'desiredGroups', 'id', 'sessions']);
  assert.ok(request.sessions.length > 0);
  assert.doesNotMatch(JSON.stringify(body), /someone|fullName|studentId|email/);
});

// ---------- Req 38 and Req 39 ----------

const { canWithdraw } = require('../utils/swapRules');

// SwapRequest.find() is called twice: first to expire overdue requests (awaited after populate),
// then for the history list (populate -> sort -> lean).
function mockFindForHistory(t, history) {
  t.mock.method(SwapRequest, 'find', () => ({
    populate: () => Object.assign(Promise.resolve([]), { sort: () => ({ lean: async () => history }) }),
  }));
}

test('only an open request can be withdrawn', () => {
  assert.equal(canWithdraw({ status: 'Open' }), true);
  for (const status of ['Completed', 'Withdrawn', 'Expired']) {
    assert.equal(canWithdraw({ status }), false, status);
  }
});

test('history lists submitted and completed requests with statuses, and keeps other students anonymous', async (t) => {
  const { base, headers } = await startServer(t);
  const term = { _id: TERM_ID, season: 'Winter', academicYear: '2026-2027' };
  mockFindForHistory(t, [
    { _id: 'a', student: VIEWER_ID, term, currentGroup: '2', desiredGroups: ['1', '3'], status: 'Open', createdAt: new Date() },
    { _id: 'b', student: VIEWER_ID, term, currentGroup: '2', desiredGroups: ['1'], status: 'Withdrawn', createdAt: new Date(), statusChangedAt: new Date() },
    { _id: 'c', student: '670000000000000000000b99', completedBy: VIEWER_ID, term, currentGroup: '4', desiredGroups: ['1'], completedGroup: '1', status: 'Completed', createdAt: new Date(), statusChangedAt: new Date() },
  ]);

  const response = await fetch(`${base}/history`, { headers });
  assert.equal(response.status, 200);
  const { requests } = await response.json();

  assert.deepEqual(requests.map((r) => [r.id, r.role, r.status, r.canWithdraw]), [
    ['a', 'submitted', 'Open', true],
    ['b', 'submitted', 'Withdrawn', false],
    ['c', 'completed', 'Completed', false],
  ]);
  assert.equal(requests[0].term.name, 'Winter 2026-2027');
  assert.equal(requests[2].completedGroup, '1');
  assert.doesNotMatch(JSON.stringify(requests), /670000000000000000000b99|"student"/);
});

async function startWithdrawServer(t, { updated, existing }) {
  const server = await startServer(t);
  const actions = [];
  t.mock.method(SwapRequest, 'find', () => ({ populate: async () => [] }));
  t.mock.method(mongoose, 'startSession', async () => ({ withTransaction: async (fn) => fn(), endSession: async () => {} }));
  t.mock.method(SwapRequest, 'findOneAndUpdate', async (filter, update) => {
    assert.equal(filter.status, 'Open', 'only an Open request is changed');
    assert.equal(String(filter.student), VIEWER_ID, 'only the student\'s own request is changed');
    return updated ? { _id: filter._id, ...update } : null;
  });
  t.mock.method(SwapRequest, 'findOne', () => ({ select: () => ({ lean: async () => existing }) }));
  t.mock.method(WorkflowAction, 'create', async ([doc]) => { actions.push(doc); return [doc]; });
  return { ...server, actions };
}

const REQUEST_ID = '670000000000000000000c01';

test('a student withdraws their own open request', async (t) => {
  const { base, headers, actions } = await startWithdrawServer(t, { updated: true });
  const response = await fetch(`${base}/${REQUEST_ID}/withdraw`, { method: 'POST', headers });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).swapRequest.status, 'Withdrawn');
  assert.equal(actions[0].action, 'SWAP_WITHDRAWN');
});

test('completed, withdrawn and expired requests cannot be withdrawn', async (t) => {
  for (const status of ['Completed', 'Withdrawn', 'Expired']) {
    await t.test(status, async (st) => {
      const { base, headers, actions } = await startWithdrawServer(st, { updated: false, existing: { status } });
      const response = await fetch(`${base}/${REQUEST_ID}/withdraw`, { method: 'POST', headers });
      assert.equal(response.status, 409);
      assert.match((await response.json()).message, /can't be withdrawn/);
      assert.equal(actions.length, 0);
    });
  }
});

test('someone else\'s request, or one that does not exist, is not found', async (t) => {
  const { base, headers } = await startWithdrawServer(t, { updated: false, existing: null });
  assert.equal((await fetch(`${base}/${REQUEST_ID}/withdraw`, { method: 'POST', headers })).status, 404);
  assert.equal((await fetch(`${base}/not-an-id/withdraw`, { method: 'POST', headers })).status, 404);
});
