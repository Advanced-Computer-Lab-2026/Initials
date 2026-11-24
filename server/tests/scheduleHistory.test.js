const { test } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const Student = require('../models/Student');
const User = require('../models/User');
const WorkflowAction = require('../models/WorkflowAction');
const {
  recordScheduleAction, listScheduleHistory, readPaging, toHistoryEntry, ScheduleHistoryError, MAX_PAGE_SIZE,
} = require('../services/scheduleHistory');
const app = require('../src/app');

// Replaces target[name] for the rest of the test.
function stub(t, target, name, implementation) {
  const original = target[name];
  target[name] = implementation;
  t.after(() => { target[name] = original; });
}

const advisor = { fullName: 'Dr. Sara Adel', email: 'Sara.Adel@guc.edu.eg', role: 'ta', inAdvisingSystem: true };
const coordinator = { fullName: 'Dr. Mona Abdelrahman', email: 'mona.abdelrahman@guc.edu.eg', role: 'coordinator' };
const STUDENT_ID = '670000000000000000000099';

// A fake database for recordScheduleAction: the student, the entries already recorded, and what gets created.
function fakeDatabase(t, { studentType = 'Advising', found = true, existing = [] } = {}) {
  const created = [];
  stub(t, Student, 'findById', () => ({ select: () => ({ lean: async () => (found ? { _id: STUDENT_ID, studentType } : null) }) }));
  stub(t, WorkflowAction, 'findOne', () => ({ sort: () => ({ lean: async () => existing.at(-1) ?? null }) }));
  stub(t, WorkflowAction, 'countDocuments', async () => existing.filter((entry) => entry.action === 'PROCESSED').length);
  stub(t, WorkflowAction, 'create', async (data) => { created.push(data); return { toObject: () => data }; });
  return created;
}

const rejectsWith = (code, promise) => assert.rejects(promise, (error) => error instanceof ScheduleHistoryError && error.code === code);

// ---------- recordScheduleAction ----------

test('the first processing is version 1 and keeps the staff name, email and role', async (t) => {
  const created = fakeDatabase(t);
  await recordScheduleAction({ studentId: STUDENT_ID, action: 'PROCESSED', staff: advisor });
  assert.equal(created.length, 1);
  assert.equal(created[0].action, 'PROCESSED');
  assert.equal(created[0].scheduleVersion, 1);
  assert.deepEqual(created[0].performedBy, { name: 'Dr. Sara Adel', email: 'Sara.Adel@guc.edu.eg', role: 'Advisor' });
  assert.equal('reopeningReason' in created[0], false);
});

test('a coordinator is recorded with the Coordinator role', async (t) => {
  const created = fakeDatabase(t);
  await recordScheduleAction({ studentId: STUDENT_ID, action: 'PROCESSED', staff: coordinator });
  assert.equal(created[0].performedBy.role, 'Coordinator');
});

test('a reopen is logged against the version it reopens, and the next processing is the next version', async (t) => {
  let created = fakeDatabase(t, { existing: [{ action: 'PROCESSED', scheduleVersion: 1 }] });
  await recordScheduleAction({ studentId: STUDENT_ID, action: 'REOPENED', staff: coordinator, reason: '  Wrong lab group  ' });
  assert.equal(created[0].scheduleVersion, 1);
  assert.equal(created[0].reopeningReason, 'Wrong lab group');

  created = fakeDatabase(t, { existing: [{ action: 'PROCESSED' }, { action: 'REOPENED' }] });
  await recordScheduleAction({ studentId: STUDENT_ID, action: 'PROCESSED', staff: advisor });
  assert.equal(created[0].scheduleVersion, 2);

  created = fakeDatabase(t, { existing: [{ action: 'PROCESSED' }, { action: 'REOPENED' }, { action: 'PROCESSED' }] });
  await recordScheduleAction({ studentId: STUDENT_ID, action: 'REOPENED', staff: advisor, reason: 'Capacity changed' });
  assert.equal(created[0].scheduleVersion, 2);
});

