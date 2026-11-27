const notifications = require('../services/notificationDispatcher');
require('node:test').beforeEach(t => { t.mock.method(notifications, 'safeEmit', async () => ({ delivered: 1 })); });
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
    template: 'template-' + group,
    student: VIEWER_ID,
    status: 'Processed',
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
  assert.equal((await fetch(`${base}/670000000000000000000c01/complete`, { method: 'POST', headers, body: JSON.stringify({ termId: TERM_ID }) })).status, 403);
});

test('swap completion rejects malformed request and term identifiers before writing', async t => {
  const { base, headers } = await startServer(t);
  assert.equal((await fetch(`${base}/invalid/complete`, { method: 'POST', headers })).status, 404);
  assert.equal((await fetch(`${base}/670000000000000000000c01/complete`, { method: 'POST', headers, body: '{}' })).status, 400);
  assert.equal((await fetch(`${base}/670000000000000000000c01/complete`, { method: 'POST' })).status, 401);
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
  t.mock.method(StudentSchedule, 'updateOne', async () => ({ matchedCount: 1 }));
  t.mock.method(Student, 'updateOne', async () => ({ matchedCount: 1 }));
  t.mock.method(Term, 'updateOne', async () => ({ matchedCount: 1 }));
  t.mock.method(ScheduleTemplate, 'updateMany', async filter => ({ matchedCount: filter.studyGroup.$in.length }));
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
      populate: () => ({
      lean: async () => [
        { _id: 'r1', student: { _id: 'someone', studentType: 'Normal', isActive: true, major: 'CS', currentSemester: 7 }, major: 'CS', semester: 7, courseCodes: codes, schedule: 's1', currentGroup: '2', desiredGroups: ['3', '5'] },
        { _id: 'r2', student: { _id: 'other', studentType: 'Normal', isActive: true, major: 'CS', currentSemester: 7 }, major: 'CS', semester: 7, courseCodes: codes, schedule: 's2', currentGroup: '4', desiredGroups: ['3'] },
        { _id: 'r3', student: { _id: 'third', studentType: 'Normal', isActive: true, major: 'CS', currentSemester: 7 }, major: 'CS', semester: 7, courseCodes: codes, schedule: 's3', currentGroup: '6', desiredGroups: ['3'] },
      ],
      }),
    }),
  }));
  t.mock.method(StudentSchedule, 'find', () => ({
    populate: async () => [
      { ...schedule('s1', '2', codes), student: 'someone' }, // eligible
      { ...schedule('s2', '4', [...codes, 'CSEN703']), student: 'other' }, // different course set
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
  t.mock.method(SwapRequest, 'find', filter => {
    if (filter.$or) assert.deepEqual(filter.$or, [{ student: VIEWER_ID }, { completedBy: VIEWER_ID }]);
    else assert.equal(filter.student, VIEWER_ID);
    return {
    populate: () => Object.assign(Promise.resolve([]), { sort: () => ({ lean: async () => history }) }),
    };
  });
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
    { _id: 'd', student: VIEWER_ID, term, currentGroup: '2', desiredGroups: ['3'], status: 'Expired', createdAt: new Date(), statusChangedAt: new Date() },
  ]);

  const response = await fetch(`${base}/history`, { headers });
  assert.equal(response.status, 200);
  const { requests } = await response.json();

  assert.deepEqual(requests.map((r) => [r.id, r.role, r.status, r.canWithdraw]), [
    ['a', 'submitted', 'Open', true],
    ['b', 'submitted', 'Withdrawn', false],
    ['c', 'completed', 'Completed', false],
    ['d', 'submitted', 'Expired', false],
  ]);
  assert.equal(requests[0].term.name, 'Winter 2026-2027');
  assert.equal(requests[2].completedGroup, '1');
  assert.doesNotMatch(JSON.stringify(requests), /670000000000000000000b99|"student"/);
});

