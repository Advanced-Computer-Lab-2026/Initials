const { test } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const WorkflowAction = require('../models/WorkflowAction');
const { listScheduleHistory, readFilters, filterStages, ScheduleHistoryError } = require('../services/scheduleHistory');
const app = require('../src/app');

// Req 125: search the schedule history by student ID, or staff member's name or GUC email.

function stub(t, target, name, implementation) {
  const original = target[name];
  target[name] = implementation;
  t.after(() => { target[name] = original; });
}

// Checks one entry against one condition the way the database would, for the kinds of condition the filter
// stage builds: equality, a date range, $or, and $regex with options (read through real regular expressions).
function matches(entry, condition) {
  return Object.entries(condition).every(([field, wanted]) => {
    if (field === '$or') return wanted.some((part) => matches(entry, part));
    if (field === '$and') return wanted.every((part) => matches(entry, part));
    const value = field.split('.').reduce((current, key) => current?.[key], entry);
    if (wanted instanceof Date) return value?.getTime() === wanted.getTime();
    if (wanted && typeof wanted === 'object') {
      if ('$regex' in wanted) return typeof value === 'string' && new RegExp(wanted.$regex, wanted.$options).test(value);
      return (wanted.$gte === undefined || value >= wanted.$gte) && (wanted.$lt === undefined || value < wanted.$lt);
    }
    return value === wanted;
  });
}
function applyFilters(entries, query) {
  const [stage] = filterStages(readFilters(query));
  return stage ? entries.filter((entry) => matches(entry, stage.$match)) : entries;
}
const ids = (entries) => entries.map((entry) => entry.id);
const search = (q, others = {}) => ids(applyFilters(ENTRIES, { q, ...others }));

const staff = {
  sara: { name: 'Dr. Sara Adel', email: 'sara.adel@guc.edu.eg', role: 'Advisor' },
  ahmed: { name: 'Dr. Ahmed Fathy', email: 'ahmed.fathy@guc.edu.eg', role: 'Advisor' },
  mona: { name: 'Dr. Mona Abdelrahman', email: 'mona.abdelrahman@guc.edu.eg', role: 'Coordinator' },
  // Names and emails with characters that mean something in a regular expression.
  oneil: { name: "Dr. O'Neil (Acting)", email: 'oneil+acting@guc.edu.eg', role: 'Advisor' },
};
const entry = (id, studentId, studentName, performedBy, action, completedAt) => ({ id, studentDoc: { studentId, fullName: studentName }, performedBy, action, completedAt: new Date(completedAt) });
const ENTRIES = [
  entry('a1', '59-2010', 'Lina Ragab', staff.sara, 'REOPENED', '2026-01-10T10:00:00Z'),
  entry('a2', '59-2011', 'Basma Kamel', staff.ahmed, 'PROCESSED', '2026-01-11T10:00:00Z'),
  entry('a3', '59-2012', 'Wael Darwish', staff.mona, 'PROCESSED', '2026-01-12T10:00:00Z'),
  entry('a4', '58-3001', 'Hana Zaki', staff.oneil, 'REOPENED', '2026-01-12T12:00:00Z'),
  entry('a5', '59-2013', 'Mazen Anwar', undefined, 'PROCESSED', '2026-01-13T10:00:00Z'), // an older entry with no staff recorded
  entry('a6', '59-2010', 'Lina Ragab', staff.sara, 'PROCESSED', '2026-01-09T10:00:00Z'),
];

// ---------- What is searched ----------

test('searching by student ID finds that student, whole or in part', () => {
  assert.deepEqual(search('59-2011'), ['a2']);
  assert.deepEqual(search('59-2010'), ['a1', 'a6']); // every entry of that student
  assert.deepEqual(search('2012'), ['a3']);
  assert.deepEqual(search('58-'), ['a4']);
});

test('searching by staff full name finds that staff member, whole or in part', () => {
  assert.deepEqual(search('Dr. Sara Adel'), ['a1', 'a6']);
  assert.deepEqual(search('Fathy'), ['a2']);
  assert.deepEqual(search('abdel'), ['a3']);
  assert.deepEqual(search('Dr.'), ['a1', 'a2', 'a3', 'a4', 'a6']);
});

test('searching by staff GUC email finds that staff member, whole or in part', () => {
  assert.deepEqual(search('ahmed.fathy@guc.edu.eg'), ['a2']);
  assert.deepEqual(search('mona.abd'), ['a3']);
  assert.deepEqual(search('@guc.edu.eg'), ['a1', 'a2', 'a3', 'a4', 'a6']);
});