test('a reason is stored for a reopen only', async (t) => {
  const created = fakeDatabase(t);
  await recordScheduleAction({ studentId: STUDENT_ID, action: 'PROCESSED', staff: advisor, reason: 'ignored' });
  assert.equal('reopeningReason' in created[0], false);
});

test('reopening needs a reason', async (t) => {
  const created = fakeDatabase(t, { existing: [{ action: 'PROCESSED' }] });
  for (const reason of [undefined, '', '   ', 42]) {
    await rejectsWith('REASON_REQUIRED', recordScheduleAction({ studentId: STUDENT_ID, action: 'REOPENED', staff: advisor, reason }));
  }
  assert.equal(created.length, 0);
});

test('a schedule cannot be processed twice in a row, or reopened before it was processed', async (t) => {
  fakeDatabase(t, { existing: [{ action: 'PROCESSED' }] });
  await rejectsWith('ALREADY_PROCESSED', recordScheduleAction({ studentId: STUDENT_ID, action: 'PROCESSED', staff: advisor }));

  fakeDatabase(t, { existing: [] });
  await rejectsWith('NOT_PROCESSED', recordScheduleAction({ studentId: STUDENT_ID, action: 'REOPENED', staff: advisor, reason: 'Why' }));

  fakeDatabase(t, { existing: [{ action: 'PROCESSED' }, { action: 'REOPENED' }] });
  await rejectsWith('NOT_PROCESSED', recordScheduleAction({ studentId: STUDENT_ID, action: 'REOPENED', staff: advisor, reason: 'Why' }));
});

test('only advising students that exist have a schedule history', async (t) => {
  fakeDatabase(t, { studentType: 'Normal' });
  await rejectsWith('NOT_ADVISING_STUDENT', recordScheduleAction({ studentId: STUDENT_ID, action: 'PROCESSED', staff: advisor }));

  fakeDatabase(t, { found: false });
  await rejectsWith('STUDENT_NOT_FOUND', recordScheduleAction({ studentId: STUDENT_ID, action: 'PROCESSED', staff: advisor }));
});

test('only an Advisor or a Coordinator can be recorded as the staff member', async (t) => {
  const created = fakeDatabase(t);
  const notStaff = [
    { fullName: 'An Admin', email: 'admin@guc.edu.eg', role: 'administrator' },
    { fullName: 'A Student', email: 's@student.guc.edu.eg', role: 'student' },
    { fullName: 'A Teaching Assistant', email: 'ta@guc.edu.eg', role: 'ta', inAdvisingSystem: false },
    { fullName: 'No Email', role: 'coordinator' },
    null,
  ];
  for (const staff of notStaff) {
    await rejectsWith('INVALID_STAFF', recordScheduleAction({ studentId: STUDENT_ID, action: 'PROCESSED', staff }));
  }
  assert.equal(created.length, 0);
});

test('only PROCESSED and REOPENED can be recorded', async (t) => {
  fakeDatabase(t);
  for (const action of ['DRAFT_SAVED', 'SWAP_COMPLETED', undefined]) {
    await rejectsWith('INVALID_ACTION', recordScheduleAction({ studentId: STUDENT_ID, action, staff: advisor }));
  }
});

test('two staff members recording the same version at once get a clear conflict', async (t) => {
  fakeDatabase(t);
  stub(t, WorkflowAction, 'create', async () => { throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 }); });
  await rejectsWith('CONFLICT', recordScheduleAction({ studentId: STUDENT_ID, action: 'PROCESSED', staff: advisor }));
});

test('other database errors are passed on unchanged', async (t) => {
  fakeDatabase(t);
  stub(t, WorkflowAction, 'create', async () => { throw new Error('disk full'); });
  await assert.rejects(recordScheduleAction({ studentId: STUDENT_ID, action: 'PROCESSED', staff: advisor }), /disk full/);
});