test('eligible destinations contain the exact subjects and every required session in this term', async t => {
  const { findEligibleGroups } = require('../services/swapRequests');
  function destination(group) {
    const offering = {
      _id: 'offering', term: TERM_ID, isPublished: true,
      course: { courseCode: 'CSEN 301', name: 'Algorithms', lectureHours: 2, tutorialHours: 2, labHours: 2 },
    };
    return {
      studyGroup: group,
      slots: ['lecture', 'tutorial', 'lab'].map((type, index) => ({
        ...slot(group + type, type, Number(group), 'Sunday', ['08:00', '10:00', '12:00'][index], ['10:00', '12:00', '14:00'][index]),
        courseOffering: offering,
      })),
    };
  }
  const complete = destination('2');
  const missingLab = destination('3'); missingLab.slots.pop();
  const wrongTerm = destination('4'); wrongTerm.slots[0].courseOffering.term = 'another-term';
  const unpublished = destination('5'); unpublished.slots[0].courseOffering.isPublished = false;
  const extraSubject = destination('6'); extraSubject.slots.push({
    ...slot('extra', 'tutorial', 6, 'Monday', '08:00', '10:00'),
    courseOffering: { _id: 'other', course: { courseCode: 'OTHER 301' } },
  });
  t.mock.method(ScheduleTemplate, 'find', filter => {
    assert.equal(filter.term, TERM_ID);
    assert.equal(filter.isPublished, true);
    return { populate: async () => [complete, missingLab, wrongTerm, unpublished, extraSubject] };
  });
  const groups = await findEligibleGroups({
    termId: TERM_ID, major: 'CS', semester: 3, currentGroup: '1', courseCodes: ['CSEN 301'],
  });
  assert.deepEqual(groups.map(group => group.studyGroup), ['2']);
  assert.equal(groups[0].sessions.length, 3);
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

async function startSubmissionServer(t, { termLock = 1, templateLock = 1, studentLock = 1, scheduleLock = 1, duplicate = false } = {}) {
  const server = await startServer(t);
  const codes = ['CSEN 301'];
  const records = [];
  t.mock.method(SwapRequest, 'find', () => ({ populate: async () => [] }));
  t.mock.method(SwapRequest, 'exists', async () => null);
  t.mock.method(StudentSchedule, 'findOne', (filter, projection, options) => {
    assert.ok(options.session, 'the processed schedule is read inside the submission transaction');
    return { populate: async () => schedule('current', '2', codes) };
  });
  t.mock.method(ScheduleTemplate, 'find', (filter, projection, options) => {
    assert.ok(options.session, 'eligible tutorials are read inside the submission transaction');
    return { populate: async () => [template('3', codes)] };
  });
  t.mock.method(Student, 'updateOne', async () => ({ matchedCount: studentLock }));
  t.mock.method(Term, 'updateOne', async filter => {
    assert.ok(filter.scheduleSwapDeadline.$gt instanceof Date);
    return { matchedCount: termLock };
  });
  t.mock.method(ScheduleTemplate, 'updateMany', async () => ({ matchedCount: templateLock }));
  t.mock.method(StudentSchedule, 'updateOne', async () => ({ matchedCount: scheduleLock }));
  t.mock.method(mongoose, 'startSession', async () => ({ withTransaction: async fn => fn(), endSession: async () => {} }));
  t.mock.method(SwapRequest, 'create', async ([row]) => {
    if (duplicate) throw Object.assign(new Error('duplicate'), { code: 11000 });
    records.push(row);
    return [{ ...row, _id: REQUEST_ID, status: 'Open', createdAt: new Date() }];
  });
  t.mock.method(WorkflowAction, 'create', async rows => {
    assert.equal(rows[0].term, TERM_ID);
    return rows;
  });
  return { ...server, records };
}

test('submission revalidates deadline, account, tutorials and schedule inside its transaction', async t => {
  for (const [name, options, expected] of [
    ['deadline reached before insert', { termLock: 0 }, 409],
    ['tutorial unpublished before insert', { templateLock: 0 }, 409],
    ['student deactivated before insert', { studentLock: 0 }, 403],
    ['processed schedule changed before insert', { scheduleLock: 0 }, 409],
    ['concurrent duplicate submission', { duplicate: true }, 409],
  ]) {
    await t.test(name, async t => {
      const { base, headers, records } = await startSubmissionServer(t, options);
      const response = await fetch(base, { method: 'POST', headers, body: JSON.stringify({ termId: TERM_ID, desiredGroups: ['3'] }) });
      assert.equal(response.status, expected);
      assert.equal(records.length, 0);
    });
  }
});

test('submission uses the latest deadline after preflight and gives a safe error for an unset deadline', async t => {
  const { base, headers, records } = await startSubmissionServer(t);
  let reads = 0;
  t.mock.method(Term, 'findById', () => ({
    select: () => ({ lean: async () => ({
      _id: TERM_ID, season: 'Winter', academicYear: '2026-2027',
      scheduleSwapDeadline: ++reads === 1 ? FUTURE : PAST,
    }) }),
  }));
  const response = await fetch(base, { method: 'POST', headers, body: JSON.stringify({ termId: TERM_ID, desiredGroups: ['3'] }) });
  assert.equal(response.status, 409);
  assert.equal(records.length, 0);
  t.mock.method(Term, 'findById', () => ({ select: () => ({ lean: async () => ({ _id: TERM_ID }) }) }));
  const missing = await fetch(base, { method: 'POST', headers, body: JSON.stringify({ termId: TERM_ID, desiredGroups: ['3'] }) });
  assert.equal(missing.status, 409);
  assert.match((await missing.json()).message, /deadline/);
});

test('open requests exclude changed owners, mismatched snapshots and incomplete schedules', async t => {
  const { base, headers } = await startServer(t);
  const codes = ['CSEN 301'];
  let owner, candidate, theirs;
  t.mock.method(StudentSchedule, 'findOne', () => ({ populate: async () => schedule('mine', '3', codes) }));
  t.mock.method(SwapRequest, 'find', filter => {
    assert.equal(filter.term, TERM_ID);
    assert.equal(filter.status, 'Open');
    assert.equal(filter.desiredGroups, '3');
    return { select: () => ({ populate: () => ({ lean: async () => [candidate] }) }) };
  });
  t.mock.method(StudentSchedule, 'find', () => ({ populate: async () => [theirs] }));
  for (const [label, change, count] of [
    ['eligible', () => {}, 1],
    ['inactive', () => { owner.isActive = false; }, 0],
    ['advising', () => { owner.studentType = 'Advising'; }, 0],
    ['wrong schedule owner', () => { theirs.student = VIEWER_ID; }, 0],
    ['semester changed', () => { owner.currentSemester = 9; }, 0],
    ['request snapshot changed', () => { candidate.courseCodes = ['OTHER 301']; }, 0],
    ['missing required lab', () => {
      Object.assign(theirs.courses[0].courseOffering.course, { lectureHours: 2, tutorialHours: 2, labHours: 2 });
    }, 0],
  ]) {
    owner = { _id: 'owner', studentType: 'Normal', isActive: true, major: 'CS', currentSemester: 7 };
    candidate = { _id: 'request', student: owner, schedule: 'theirs', currentGroup: '2', desiredGroups: ['3'], courseCodes: codes, major: 'CS', semester: 7 };
    theirs = { ...schedule('theirs', '2', codes), student: 'owner' };
    change();
    const response = await fetch(`${base}/open?termId=${TERM_ID}`, { headers });
    assert.equal(response.status, 200, label);
    assert.equal((await response.json()).requests.length, count, label);
  }
});

test('expiry writes the request and term-specific workflow event together and rechecks extended deadlines', async t => {
  const { expireOverdueRequests } = require('../services/swapRequests');
  for (const mode of ['success', 'workflow failure', 'deadline extended']) {
    await t.test(mode, async t => {
      const now = new Date('2026-11-26');
      let request = { _id: REQUEST_ID, student: VIEWER_ID, term: { _id: TERM_ID, scheduleSwapDeadline: PAST }, status: 'Open' };
      let actions = [];
      t.mock.method(SwapRequest, 'find', () => ({ populate: async () => [request] }));
      t.mock.method(Term, 'findById', () => ({ session: () => ({ lean: async () => ({
        _id: TERM_ID, scheduleSwapDeadline: mode === 'deadline extended' ? FUTURE : PAST,
      }) }) }));
      t.mock.method(Term, 'updateOne', async () => ({ matchedCount: 1 }));
      t.mock.method(SwapRequest, 'findOneAndUpdate', async (filter, update, options) => {
        assert.ok(options.session);
        assert.equal(filter.status, 'Open');
        if (request.status !== 'Open') return null;
        Object.assign(request, update);
        return request;
      });
      t.mock.method(WorkflowAction, 'create', async (rows, options) => {
        assert.ok(options.session);
        if (mode === 'workflow failure') throw new Error('workflow failed');
        actions.push(...rows);
      });
      t.mock.method(mongoose, 'startSession', async () => ({
        withTransaction: async fn => {
          const before = structuredClone(request);
          try { await fn(); } catch (err) { request = before; actions = []; throw err; }
        }, endSession: async () => {},
      }));
      if (mode === 'workflow failure') {
        await assert.rejects(expireOverdueRequests(VIEWER_ID, now), /workflow failed/);
        assert.equal(request.status, 'Open');
        assert.equal(actions.length, 0);
      } else {
        await expireOverdueRequests(VIEWER_ID, now);
        if (mode === 'success') {
          assert.equal(request.status, 'Expired');
          assert.equal(actions[0].term, TERM_ID);
          assert.deepEqual(actions[0].completedAt, PAST);
          await expireOverdueRequests(VIEWER_ID, now);
          assert.equal(actions.length, 1);
        } else {
          assert.equal(request.status, 'Open');
          assert.equal(actions.length, 0);
        }
      }
    });
  }
});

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
