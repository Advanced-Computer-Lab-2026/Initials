const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { buildPendingWork } = require('../services/studentWorkflow');
const { registerRequestSource, getPendingRequests, clearRequestSources } = require('../services/pendingRequests');
const { PENDING_REQUEST_TYPES } = require('../utils/enums');

const sara = { name: 'Dr. Sara Adel', email: 'sara.adel@guc.edu.eg' };
const row = (id, studentType, advisor, blockingStep) => ({ id, fullName: `Student ${id}`, studentId: `58-${id}`, studentType, advisor, workflowStatus: 'Draft', blockingStep });
const ROWS = [
  row('1', 'Normal', null, null),
  row('2', 'Normal', null, 'Swap request completion'),
  row('3', 'Advising', sara, 'Student reviews schedule'),
  row('4', 'Advising', null, 'Advisor drafts schedule'),
];

beforeEach(() => clearRequestSources());

test('with no request sources registered there are no pending requests', async () => {
  assert.deepEqual(await getPendingRequests(), { requests: [], failed: [] });
});

test('a registered source is loaded and its requests are tagged with the request type', async () => {
  registerRequestSource('Slot Change', async () => [{ id: 'r1', student: '3', submittedAt: new Date('2026-01-01') }]);
  const { requests, failed } = await getPendingRequests();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].requestType, 'Slot Change');
  assert.deepEqual(failed, []);
});

test('one failing source is reported and does not stop the others', async () => {
  const quiet = console.error;
  console.error = () => {};
  try {
    registerRequestSource('Exit Exam', async () => { throw new Error('boom'); });
    registerRequestSource('Slot Change', async () => [{ id: 'r1', student: '3' }]);
    const { requests, failed } = await getPendingRequests();
    assert.deepEqual(failed, ['Exit Exam']);
    assert.equal(requests.length, 1);
  } finally {
    console.error = quiet;
  }
});

test('registering needs a type name and a loader function', () => {
  assert.throws(() => registerRequestSource('', async () => []), TypeError);
  assert.throws(() => registerRequestSource('Slot Change', null), TypeError);
});

test('with no requests, every group still lists its students and the request types all show zero', () => {
  const { summary, groups } = buildPendingWork(ROWS, []);
  assert.deepEqual(summary, { studentCount: 4, blockedCount: 3, requestCount: 0 });
  assert.deepEqual(groups.studentType.map((g) => [g.key, g.students.length]), [['Normal', 2], ['Advising', 2]]);
  assert.deepEqual(groups.requestType.map((g) => g.key), PENDING_REQUEST_TYPES);
  assert.ok(groups.requestType.every((g) => g.requestCount === 0));
});

test('advisor groups are sorted by name with "No advisor" last', () => {
  const { groups } = buildPendingWork(ROWS, []);
  assert.deepEqual(groups.advisor.map((g) => g.key), ['Dr. Sara Adel', 'No advisor']);
  assert.equal(groups.advisor[1].students.length, 3);
});

test('blocked students are counted per group', () => {
  const { groups } = buildPendingWork(ROWS, []);
  assert.deepEqual(groups.studentType.map((g) => g.blockedCount), [1, 2]);
});

test('requests are grouped by type, student type and advisor, and counted on the student', () => {
  const requests = [
    { id: 'r1', requestType: 'Slot Change', student: '3' },
    { id: 'r2', requestType: 'Slot Change', student: '4' },
    { id: 'r3', requestType: 'Extra Hours', student: '3' },
  ];
  const { summary, groups } = buildPendingWork(ROWS, requests);
  assert.equal(summary.requestCount, 3);
  assert.equal(groups.requestType.find((g) => g.key === 'Slot Change').requests.length, 2);
  assert.equal(groups.studentType.find((g) => g.key === 'Advising').requestCount, 3);
  assert.equal(groups.advisor.find((g) => g.key === 'Dr. Sara Adel').requestCount, 2);
  const studentThree = groups.advisor[0].students.find((s) => s.id === '3');
  assert.equal(studentThree.pendingRequestCount, 2);
});

test('a request from an unknown student is dropped, and an unlisted request type is still shown', () => {
  const requests = [
    { id: 'r1', requestType: 'Slot Change', student: 'missing' },
    { id: 'r2', requestType: 'Brand New Type', student: '3' },
  ];
  const { summary, groups } = buildPendingWork(ROWS, requests);
  assert.equal(summary.requestCount, 1);
  assert.equal(groups.requestType.at(-1).key, 'Brand New Type');
});

test('the pending-work seed has a sample student for every workflow status', () => {
  const { buildSamples } = require('../seed/pendingWorkSamples');
  const { getWorkflowState, getStatuses } = require('../services/workflowStatus');
  const samples = buildSamples();

  for (const type of ['Normal', 'Advising']) {
    const seeded = new Set(samples
      .filter((s) => s.student.studentType === type)
      .map((s) => getWorkflowState(type, s.actions.at(-1)).status ?? 'No schedule yet'));
    const expected = [...getStatuses(type), ...(type === 'Normal' ? ['No schedule yet'] : [])];
    assert.deepEqual([...seeded].sort(), [...new Set(expected)].sort());
  }
  assert.equal(new Set(samples.map((s) => s.student.studentId)).size, samples.length);
});

test('the seed schedule actions alternate, starting with PROCESSED, so every entry can be recorded', () => {
  const { buildSamples } = require('../seed/pendingWorkSamples');
  let total = 0;
  for (const { student, actions } of buildSamples()) {
    const scheduleActions = actions.filter((action) => action === 'PROCESSED' || action === 'REOPENED');
    scheduleActions.forEach((action, i) => assert.equal(action, i % 2 === 0 ? 'PROCESSED' : 'REOPENED', student.studentId));
    if (scheduleActions.length > 0) assert.equal(student.studentType, 'Advising');
    total += scheduleActions.length;
  }
  assert.ok(total >= 8);
});
