const { test } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const WorkflowAction = require('../models/WorkflowAction');
const {
  listScheduleHistory, readFilters, filterStages, startOfCairoDay, ScheduleHistoryError,
} = require('../services/scheduleHistory');
const app = require('../src/app');

// Req 124: filter the schedule history by action type and date range (Cairo days, both ends included).

function stub(t, target, name, implementation) {
  const original = target[name];
  target[name] = implementation;
  t.after(() => { target[name] = original; });
}

// Applies the filter conditions our code builds to a list of entries, the way the database would,
// so the tests can check which entries each filter keeps.
function applyFilters(entries, filters) {
  const [stage] = filterStages(filters);
  if (!stage) return entries;
  const holds = (entry, condition) => Object.entries(condition).every(([field, wanted]) => {
    if (field === 'completedAt') {
      return (wanted.$gte === undefined || entry.completedAt >= wanted.$gte) && (wanted.$lt === undefined || entry.completedAt < wanted.$lt);
    }
    return entry[field] === wanted;
  });
  return entries.filter((entry) => stage.$match.$and.every((condition) => holds(entry, condition)));
}
const names = (entries) => entries.map((entry) => entry.id);

const at = (iso) => new Date(iso);
// Winter, so Cairo is 2 hours ahead of UTC: Cairo's 10 January runs from 09 January 22:00 UTC to 10 January 22:00 UTC.
const ENTRIES = [
  { id: 'e1', action: 'PROCESSED', completedAt: at('2026-01-09T21:59:59.999Z') }, // last millisecond of 9 January, Cairo
  { id: 'e2', action: 'PROCESSED', completedAt: at('2026-01-09T22:00:00.000Z') }, // first millisecond of 10 January, Cairo
  { id: 'e3', action: 'REOPENED', completedAt: at('2026-01-10T21:59:59.999Z') }, // last millisecond of 10 January, Cairo
  { id: 'e4', action: 'PROCESSED', completedAt: at('2026-01-10T22:00:00.000Z') }, // first millisecond of 11 January, Cairo
  { id: 'e5', action: 'REOPENED', completedAt: at('2026-01-10T23:30:00.000Z') }, // still 10 January in UTC, but 11 January 01:30 in Cairo
];

// ---------- Reading the filters ----------

test('with nothing given there are no filters and no filter stage', () => {
  for (const query of [{}, { action: '', from: '', to: '' }, { action: 'all' }, { action: 'ALL' }, { action: '  ' }]) {
    const filters = readFilters(query);
    assert.equal(filters.action, undefined);
    assert.equal(filters.from, undefined);
    assert.equal(filters.until, undefined);
    assert.deepEqual(filterStages(filters), []);
  }
  assert.deepEqual(filterStages(), []);
});

test('an action type is read in any letter case', () => {
  assert.equal(readFilters({ action: 'processed' }).action, 'PROCESSED');
  assert.equal(readFilters({ action: 'Reopened' }).action, 'REOPENED');
  assert.equal(readFilters({ action: ' REOPENED ' }).action, 'REOPENED');
});

// ---------- Each filter alone ----------

test('the action type filter alone keeps only that action', () => {
  assert.deepEqual(names(applyFilters(ENTRIES, readFilters({ action: 'reopened' }))), ['e3', 'e5']);
  assert.deepEqual(names(applyFilters(ENTRIES, readFilters({ action: 'processed' }))), ['e1', 'e2', 'e4']);
});

test('a from date alone keeps that whole day and everything after it', () => {
  assert.deepEqual(names(applyFilters(ENTRIES, readFilters({ from: '2026-01-10' }))), ['e2', 'e3', 'e4', 'e5']);
});

test('a to date alone keeps that whole day and everything before it', () => {
  assert.deepEqual(names(applyFilters(ENTRIES, readFilters({ to: '2026-01-10' }))), ['e1', 'e2', 'e3']);
});

// ---------- Both together ----------

test('the action type and the date range work together, and every condition must hold', () => {
  assert.deepEqual(names(applyFilters(ENTRIES, readFilters({ action: 'processed', from: '2026-01-10', to: '2026-01-10' }))), ['e2']);
  assert.deepEqual(names(applyFilters(ENTRIES, readFilters({ action: 'reopened', from: '2026-01-10', to: '2026-01-11' }))), ['e3', 'e5']);
  assert.deepEqual(names(applyFilters(ENTRIES, readFilters({ action: 'reopened', to: '2026-01-09' }))), []);
  assert.equal(filterStages(readFilters({ action: 'reopened', from: '2026-01-10', to: '2026-01-11' }))[0].$match.$and.length, 3);
});

// ---------- Inclusive end days, in Cairo time ----------