test('the model refuses a reopening reason on anything but a REOPENED entry', async (t) => {
  fakeDatabase(t);
  const processed = new WorkflowAction({ student: STUDENT_ID, action: 'PROCESSED', reopeningReason: 'nope' });
  await assert.rejects(processed.validate(), (error) => /Only a REOPENED entry/.test(error.errors.reopeningReason.message));
  const reopened = new WorkflowAction({ student: STUDENT_ID, action: 'REOPENED', reopeningReason: 'Wrong lab group' });
  await reopened.validate();
});

// ---------- Listing ----------

test('paging reads page and pageSize, and falls back to safe values', () => {
  assert.deepEqual(readPaging({}), { page: 1, pageSize: 25 });
  assert.deepEqual(readPaging({ page: '3', pageSize: '10' }), { page: 3, pageSize: 10 });
  assert.deepEqual(readPaging({ page: '0', pageSize: '-5' }), { page: 1, pageSize: 25 });
  assert.deepEqual(readPaging({ page: 'abc', pageSize: 'xyz' }), { page: 1, pageSize: 25 });
  assert.equal(readPaging({ pageSize: '100000' }).pageSize, MAX_PAGE_SIZE);
});

test('an entry shows the student ID, action, version, staff details, time and reason', () => {
  const when = new Date('2026-11-05T10:00:00Z');
  const entry = toHistoryEntry({
    _id: 'e1', student: 's1', action: 'REOPENED', scheduleVersion: 2, completedAt: when, reopeningReason: 'Wrong lab group',
    studentDoc: { studentId: '59-2010', fullName: 'Lina Ragab' },
    performedBy: { name: 'Dr. Sara Adel', email: 'sara.adel@guc.edu.eg', role: 'Advisor' },
  });
  assert.deepEqual(entry, {
    id: 'e1',
    student: { id: 's1', studentId: '59-2010', fullName: 'Lina Ragab' },
    action: 'REOPENED',
    actionLabel: 'Reopened',
    scheduleVersion: 2,
    staff: { fullName: 'Dr. Sara Adel', email: 'sara.adel@guc.edu.eg', role: 'Advisor' },
    completedAt: when,
    reopeningReason: 'Wrong lab group',
  });
});

test('an older entry without staff, version or reason is still listed, with those left empty', () => {
  const entry = toHistoryEntry({ _id: 'e2', student: 's1', action: 'PROCESSED', completedAt: new Date(), studentDoc: { studentId: '59-2009', fullName: 'Mazen Anwar' } });
  assert.equal(entry.staff, null);
  assert.equal(entry.scheduleVersion, null);
  assert.equal(entry.reopeningReason, null);
  assert.equal(entry.actionLabel, 'Processed');
});

test('the list asks for processing and reopening of advising students only, newest first, one page at a time', async (t) => {
  let pipeline;
  stub(t, WorkflowAction, 'aggregate', async (stages) => { pipeline = stages; return [{ rows: [], total: [{ count: 53 }] }]; });

  const result = await listScheduleHistory({ page: 3, pageSize: 20 });

  assert.deepEqual(pipeline[0].$match.action, { $in: ['PROCESSED', 'REOPENED'] });
  assert.equal('student' in pipeline[0].$match, false);
  assert.equal(pipeline.find((stage) => stage.$lookup).$lookup.from, User.collection.name);
  assert.ok(pipeline.some((stage) => stage.$match?.['studentDoc.studentType'] === 'Advising'));
  assert.deepEqual(pipeline.find((stage) => stage.$sort).$sort, { completedAt: -1, _id: -1 });
  const { rows } = pipeline.find((stage) => stage.$facet).$facet;
  assert.equal(rows.find((stage) => '$skip' in stage).$skip, 40);
  assert.equal(rows.find((stage) => stage.$limit).$limit, 20);
  assert.deepEqual(result, { entries: [], page: 3, pageSize: 20, total: 53, totalPages: 3, filters: { action: null, from: null, to: null, search: null } });
});

