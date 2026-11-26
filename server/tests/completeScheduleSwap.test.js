const { test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Student = require('../models/Student');
const Term = require('../models/Term');
const StudentSchedule = require('../models/StudentSchedule');
const SwapRequest = require('../models/SwapRequest');
const WorkflowAction = require('../models/WorkflowAction');
const Notification = require('../models/Notification');
const Registration = require('../models/Registration');
const { Slot } = require('../models/Slot');
const { completeScheduleSwap } = require('../services/completeScheduleSwap');

const id = number => number.toString(16).padStart(24, '0');
const viewerId = id(1), requesterId = id(2), thirdId = id(3), termId = id(10), requestId = id(20);
const slotFields = ['lectureSlots', 'tutorialSlots', 'labSlots'];

function createFixture(t, { failAt, retryOnce = false, ownRequest = true } = {}) {
  const course = { _id: id(30), courseCode: 'CSEN 301', name: 'Algorithms' };
  const offering = { _id: id(40), course };
  const student = studentId => ({ _id: studentId, fullName: 'Test student', isActive: true, studentType: 'Normal', major: 'CS', currentSemester: 3 });
  const schedule = (studentId, group) => ({
    _id: id(100 + Number(group)), student: studentId, term: termId, template: id(200 + Number(group)),
    scheduleType: 'Standard', studyGroup: group, status: 'Processed', processedAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'), __v: 0, requestRevision: 0,
    totalCreditHours: 6, courses: [{
      courseOffering: offering._id, creditHours: 6,
      lectureSlots: [id(300 + Number(group))], tutorialSlots: [id(400 + Number(group))], labSlots: [id(500 + Number(group))],
    }],
  });
  let state = {
    students: [student(viewerId), student(requesterId), student(thirdId)],
    term: { _id: termId, scheduleSwapDeadline: new Date('2099-01-01'), season: 'Winter', academicYear: '2026-2027' },
    request: {
      _id: requestId, student: requesterId, term: termId, schedule: id(102),
      major: 'CS', semester: 3, currentGroup: '2', desiredGroups: ['3'], status: 'Open', courseCodes: [course.courseCode],
    },
    ownRequest: ownRequest ? { _id: id(21), student: viewerId, term: termId, status: 'Open' } : null,
    schedules: [schedule(viewerId, '3'), schedule(requesterId, '2'), schedule(thirdId, '3')],
    actions: [], notifications: [],
  };
  const fixture = { get state() { return state; }, course, offering, ended: 0, writes: [], termLockDenied: false };
  const token = {};
  function query(value) {
    const q = {
      session(session) { assert.equal(session, token); return q; },
      lean() { return Promise.resolve(value); },
      populate() { return Promise.resolve(value); },
    };
    return q;
  }
  function populated(schedule) {
    if (!schedule) return null;
    return {
      ...structuredClone(schedule),
      courses: schedule.courses.map(assignment => ({
        ...assignment, courseOffering: { ...offering, course: { ...course, courseCode: assignment.code || course.courseCode } },
        ...Object.fromEntries(slotFields.map((field, index) => [field, assignment[field].map(slotId => {
          const slot = { _id: slotId, type: ['lecture', 'tutorial', 'lab'][index], day: 'Sunday',
            groupNumber: Number(schedule.studyGroup), startTime: ['08:00', '10:00', '12:00'][index],
            endTime: ['10:00', '12:00', '14:00'][index], room: 'C7.01', assignedCount: 30, capacity: 30 };
          return { ...slot, toObject: () => slot };
        })])),
      })),
    };
  }

  let tail = Promise.resolve();
  t.mock.method(mongoose, 'startSession', async () => Object.assign(token, {
    withTransaction: async (work, options) => {
      assert.equal(options.readConcern.level, 'snapshot');
      const previous = tail;
      let release;
      tail = new Promise(resolve => { release = resolve; });
      await previous;
      try {
        for (let attempt = 0; attempt < 2; attempt++) {
          const snapshot = structuredClone(state);
          try { return await work(); }
          catch (error) {
            state = snapshot;
            if (!retryOnce || !error.transient || attempt) throw error;
          }
        }
      } finally { release(); }
    },
    endSession: async () => { fixture.ended++; },
  }));

  t.mock.method(SwapRequest, 'findById', request => query(String(request) === requestId ? structuredClone(state.request) : null));
  t.mock.method(Term, 'findById', term => query(String(term) === termId ? structuredClone(state.term) : null));
  t.mock.method(Student, 'findOneAndUpdate', (filter, update, options) => {
    assert.equal(options.session, token);
    assert.equal(filter.studentType, 'Normal'); assert.equal(filter.isActive, true);
    return query(state.students.find(s => s._id === filter._id && s.studentType === filter.studentType && s.isActive) || null);
  });
  t.mock.method(StudentSchedule, 'findOne', filter => query(populated(state.schedules.find(s =>
    s.student === String(filter.student) && s.term === String(filter.term) &&
    s.status === filter.status && (!filter._id || s._id === String(filter._id))
  ))));
  t.mock.method(Term, 'updateOne', async (filter, update, options) => {
    assert.equal(options.session, token);
    assert.equal(filter._id, termId);
    assert.ok(filter.scheduleSwapDeadline.$gt instanceof Date);
    return { matchedCount: fixture.termLockDenied ? 0 : 1 };
  });
  t.mock.method(SwapRequest, 'updateOne', async (filter, update, options) => {
    assert.equal(options.session, token); assert.equal(filter.status, 'Open');
    if (state.request.status !== filter.status) return { matchedCount: 0 };
    Object.assign(state.request, update.$set);
    return { matchedCount: 1 };
  });
  let failureThrown = false;
  t.mock.method(StudentSchedule, 'updateOne', async (filter, update, options) => {
    assert.equal(options.session, token);
    const schedule = state.schedules.find(s => s._id === String(filter._id));
    assert.equal(filter.student, schedule.student); assert.equal(filter.term, termId);
    assert.equal(filter.status, 'Processed'); assert.equal(filter.studyGroup, schedule.studyGroup);
    assert.deepEqual(filter.updatedAt, schedule.updatedAt);
    if (failAt === 'second schedule' && schedule.student === requesterId && !failureThrown) {
      failureThrown = true;
      throw Object.assign(new Error('second schedule failed'), { transient: retryOnce });
    }
    fixture.writes.push(structuredClone(update.$set));
    Object.assign(schedule, update.$set);
    schedule.requestRevision++; schedule.__v++;
    return { matchedCount: 1 };
  });
  t.mock.method(SwapRequest, 'findOneAndUpdate', async (filter, update, options) => {
    assert.equal(options.session, token);
    assert.equal(filter.term, termId); assert.equal(filter.student, viewerId);
    if (!state.ownRequest || state.ownRequest.status !== 'Open') return null;
    Object.assign(state.ownRequest, update.$set);
    return state.ownRequest;
  });
  t.mock.method(WorkflowAction, 'create', async (rows, options) => {
    assert.equal(options.session, token);
    state.actions.push(...structuredClone(rows)); return rows;
  });
  t.mock.method(Notification, 'create', async (rows, options) => {
    assert.equal(options.session, token);
    if (failAt === 'notification') throw new Error('notification failed');
    state.notifications.push(...structuredClone(rows)); return rows;
  });
  for (const model of [Registration, Slot]) {
    for (const method of ['updateOne', 'updateMany', 'findOneAndUpdate', 'deleteMany', 'create']) {
      t.mock.method(model, method, () => assert.fail('A whole-schedule exchange must preserve registrations and net seat counts'));
    }
  }
  return fixture;
}

test('completion exchanges every slot and template, records both students and keeps subjects and seats', async t => {
  const fixture = createFixture(t);
  const [mine, theirs] = structuredClone(fixture.state.schedules);
  const result = await completeScheduleSwap(viewerId, requestId, termId);
  const [afterMine, afterTheirs] = fixture.state.schedules;
  assert.equal(afterMine.studyGroup, theirs.studyGroup);
  assert.equal(afterMine.template, theirs.template);
  assert.deepEqual(afterMine.courses, theirs.courses);
  assert.equal(afterTheirs.studyGroup, mine.studyGroup);
  assert.equal(afterTheirs.template, mine.template);
  assert.deepEqual(afterTheirs.courses, mine.courses);
  assert.equal(afterMine.student, viewerId);
  assert.equal(afterTheirs.student, requesterId);
  assert.equal(afterMine.status, 'Processed');
  assert.equal(afterMine.requestRevision, 1);
  assert.deepEqual(afterMine.processedAt, mine.processedAt);
  assert.equal(fixture.state.request.status, 'Completed');
  assert.equal(fixture.state.request.completedBy, viewerId);
  assert.equal(fixture.state.request.completedGroup, '3');
  assert.equal(fixture.state.ownRequest.status, 'Withdrawn');
  const completions = fixture.state.actions.filter(a => a.action === 'SWAP_COMPLETED');
  assert.deepEqual(completions.map(a => a.student).sort(), [viewerId, requesterId].sort());
  assert.ok(completions.every(a => a.term === termId));
  assert.equal(fixture.state.notifications.length, 2);
  assert.equal(result.currentGroup, '2');
  assert.equal(result.previousGroup, '3');
  assert.ok(result.ownRequestWithdrawn);
  assert.doesNotMatch(JSON.stringify(result), /fullName|completedBy|"student"|000000000000000000000002/);
  assert.equal(fixture.ended, 1);
});

const invalidCases = [
  ['closed request', f => { f.state.request.status = 'Completed'; }, /already completed.*Choose another/],
  ['withdrawn request', f => { f.state.request.status = 'Withdrawn'; }, /withdrawn.*can no longer be accepted/],
  ['expired request', f => { f.state.request.status = 'Expired'; }, /expired.*My requests/],
  ['expired deadline', f => { f.state.term.scheduleSwapDeadline = new Date('2000-01-01'); }, /deadline.*passed/],
  ['missing deadline', f => { delete f.state.term.scheduleSwapDeadline; }, /no valid swap deadline.*coordinator/],
  ['invalid deadline', f => { f.state.term.scheduleSwapDeadline = 'invalid'; }],
  ['deadline changed during completion', f => { f.termLockDenied = true; }],
  ['different term', f => { f.state.request.term = id(11); }],
  ['own request', f => { f.state.request.student = viewerId; }],
  ['advising requester', f => { f.state.students[1].studentType = 'Advising'; }],
  ['inactive requester', f => { f.state.students[1].isActive = false; }],
  ['semester changed', f => { f.state.students[0].currentSemester = 4; }],
  ['unprocessed viewer', f => { f.state.schedules[0].status = 'Draft'; }],
  ['unprocessed requester', f => { f.state.schedules[1].status = 'Ready for Student Review'; }],
  ['schedule belongs to another student', f => { f.state.schedules[1].student = thirdId; }],
  ['requester changed tutorial', f => { f.state.schedules[1].studyGroup = '4'; }, /moved to a different tutorial/],
  ['viewer outside desired groups', f => { f.state.request.desiredGroups = ['5']; }],
  ['different registered subjects', f => { f.state.schedules[0].courses[0].code = 'OTHER 101'; }, /registered courses.*no longer match/],
  ['request subjects changed', f => { f.state.request.courseCodes = ['OTHER 101']; }],
  ['empty processed schedule', f => { f.state.schedules[0].courses = []; }],
  ['course without slots', f => { for (const key of slotFields) f.state.schedules[0].courses[0][key] = []; }],
  ['missing a required lab in the requester schedule', f => {
    Object.assign(f.course, { lectureHours: 2, tutorialHours: 2, labHours: 2 });
    f.state.schedules[1].courses[0].labSlots = [];
  }],
  ['offering moved to a different term', f => { f.offering.term = id(11); }],
];
test('completion revalidates current eligibility and leaves rejected swaps untouched', async t => {
  for (const [name, change, expectedMessage] of invalidCases) {
    await t.test(name, async t => {
      const fixture = createFixture(t);
      change(fixture);
      const before = structuredClone(fixture.state);
      await assert.rejects(completeScheduleSwap(viewerId, requestId, termId), error => {
        assert([403, 409].includes(error.status));
        if (expectedMessage) assert.match(error.message, expectedMessage);
        return true;
      });
      assert.deepEqual(fixture.state, before);
      assert.equal(fixture.ended, 1);
    });
  }
});

test('a failure after either schedule write rolls the entire transaction back', async t => {
  for (const failAt of ['second schedule', 'notification']) {
    await t.test(failAt, async t => {
      const fixture = createFixture(t, { failAt });
      const before = structuredClone(fixture.state);
      await assert.rejects(completeScheduleSwap(viewerId, requestId, termId), /failed/);
      assert.deepEqual(fixture.state, before);
      assert.equal(fixture.ended, 1);
    });
  }
});

test('transaction retry produces one completed swap and one set of audit and notification records', async t => {
  const fixture = createFixture(t, { failAt: 'second schedule', retryOnce: true, ownRequest: false });
  const result = await completeScheduleSwap(viewerId, requestId, termId);
  assert.equal(fixture.state.actions.length, 2);
  assert.equal(fixture.state.notifications.length, 2);
  assert.equal(fixture.state.schedules[0].requestRevision, 1);
  assert.equal(result.ownRequestWithdrawn, false);
});

test('matching semester-10 coursework remains swappable after a bachelor semester exchange', async t => {
  const fixture = createFixture(t);
  fixture.state.students[0].currentSemester = 8;
  fixture.state.students[0].bachelorSemester = 10;
  fixture.state.students[1].currentSemester = 10;
  fixture.state.students[1].bachelorSemester = 8;
  fixture.state.request.semester = 10;
  const result = await completeScheduleSwap(viewerId, requestId, termId);
  assert.equal(result.currentGroup, '2');
  assert.equal(fixture.state.students[0].currentSemester, 8);
  assert.equal(fixture.state.students[0].bachelorSemester, 10);
});

test('competing completions can consume a request only once', async t => {
  const fixture = createFixture(t, { ownRequest: false });
  const outcomes = await Promise.allSettled([
    completeScheduleSwap(viewerId, requestId, termId),
    completeScheduleSwap(thirdId, requestId, termId),
  ]);
  assert.equal(outcomes.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(outcomes.find(r => r.status === 'rejected').reason.status, 409);
  assert.equal(fixture.state.actions.length, 2);
  assert.equal(fixture.state.notifications.length, 2);
  assert.equal(fixture.state.schedules[2].studyGroup, '3');
});

test('the authenticated completion endpoint returns the new group and rejects a repeat', async t => {
  const fixture = createFixture(t);
  const User = require('../models/User');
  const jwt = require('jsonwebtoken');
  const app = require('../src/app');
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'swap-completion-test-secret';
  t.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });
  t.mock.method(User, 'findById', () => ({ select: async () => ({ _id: viewerId, role: 'student', isActive: true }) }));
  t.mock.method(Student, 'findById', () => ({ select: async () => fixture.state.students[0] }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  const url = `http://127.0.0.1:${server.address().port}/api/swap-requests/${requestId}/complete`;
  const options = {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + jwt.sign({ id: viewerId }, process.env.JWT_SECRET), 'Content-Type': 'application/json' },
    body: JSON.stringify({ termId, studentId: requesterId, currentGroup: '999' }),
  };
  const response = await fetch(url, options);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).currentGroup, '2');
  assert.equal((await fetch(url, options)).status, 409);
  assert.equal(fixture.state.notifications.length, 2);
});