test('both end days are included in full: from and to the same day is one whole Cairo day', () => {
  const day = applyFilters(ENTRIES, readFilters({ from: '2026-01-10', to: '2026-01-10' }));
  assert.deepEqual(names(day), ['e2', 'e3']);
  // The first and the very last millisecond of the day are both inside it.
  assert.ok(day.some((entry) => entry.completedAt.toISOString() === '2026-01-09T22:00:00.000Z'));
  assert.ok(day.some((entry) => entry.completedAt.toISOString() === '2026-01-10T21:59:59.999Z'));
});

test('days follow Cairo time, not UTC', () => {
  // e5 is 23:30 on 10 January in UTC, but already 11 January in Cairo.
  assert.equal(names(applyFilters(ENTRIES, readFilters({ to: '2026-01-10' }))).includes('e5'), false);
  assert.equal(names(applyFilters(ENTRIES, readFilters({ from: '2026-01-11', to: '2026-01-11' }))).includes('e5'), true);
});

test('Cairo day boundaries are right in winter, in summer and on the days the clocks change', () => {
  const iso = (...ymd) => startOfCairoDay(...ymd).toISOString();
  assert.equal(iso(2026, 1, 10), '2026-01-09T22:00:00.000Z'); // winter: UTC+2
  assert.equal(iso(2026, 7, 10), '2026-07-09T21:00:00.000Z'); // summer: UTC+3
  // The clocks go forward at midnight on 24 April 2026, so that day starts at 01:00 (22:00 UTC the day before).
  assert.equal(iso(2026, 4, 24), '2026-04-23T22:00:00.000Z');
  assert.equal(iso(2026, 4, 25), '2026-04-24T21:00:00.000Z');
  // The clocks go back at the end of 29 October 2026, so 30 October starts at UTC+2.
  assert.equal(iso(2026, 10, 29), '2026-10-28T21:00:00.000Z');
  assert.equal(iso(2026, 10, 30), '2026-10-29T22:00:00.000Z');
});

test('the end of the month and the end of the year roll over correctly', () => {
  assert.equal(readFilters({ to: '2026-01-31' }).until.toISOString(), '2026-01-31T22:00:00.000Z'); // 1 February, 00:00 Cairo
  assert.equal(readFilters({ to: '2026-12-31' }).until.toISOString(), '2026-12-31T22:00:00.000Z'); // 1 January, 00:00 Cairo
  assert.equal(readFilters({ to: '2028-02-29' }).until.toISOString(), '2028-02-29T22:00:00.000Z'); // a leap day is a real day
});

// ---------- Bad input ----------

const rejects = (query, message) => assert.throws(() => readFilters(query), (error) => {
  assert.ok(error instanceof ScheduleHistoryError);
  assert.equal(error.code, 'INVALID_FILTER');
  assert.match(error.message, message);
  return true;
});

test('a from date after the to date is refused with a clear message', () => {
  rejects({ from: '2026-01-11', to: '2026-01-10' }, /from date must be on or before the to date/);
  rejects({ from: '2027-01-01', to: '2026-12-31' }, /from date must be on or before the to date/);
  readFilters({ from: '2026-01-10', to: '2026-01-10' }); // the same day is fine
});

test('a date that is not a real day is refused', () => {
  for (const bad of ['2026-13-01', '2026-02-30', '2026-02-29', '05/11/2026', '2026-1-5', 'abc', '2026-11-05T10:00', '0001-01-01']) {
    rejects({ from: bad }, /from date must be a real date/);
    rejects({ to: bad }, /to date must be a real date/);
  }
});

test('an unknown action type is refused, not ignored', () => {
  rejects({ action: 'deleted' }, /Unknown action type "deleted"\. Choose Processed or Reopened/);
  rejects({ action: 'DRAFT_SAVED' }, /Unknown action type/);
  rejects({ action: 'x'.repeat(500) }, /Unknown action type "x{40}"/); // a long value is cut short in the message
});

test('giving the same parameter twice is refused', () => {
  rejects({ action: ['processed', 'reopened'] }, /Give only one action type/);
  rejects({ from: ['2026-01-01', '2026-01-02'] }, /Give only one from date/);
  rejects({ to: { $gt: '' } }, /Give only one to date/);
});

// ---------- In the query, with paging ----------

test('the filter is applied after the advising-student check and before the count, so totals and pages follow it', async (t) => {
  let pipeline;
  stub(t, WorkflowAction, 'aggregate', async (stages) => { pipeline = stages; return [{ rows: [], total: [{ count: 7 }] }]; });

  const filters = readFilters({ action: 'reopened', from: '2026-01-10', to: '2026-01-11' });
  const result = await listScheduleHistory({ page: 2, pageSize: 3, filters });

  const positionOf = (predicate) => pipeline.findIndex(predicate);
  const advising = positionOf((stage) => stage.$match?.['studentDoc.studentType'] === 'Advising');
  const filter = positionOf((stage) => stage.$match?.$and);
  const sort = positionOf((stage) => stage.$sort);
  const facet = positionOf((stage) => stage.$facet);
  assert.ok(advising >= 0 && filter > advising && sort > filter && facet > sort, 'the filter must come before sorting, paging and counting');

  const conditions = pipeline[filter].$match.$and;
  assert.deepEqual(conditions[0], { action: 'REOPENED' });
  assert.deepEqual(conditions[1], { completedAt: { $gte: new Date('2026-01-09T22:00:00.000Z') } });
  assert.deepEqual(conditions[2], { completedAt: { $lt: new Date('2026-01-11T22:00:00.000Z') } });

  const { rows, total } = pipeline[facet].$facet;
  assert.equal(rows.find((stage) => '$skip' in stage).$skip, 3);
  assert.equal(rows.find((stage) => '$limit' in stage).$limit, 3);
  assert.deepEqual(total, [{ $count: 'count' }]);
  assert.deepEqual(result, { entries: [], page: 2, pageSize: 3, total: 7, totalPages: 3, filters: { action: 'REOPENED', from: '2026-01-10', to: '2026-01-11', search: null } });
});