test('listing one student limits the entries to that student', async (t) => {
  let pipeline;
  stub(t, WorkflowAction, 'aggregate', async (stages) => { pipeline = stages; return [{ rows: [], total: [] }]; });
  const result = await listScheduleHistory({ studentId: STUDENT_ID });
  assert.equal(String(pipeline[0].$match.student), STUDENT_ID);
  assert.deepEqual([result.total, result.totalPages, result.entries], [0, 1, []]);
});

test('an empty history comes back as an empty page, not an error', async (t) => {
  stub(t, WorkflowAction, 'aggregate', async () => []);
  assert.deepEqual(await listScheduleHistory(), { entries: [], page: 1, pageSize: 25, total: 0, totalPages: 1, filters: { action: null, from: null, to: null, search: null } });
});

// ---------- The endpoints ----------

test('only a coordinator or an administrator can read the history, and it cannot be changed', async (t) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'isolated-test-secret';
  t.after(() => { if (previousSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = previousSecret; });

  const accounts = [
    { _id: '670000000000000000000021', fullName: 'Test Coordinator', email: 'c@guc.edu.eg', role: 'coordinator', isActive: true },
    { _id: '670000000000000000000022', fullName: 'Test Admin', email: 'a@guc.edu.eg', role: 'administrator', isActive: true },
    { _id: '670000000000000000000023', fullName: 'Test Advisor', email: 'ta@guc.edu.eg', role: 'ta', inAdvisingSystem: true, isActive: true },
    { _id: '670000000000000000000024', fullName: 'Test Student', email: 's@student.guc.edu.eg', role: 'student', isActive: true },
  ];
  const [coordinatorAccount, administratorAccount, advisorAccount, studentAccount] = accounts;
  stub(t, User, 'findById', (id) => ({ select: async () => accounts.find((account) => account._id === String(id)) }));

  const sampleRow = {
    _id: 'e1', student: 's1', action: 'PROCESSED', scheduleVersion: 1, completedAt: new Date('2026-11-05T10:00:00Z'),
    studentDoc: { studentId: '59-2009', fullName: 'Mazen Anwar' },
    performedBy: { name: 'Dr. Sara Adel', email: 'sara.adel@guc.edu.eg', role: 'Advisor' },
  };
  let lastPipeline;
  stub(t, WorkflowAction, 'aggregate', async (stages) => { lastPipeline = stages; return [{ rows: [sampleRow], total: [{ count: 1 }] }]; });

  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = (path, account, method = 'GET') => fetch(base + path, {
    method,
    headers: account ? { Authorization: `Bearer ${jwt.sign({ id: account._id }, process.env.JWT_SECRET)}` } : {},
  });

  await t.test('no token, an advisor and a student are refused', async () => {
    assert.equal((await call('/api/students/schedule-history')).status, 401);
    assert.equal((await call('/api/students/schedule-history', advisorAccount)).status, 403);
    assert.equal((await call('/api/students/schedule-history', studentAccount)).status, 403);
  });

  await t.test('a coordinator and an administrator both get the entries with every required field', async () => {
    for (const account of [coordinatorAccount, administratorAccount]) {
      const response = await call('/api/students/schedule-history', account);
      assert.equal(response.status, 200);
      const data = await response.json();
      assert.deepEqual({ page: data.page, pageSize: data.pageSize, total: data.total, totalPages: data.totalPages }, { page: 1, pageSize: 25, total: 1, totalPages: 1 });
      const [entry] = data.entries;
      assert.equal(entry.student.studentId, '59-2009');
      assert.equal(entry.action, 'PROCESSED');
      assert.equal(entry.scheduleVersion, 1);
      assert.deepEqual(entry.staff, { fullName: 'Dr. Sara Adel', email: 'sara.adel@guc.edu.eg', role: 'Advisor' });
      assert.equal(entry.completedAt, '2026-11-05T10:00:00.000Z');
      assert.equal(entry.reopeningReason, null);
    }
  });

  await t.test('page and pageSize in the address are used, and bad values fall back', async () => {
    await call('/api/students/schedule-history?page=2&pageSize=10', coordinatorAccount);
    const { rows } = lastPipeline.find((stage) => stage.$facet).$facet;
    assert.equal(rows.find((stage) => '$skip' in stage).$skip, 10);
    assert.equal(rows.find((stage) => stage.$limit).$limit, 10);

    assert.equal((await call('/api/students/schedule-history?page=abc&pageSize=-1', coordinatorAccount)).status, 200);
    const fallback = lastPipeline.find((stage) => stage.$facet).$facet.rows;
    assert.equal(fallback.find((stage) => '$skip' in stage).$skip, 0);
    assert.equal(fallback.find((stage) => stage.$limit).$limit, 25);
  });

  await t.test('there is no way to add, change or delete an entry', async () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      assert.equal((await call('/api/students/schedule-history', coordinatorAccount, method)).status, 404, method);
      assert.equal((await call('/api/students/schedule-history/e1', coordinatorAccount, method)).status, 404, method);
    }
  });
});