test('only the student ID, staff name and staff email are searched', () => {
  assert.deepEqual(search('Lina'), []); // the student's own name is not searched
  assert.deepEqual(search('Ragab'), []);
  assert.deepEqual(search('Advisor'), []); // neither is the staff role
  assert.deepEqual(search('Coordinator'), []);
});

test('an older entry with no staff recorded is found by its student ID and never breaks a search', () => {
  assert.deepEqual(search('59-2013'), ['a5']);
  assert.deepEqual(search('sara'), ['a1', 'a6']);
});

// ---------- Matching rules ----------

test('matching ignores upper and lower case', () => {
  const expected = ['a1', 'a6'];
  for (const text of ['sara', 'SARA', 'sArA', 'Sara.Adel@GUC.EDU.EG', 'DR. SARA ADEL']) assert.deepEqual(search(text), expected, text);
});

test('spaces around the text are ignored, and spaces inside it are kept', () => {
  assert.deepEqual(search('   sara   '), ['a1', 'a6']);
  assert.deepEqual(search('\t59-2011\n'), ['a2']);
  assert.deepEqual(search('Sara Adel'), ['a1', 'a6']);
  assert.deepEqual(search('SaraAdel'), []); // a space inside the text counts
});

test('empty or blank search text means no search', () => {
  for (const q of [undefined, '', '   ']) {
    assert.deepEqual(readFilters({ q }).search, undefined);
    assert.deepEqual(filterStages(readFilters({ q })), []);
    assert.equal(search(q).length, ENTRIES.length);
  }
});

test('search text with no match gives no entries', () => {
  assert.deepEqual(search('zzz'), []);
});

// ---------- Special characters ----------

test('special characters are matched as themselves, never as a pattern', () => {
  assert.deepEqual(search('(Acting)'), ['a4']);
  assert.deepEqual(search("O'Neil"), ['a4']);
  assert.deepEqual(search('oneil+acting'), ['a4']); // + is not "one or more"
  assert.deepEqual(search('sara.adel'), ['a1', 'a6']);
  assert.deepEqual(search('sara_adel'), []);
  assert.deepEqual(search('sara-adel'), []);
});

test('a dot, star or other pattern character does not match everything', () => {
  for (const text of ['.', '.*', '.+', '^', '$', '|', '\\', '[a-z]', '[', ']', '(', ')', '{1}', '?', '*', 'sara|ahmed', '^59', '2010$', 'a.b']) {
    const found = search(text);
    assert.ok(found.length < ENTRIES.length, `"${text}" must not match every entry`);
  }
  assert.deepEqual(search('.*'), []);
  assert.deepEqual(search('sara|ahmed'), []); // | is just a character here
  assert.deepEqual(search('^59'), []);
  assert.deepEqual(search('2010$'), []);
});

test('text that would be an invalid pattern is fine, and a pattern built to run forever is harmless', () => {
  for (const text of ['(', '[', '*', '+', '?', '\\', '(?<', '(a+)+$', '(a|aa)+$', 'a{1,', '\\1']) {
    const [stage] = filterStages(readFilters({ q: text }));
    const { $regex, $options } = stage.$match.$and[0].$or[0]['studentDoc.studentId'];
    assert.doesNotThrow(() => new RegExp($regex, $options), text);
  }
  const started = Date.now();
  applyFilters(ENTRIES, { q: '(a+)+$' });
  assert.ok(Date.now() - started < 200);
});

test('the pattern sent to the database is the text with every special character escaped', () => {
  const regexFor = (q) => filterStages(readFilters({ q }))[0].$match.$and[0].$or[0]['studentDoc.studentId'];
  assert.deepEqual(regexFor('a.b'), { $regex: 'a\\.b', $options: 'i' });
  assert.deepEqual(regexFor('(x)+'), { $regex: '\\(x\\)\\+', $options: 'i' });
  assert.deepEqual(regexFor('a\\b'), { $regex: 'a\\\\b', $options: 'i' });
  assert.deepEqual(regexFor('59-2010'), { $regex: '59-2010', $options: 'i' });
});

// ---------- Combined with the filters ----------

test('a search and an action type must both hold', () => {
  assert.deepEqual(search('sara', { action: 'reopened' }), ['a1']);
  assert.deepEqual(search('sara', { action: 'processed' }), ['a6']);
  assert.deepEqual(search('ahmed', { action: 'reopened' }), []);
  assert.deepEqual(search('dr.', { action: 'reopened' }), ['a1', 'a4']);
});