test('a filter that matches nothing returns an empty page, not an error', async (t) => {
  stub(t, WorkflowAction, 'aggregate', async () => [{ rows: [], total: [] }]);
  const result = await listScheduleHistory({ filters: readFilters({ action: 'reopened', to: '2020-01-01' }) });
  assert.deepEqual([result.entries, result.total, result.totalPages], [[], 0, 1]);
});

test('without filters the query has no filter stage, and one student can still be listed', async (t) => {
  let pipeline;
  stub(t, WorkflowAction, 'aggregate', async (stages) => { pipeline = stages; return [{ rows: [], total: [] }]; });
  await listScheduleHistory({ studentId: '670000000000000000000099' });
  assert.equal(pipeline.some((stage) => stage.$match?.$and), false);
});

// ---------- Through the endpoint ----------

test('the endpoint filters, pages with the filters on, and refuses bad input with a message', async (t) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'isolated-test-secret';
  t.after(() => { if (previousSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = previousSecret; });

  const coordinator = { _id: '670000000000000000000051', fullName: 'Test Coordinator', email: 'c@guc.edu.eg', role: 'coordinator', isActive: true };
  const administrator = { _id: '670000000000000000000052', fullName: 'Test Admin', email: 'a@guc.edu.eg', role: 'administrator', isActive: true };
  const accounts = [coordinator, administrator];
  stub(t, User, 'findById', (id) => ({ select: async () => accounts.find((account) => account._id === String(id)) }));

  let pipelines = [];
  stub(t, WorkflowAction, 'aggregate', async (stages) => { pipelines.push(stages); return [{ rows: [], total: [{ count: 40 }] }]; });

  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const get = (query, account = coordinator) => fetch(`http://127.0.0.1:${server.address().port}/api/students/schedule-history${query}`, {
    headers: { Authorization: `Bearer ${jwt.sign({ id: account._id }, process.env.JWT_SECRET)}` },
  });

  await t.test('a valid filter answers 200, echoes what was applied, and the totals are the filtered totals', async () => {
    const response = await get('?action=Reopened&from=2026-01-10&to=2026-01-11&page=2&pageSize=10');
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.deepEqual(data.filters, { action: 'REOPENED', from: '2026-01-10', to: '2026-01-11', search: null });
    assert.deepEqual([data.page, data.pageSize, data.total, data.totalPages], [2, 10, 40, 4]);
    const sent = pipelines.at(-1);
    assert.equal(sent.find((stage) => stage.$match?.$and).$match.$and.length, 3);
    assert.equal(sent.find((stage) => stage.$facet).$facet.rows.find((stage) => '$skip' in stage).$skip, 10);
  });

  await t.test('administrators can filter too', async () => {
    assert.equal((await get('?action=processed', administrator)).status, 200);
  });

  await t.test('no parameters, or empty ones, mean no filters', async () => {
    for (const query of ['', '?action=&from=&to=', '?action=all']) {
      pipelines = [];
      const response = await get(query);
      assert.equal(response.status, 200, query);
      assert.deepEqual((await response.json()).filters, { action: null, from: null, to: null, search: null });
      assert.equal(pipelines[0].some((stage) => stage.$match?.$and), false);
    }
  });

  await t.test('a bad range answers 400 with a message and never reaches the database', async () => {
    pipelines = [];
    const response = await get('?from=2026-01-11&to=2026-01-10');
    assert.equal(response.status, 400);
    assert.match((await response.json()).message, /from date must be on or before the to date/);
    assert.equal(pipelines.length, 0);
  });

  await t.test('an unknown action type or a date that is not real answers 400 with a message', async () => {
    pipelines = [];
    const unknown = await get('?action=deleted');
    assert.equal(unknown.status, 400);
    assert.match((await unknown.json()).message, /Unknown action type "deleted"/);
    const badDate = await get('?from=2026-02-30');
    assert.equal(badDate.status, 400);
    assert.match((await badDate.json()).message, /from date must be a real date/);
    assert.equal((await get('?action=a&action=b')).status, 400);
    assert.equal(pipelines.length, 0);
  });
});