test("a student's details include their schedule history, for advising students only", async (t) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'isolated-test-secret';
  t.after(() => { if (previousSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = previousSecret; });

  const coordinatorAccount = { _id: '670000000000000000000031', fullName: 'Test Coordinator', email: 'c@guc.edu.eg', role: 'coordinator', isActive: true };
  stub(t, User, 'findById', () => ({ select: async () => coordinatorAccount }));

  const students = {
    advising: { _id: '670000000000000000000041', fullName: 'Lina Ragab', email: 'lina@student.guc.edu.eg', studentId: '59-2010', studentType: 'Advising', major: 'CS', currentSemester: 5, isActive: true },
    normal: { _id: '670000000000000000000042', fullName: 'Hana Zaki', email: 'hana@student.guc.edu.eg', studentId: '59-1001', studentType: 'Normal', major: 'CS', currentSemester: 3, isActive: true },
  };
  stub(t, Student, 'findOne', ({ _id: id }) => ({ populate: () => ({ lean: async () => Object.values(students).find((student) => student._id === String(id)) }) }));
  stub(t, WorkflowAction, 'find', () => ({ sort: () => ({ lean: async () => [] }) }));
  const pipelines = [];
  const row = { _id: 'e1', student: students.advising._id, action: 'REOPENED', scheduleVersion: 1, completedAt: new Date(), reopeningReason: 'Wrong lab group', studentDoc: { studentId: '59-2010', fullName: 'Lina Ragab' }, performedBy: { name: 'Dr. Sara Adel', email: 'sara.adel@guc.edu.eg', role: 'Advisor' } };
  stub(t, WorkflowAction, 'aggregate', async (stages) => { pipelines.push(stages); return [{ rows: [row], total: [{ count: 1 }] }]; });

  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const get = (id) => fetch(`http://127.0.0.1:${server.address().port}/api/students/${id}`, {
    headers: { Authorization: `Bearer ${jwt.sign({ id: coordinatorAccount._id }, process.env.JWT_SECRET)}` },
  }).then((response) => response.json());

  const advising = await get(students.advising._id);
  assert.equal(advising.scheduleHistory.length, 1);
  assert.equal(advising.scheduleHistory[0].reopeningReason, 'Wrong lab group');
  assert.equal(String(pipelines[0][0].$match.student), students.advising._id);

  pipelines.length = 0;
  const normal = await get(students.normal._id);
  assert.deepEqual(normal.scheduleHistory, []);
  assert.equal(pipelines.length, 0);
});