test('a search and a date range must both hold, with both end days included', () => {
  assert.deepEqual(search('sara', { from: '2026-01-10' }), ['a1']);
  assert.deepEqual(search('sara', { to: '2026-01-09' }), ['a6']);
  assert.deepEqual(search('sara', { from: '2026-01-09', to: '2026-01-10' }), ['a1', 'a6']);
  assert.deepEqual(search('dr.', { from: '2026-01-12', to: '2026-01-12' }), ['a3', 'a4']);
  assert.deepEqual(search('sara', { from: '2026-01-11' }), []);
});

test('a search, an action type and a date range all together', () => {
  assert.deepEqual(search('dr.', { action: 'reopened', from: '2026-01-12', to: '2026-01-12' }), ['a4']);
  assert.deepEqual(search('dr.', { action: 'processed', from: '2026-01-12', to: '2026-01-12' }), ['a3']);
  assert.deepEqual(search('sara', { action: 'processed', from: '2026-01-10' }), []);
  const [stage] = filterStages(readFilters({ q: 'sara', action: 'reopened', from: '2026-01-10', to: '2026-01-12' }));
  assert.equal(stage.$match.$and.length, 4);
});

test('the search is one condition among the others, so it combines without changing them', () => {
  const [stage] = filterStages(readFilters({ q: 'sara', action: 'processed' }));
  assert.deepEqual(stage.$match.$and[0], { action: 'PROCESSED' });
  assert.deepEqual(Object.keys(stage.$match.$and[1]), ['$or']);
  assert.deepEqual(stage.$match.$and[1].$or.map((part) => Object.keys(part)[0]), ['studentDoc.studentId', 'performedBy.name', 'performedBy.email']);
});

// ---------- Reading the search text ----------

test('the search text is trimmed and otherwise kept exactly as typed', () => {
  assert.equal(readFilters({ q: '  Sara  Adel ' }).search, 'Sara  Adel');
  assert.equal(readFilters({ q: '(a+)+$' }).search, '(a+)+$');
});

test('search text of 100 characters is accepted and longer is refused with a message', () => {
  assert.equal(readFilters({ q: 'x'.repeat(100) }).search.length, 100);
  assert.throws(() => readFilters({ q: 'x'.repeat(101) }), (error) => error instanceof ScheduleHistoryError && error.code === 'INVALID_FILTER' && /too long.*100 characters/.test(error.message));
  assert.equal(readFilters({ q: ` ${'x'.repeat(100)} ` }).search.length, 100); // the spaces do not count
});

test('giving the search text twice is refused', () => {
  assert.throws(() => readFilters({ q: ['a', 'b'] }), (error) => error.code === 'INVALID_FILTER' && /Give only one search text/.test(error.message));
  assert.throws(() => readFilters({ q: { $ne: '' } }), (error) => error.code === 'INVALID_FILTER');
});

// ---------- In the query, with paging ----------

test('the search is applied after the advising-student check and before the count, so totals and pages follow it', async (t) => {
  let pipeline;
  stub(t, WorkflowAction, 'aggregate', async (stages) => { pipeline = stages; return [{ rows: [], total: [{ count: 12 }] }]; });

  const result = await listScheduleHistory({ page: 2, pageSize: 5, filters: readFilters({ q: 'sara', action: 'reopened' }) });

  const positionOf = (predicate) => pipeline.findIndex(predicate);
  const lookup = positionOf((stage) => stage.$lookup);
  const advising = positionOf((stage) => stage.$match?.['studentDoc.studentType'] === 'Advising');
  const filter = positionOf((stage) => stage.$match?.$and);
  const sort = positionOf((stage) => stage.$sort);
  const facet = positionOf((stage) => stage.$facet);
  assert.ok(lookup >= 0 && advising > lookup && filter > advising && sort > filter && facet > sort, 'the student must be attached before the search, and the search must come before paging and counting');

  const { rows, total } = pipeline[facet].$facet;
  assert.equal(rows.find((stage) => '$skip' in stage).$skip, 5);
  assert.equal(rows.find((stage) => '$limit' in stage).$limit, 5);
  assert.deepEqual(total, [{ $count: 'count' }]);
  assert.deepEqual(result, { entries: [], page: 2, pageSize: 5, total: 12, totalPages: 3, filters: { action: 'REOPENED', from: null, to: null, search: 'sara' } });
});

test('a search that matches nothing returns an empty page, not an error', async (t) => {
  stub(t, WorkflowAction, 'aggregate', async () => [{ rows: [], total: [] }]);
  const result = await listScheduleHistory({ filters: readFilters({ q: 'nobody' }) });
  assert.deepEqual([result.entries, result.total, result.totalPages, result.filters.search], [[], 0, 1, 'nobody']);
});

test('without a search the query has no search condition', async (t) => {
  let pipeline;
  stub(t, WorkflowAction, 'aggregate', async (stages) => { pipeline = stages; return [{ rows: [], total: [] }]; });
  await listScheduleHistory({ filters: readFilters({ action: 'processed' }) });
  assert.equal(JSON.stringify(pipeline).includes('$regex'), false);
});

// ---------- Through the endpoint ----------

test('the endpoint searches, combines the search with the filters, pages, and refuses bad search text', async (t) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'isolated-test-secret';
  t.after(() => { if (previousSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = previousSecret; });

  const coordinator = { _id: '670000000000000000000061', fullName: 'Test Coordinator', email: 'c@guc.edu.eg', role: 'coordinator', isActive: true };
  const administrator = { _id: '670000000000000000000062', fullName: 'Test Admin', email: 'a@guc.edu.eg', role: 'administrator', isActive: true };
  const advisor = { _id: '670000000000000000000063', fullName: 'Test Advisor', email: 'ta@guc.edu.eg', role: 'ta', inAdvisingSystem: true, isActive: true };
  const accounts = [coordinator, administrator, advisor];
  stub(t, User, 'findById', (id) => ({ select: async () => accounts.find((account) => account._id === String(id)) }));

  let pipelines = [];
  stub(t, WorkflowAction, 'aggregate', async (stages) => { pipelines.push(stages); return [{ rows: [], total: [{ count: 30 }] }]; });

  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const get = (query, account = coordinator) => fetch(`http://127.0.0.1:${server.address().port}/api/students/schedule-history${query}`, {
    headers: { Authorization: `Bearer ${jwt.sign({ id: account._id }, process.env.JWT_SECRET)}` },
  });
  const searchConditionOf = (stages) => stages.find((stage) => stage.$match?.$and).$match.$and.find((condition) => condition.$or);

  await t.test('a search answers 200, echoes the text, and is sent to the database together with the filters', async () => {
    const response = await get('?q=%20Sara%20&action=reopened&from=2026-01-10&to=2026-01-12&page=2&pageSize=10');
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.deepEqual(data.filters, { action: 'REOPENED', from: '2026-01-10', to: '2026-01-12', search: 'Sara' });
    assert.deepEqual([data.page, data.pageSize, data.total, data.totalPages], [2, 10, 30, 3]);
    const sent = pipelines.at(-1);
    assert.equal(sent.find((stage) => stage.$match?.$and).$match.$and.length, 4);
    assert.deepEqual(searchConditionOf(sent).$or[1], { 'performedBy.name': { $regex: 'Sara', $options: 'i' } });
    assert.equal(sent.find((stage) => stage.$facet).$facet.rows.find((stage) => '$skip' in stage).$skip, 10);
  });

  await t.test('administrators can search too, and an advisor cannot', async () => {
    assert.equal((await get('?q=sara', administrator)).status, 200);
    assert.equal((await get('?q=sara', advisor)).status, 403);
  });

  await t.test('special characters in the address are searched literally and never cause an error', async () => {
    for (const q of ['(*', '[a-', '.*', 'a+b', '%5C', '$']) {
      pipelines = [];
      const response = await get(`?q=${encodeURIComponent(decodeURIComponent(q))}`);
      assert.equal(response.status, 200, q);
      const { $regex, $options } = searchConditionOf(pipelines[0]).$or[0]['studentDoc.studentId'];
      assert.doesNotThrow(() => new RegExp($regex, $options), q);
    }
  });

  await t.test('no search text, or blank text, means no search', async () => {
    for (const query of ['', '?q=', '?q=%20%20%20']) {
      pipelines = [];
      const response = await get(query);
      assert.equal(response.status, 200, query);
      assert.equal((await response.json()).filters.search, null);
      assert.equal(JSON.stringify(pipelines[0]).includes('$regex'), false);
    }
  });

  await t.test('search text that is too long, or given twice, answers 400 with a message and never reaches the database', async () => {
    pipelines = [];
    const tooLong = await get(`?q=${'x'.repeat(101)}`);
    assert.equal(tooLong.status, 400);
    assert.match((await tooLong.json()).message, /search text is too long/);
    const twice = await get('?q=a&q=b');
    assert.equal(twice.status, 400);
    assert.match((await twice.json()).message, /Give only one search text/);
    assert.equal(pipelines.length, 0);
  });
});
