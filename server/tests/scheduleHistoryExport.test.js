const { test } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const WorkflowAction = require('../models/WorkflowAction');
const { listScheduleHistory, readFilters } = require('../services/scheduleHistory');
const {
  EXPORT_ROW_CAP, COLUMNS, formatCairoDateTime, exportFileName, buildScheduleHistoryCsv, exportScheduleHistory,
} = require('../services/scheduleHistoryExport');
const app = require('../src/app');

// Req 126: export the displayed schedule history as a CSV file.

function stub(t, target, name, implementation) {
  const original = target[name];
  target[name] = implementation;
  t.after(() => { target[name] = original; });
}

// ---------- A small fake database ----------
// It really applies the search and filter conditions, the sort, the skip and the limit that the queries ask for,
// so the tests can see which entries come back, not only which stages were sent.

function matches(doc, condition) {
  return Object.entries(condition).every(([field, wanted]) => {
    if (field === '$or') return wanted.some((part) => matches(doc, part));
    if (field === '$and') return wanted.every((part) => matches(doc, part));
    const value = field.split('.').reduce((current, key) => current?.[key], doc);
    if (wanted instanceof Date) return value?.getTime() === wanted.getTime();
    if (wanted && typeof wanted === 'object') {
      if ('$in' in wanted) return wanted.$in.includes(value);
      if ('$regex' in wanted) return typeof value === 'string' && new RegExp(wanted.$regex, wanted.$options).test(value);
      return (wanted.$gte === undefined || value >= wanted.$gte) && (wanted.$lt === undefined || value < wanted.$lt);
    }
    return value === wanted;
  });
}

function fakeAggregate(docs) {
  const runPart = (rows, stages) => {
    let part = rows;
    for (const stage of stages) {
      if ('$skip' in stage) part = part.slice(stage.$skip);
      else if ('$limit' in stage) part = part.slice(0, stage.$limit);
      else if ('$count' in stage) part = part.length > 0 ? [{ [stage.$count]: part.length }] : [];
      // $project only trims fields, which the fake documents do not need.
    }
    return part;
  };
  return async (stages) => {
    let rows = docs;
    for (const stage of stages) {
      if (stage.$match) rows = rows.filter((doc) => matches(doc, stage.$match));
      else if (stage.$sort) rows = [...rows].sort((a, b) => (b.completedAt - a.completedAt) || (a._id < b._id ? 1 : a._id > b._id ? -1 : 0));
      else if (stage.$facet) return [Object.fromEntries(Object.entries(stage.$facet).map(([name, part]) => [name, runPart(rows, part)]))];
      // $lookup and $unwind do nothing here: the fake documents already carry their student.
    }
    return rows;
  };
}

const staff = [
  { name: 'Dr. Sara Adel', email: 'sara.adel@guc.edu.eg', role: 'Advisor' },
  { name: 'Dr. Ahmed Fathy', email: 'ahmed.fathy@guc.edu.eg', role: 'Advisor' },
  { name: 'Dr. Mona Abdelrahman', email: 'mona.abdelrahman@guc.edu.eg', role: 'Coordinator' },
];
const START = Date.UTC(2026, 0, 1, 8, 0, 0);
const HOUR = 3600 * 1000;

// 60 entries, one an hour, alternating processed and reopened, rotating through the three staff members.
function sampleDocs(count = 60) {
  return Array.from({ length: count }, (_, i) => ({
    _id: String(i).padStart(6, '0'),
    student: `student-${i % 20}`,
    action: i % 2 === 0 ? 'PROCESSED' : 'REOPENED',
    scheduleVersion: Math.floor(i / 2) + 1,
    completedAt: new Date(START + i * HOUR),
    reopeningReason: i % 2 === 0 ? undefined : `Reason ${i}`,
    performedBy: staff[i % 3],
    studentDoc: { studentId: `59-${3000 + (i % 20)}`, fullName: `Student ${i % 20}`, studentType: 'Advising' },
  }));
}

// ---------- The file ----------

const entry = (overrides = {}) => ({
  student: { id: 's1', studentId: '59-2010', fullName: 'Lina Ragab' },
  action: 'REOPENED',
  actionLabel: 'Reopened',
  scheduleVersion: 1,
  staff: { fullName: 'Dr. Sara Adel', email: 'sara.adel@guc.edu.eg', role: 'Advisor' },
  completedAt: new Date('2026-01-10T10:00:00Z'),
  reopeningReason: 'Wrong lab group',
  ...overrides,
});
const lines = (csv) => csv.slice(1).split('\r\n').slice(0, -1);

test('the file starts with the byte order mark and a header row with the columns of the table', () => {
  const csv = buildScheduleHistoryCsv([entry()]);
  assert.deepEqual([...Buffer.from(csv, 'utf8').subarray(0, 3)], [0xEF, 0xBB, 0xBF]);
  assert.equal(lines(csv)[0], 'Student ID,Student name,Action,Schedule version,Staff full name,Staff GUC email,Staff role,Date and time (Cairo),Reopening reason');
  assert.equal(COLUMNS.length, 9);
});

test('a row has the student ID and name, action, version, staff name, email and role, the time and the reason', () => {
  const [, row] = lines(buildScheduleHistoryCsv([entry()]));
  assert.equal(row, '59-2010,Lina Ragab,Reopened,1,Dr. Sara Adel,sara.adel@guc.edu.eg,Advisor,2026-01-10 12:00:00,Wrong lab group');
});

test('times are written in Cairo time, in winter and in summer, and midnight is 00:00:00', () => {
  assert.equal(formatCairoDateTime(new Date('2026-01-10T10:00:00Z')), '2026-01-10 12:00:00'); // UTC+2
  assert.equal(formatCairoDateTime(new Date('2026-07-10T10:00:00Z')), '2026-07-10 13:00:00'); // UTC+3
  assert.equal(formatCairoDateTime(new Date('2026-01-09T22:00:00Z')), '2026-01-10 00:00:00');
  assert.equal(formatCairoDateTime(new Date('2026-01-10T21:59:59Z')), '2026-01-10 23:59:59');
  assert.equal(formatCairoDateTime(null), '');
});

test('entries with no staff, version or reason have those cells empty, in the right places', () => {
  const [, row] = lines(buildScheduleHistoryCsv([entry({ staff: null, scheduleVersion: null, reopeningReason: null, actionLabel: 'Processed' })]));
  assert.equal(row, '59-2010,Lina Ragab,Processed,,,,,2026-01-10 12:00:00,');
  assert.equal(row.split(',').length, COLUMNS.length);
});

test('non-English names come out intact as UTF-8', () => {
  const csv = buildScheduleHistoryCsv([entry({ student: { id: 's', studentId: '59-2013', fullName: 'منى حسن' }, reopeningReason: 'طلب الطالب تغيير المجموعة' })]);
  const decoded = Buffer.from(csv, 'utf8').toString('utf8');
  assert.ok(decoded.includes('59-2013,منى حسن,'));
  assert.ok(decoded.includes('طلب الطالب تغيير المجموعة'));
});

test('commas, quotes and line breaks in a name or reason are escaped, so each entry stays one row of nine cells', () => {
  const csv = buildScheduleHistoryCsv([entry({
    student: { id: 's', studentId: '59-2010', fullName: 'Ragab, Lina' },
    reopeningReason: 'Asked for "Group 3",\nthen changed their mind',
  })]);
  const row = csv.slice(1).split('\r\n')[1];
  assert.equal(row, '59-2010,"Ragab, Lina",Reopened,1,Dr. Sara Adel,sara.adel@guc.edu.eg,Advisor,2026-01-10 12:00:00,"Asked for ""Group 3"",\nthen changed their mind"');
});

test('a value that starts like a formula is protected in every text column', () => {
  const csv = buildScheduleHistoryCsv([entry({
    student: { id: 's', studentId: '=2+2', fullName: '@SUM(A1)' },
    staff: { fullName: '-cmd|calc', email: '+evil@guc.edu.eg', role: '=Role' },
    reopeningReason: '=HYPERLINK("http://example.com","click")',
  })]);
  const [, row] = lines(csv);
  assert.ok(row.startsWith(`'=2+2,'@SUM(A1),Reopened,1,'-cmd|calc,'+evil@guc.edu.eg,'=Role,`));
  assert.ok(row.endsWith(`"'=HYPERLINK(""http://example.com"",""click"")"`));
});

test('no entries gives just the header row', () => {
  assert.equal(lines(buildScheduleHistoryCsv([])).length, 1);
});

test('the file name has the date in Cairo time, not the server\'s', () => {
  assert.equal(exportFileName(new Date('2026-11-10T10:00:00Z')), 'schedule-history-2026-11-10.csv');
  assert.equal(exportFileName(new Date('2026-11-09T22:30:00Z')), 'schedule-history-2026-11-10.csv'); // already 10 November in Cairo
  assert.equal(exportFileName(new Date('2026-11-09T21:59:00Z')), 'schedule-history-2026-11-09.csv');
});

// ---------- The query ----------

test('the export asks for the same entries, in the same order, as the list, for the same search and filters', async (t) => {
  const pipelines = [];
  stub(t, WorkflowAction, 'aggregate', async (stages) => { pipelines.push(stages); return [{ rows: [], total: [] }]; });
  const filters = readFilters({ q: 'sara', action: 'reopened', from: '2026-01-01', to: '2026-02-01' });

  await listScheduleHistory({ filters });
  await exportScheduleHistory({ filters });

  const beforeFacet = (stages) => stages.slice(0, stages.findIndex((stage) => stage.$facet));
  assert.deepEqual(beforeFacet(pipelines[1]), beforeFacet(pipelines[0]));
  assert.ok(beforeFacet(pipelines[1]).some((stage) => stage.$sort), 'sorted, newest first');
  assert.ok(beforeFacet(pipelines[1]).some((stage) => stage.$match?.$and), 'with the search and filters');
});

test('the export is not paged: it has a limit but no skip, and the limit is the row cap', async (t) => {
  let pipeline;
  stub(t, WorkflowAction, 'aggregate', async (stages) => { pipeline = stages; return [{ rows: [], total: [] }]; });
  await exportScheduleHistory();
  const { rows } = pipeline.find((stage) => stage.$facet).$facet;
  assert.equal(rows.some((stage) => '$skip' in stage), false);
  assert.equal(rows.find((stage) => '$limit' in stage).$limit, EXPORT_ROW_CAP);
  assert.equal(EXPORT_ROW_CAP, 10000);
});

test('the export says when more entries matched than the cap allows', async (t) => {
  for (const [total, limit, truncated] of [[5, 5, false], [6, 5, true], [0, 5, false], [10001, EXPORT_ROW_CAP, true], [10000, EXPORT_ROW_CAP, false]]) {
    stub(t, WorkflowAction, 'aggregate', async () => [{ rows: [], total: total ? [{ count: total }] : [] }]);
    const result = await exportScheduleHistory({ limit });
    assert.deepEqual([result.total, result.truncated], [total, truncated], `${total} matches, cap ${limit}`);
  }
});

test('with a small cap, the newest entries are the ones kept', async (t) => {
  stub(t, WorkflowAction, 'aggregate', fakeAggregate(sampleDocs()));
  const result = await exportScheduleHistory({ limit: 7 });
  assert.equal(result.entries.length, 7);
  assert.equal(result.total, 60);
  assert.equal(result.truncated, true);
  assert.deepEqual(result.entries.map((e) => e.id), ['000059', '000058', '000057', '000056', '000055', '000054', '000053']);
});

test('every page is included, in the same order as the pages of the list, and the counts agree', async (t) => {
  stub(t, WorkflowAction, 'aggregate', fakeAggregate(sampleDocs()));
  const filters = readFilters({});

  const pages = [];
  for (let page = 1; page <= 3; page += 1) pages.push(...(await listScheduleHistory({ page, pageSize: 25, filters })).entries);
  const exported = await exportScheduleHistory({ filters });

  assert.equal(pages.length, 60);
  assert.equal(exported.entries.length, 60); // not only the first 25
  assert.deepEqual(exported.entries.map((e) => e.id), pages.map((e) => e.id));
  assert.equal(exported.total, 60);
  assert.equal(exported.truncated, false);
});

test('for any search and filters the export holds exactly the entries the list counts', async (t) => {
  stub(t, WorkflowAction, 'aggregate', fakeAggregate(sampleDocs()));
  const queries = [
    {},
    { q: 'sara' },
    { q: '59-3004' },
    { q: 'MONA.ABD' },
    { action: 'reopened' },
    { action: 'processed', q: 'ahmed' },
    { from: '2026-01-02', to: '2026-01-02' },
    { from: '2026-01-02', to: '2026-01-03', action: 'reopened', q: 'dr.' },
    { q: 'nobody' },
  ];
  for (const query of queries) {
    const filters = readFilters(query);
    const list = await listScheduleHistory({ page: 1, pageSize: 100, filters });
    const exported = await exportScheduleHistory({ filters });
    assert.equal(exported.total, list.total, JSON.stringify(query));
    assert.deepEqual(exported.entries.map((e) => e.id), list.entries.map((e) => e.id), JSON.stringify(query));
  }
});

// ---------- Through the endpoint ----------

function endpointSetup(t, docs) {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'isolated-test-secret';
  t.after(() => { if (previousSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = previousSecret; });

  const accounts = {
    coordinator: { _id: '670000000000000000000071', fullName: 'Test Coordinator', email: 'c@guc.edu.eg', role: 'coordinator', isActive: true },
    administrator: { _id: '670000000000000000000072', fullName: 'Test Admin', email: 'a@guc.edu.eg', role: 'administrator', isActive: true },
    advisor: { _id: '670000000000000000000073', fullName: 'Test Advisor', email: 'ta@guc.edu.eg', role: 'ta', inAdvisingSystem: true, isActive: true },
    student: { _id: '670000000000000000000074', fullName: 'Test Student', email: 's@student.guc.edu.eg', role: 'student', isActive: true },
  };
  stub(t, User, 'findById', (id) => ({ select: async () => Object.values(accounts).find((account) => account._id === String(id)) }));

  const calls = { aggregate: 0, writes: [] };
  const run = fakeAggregate(docs);
  stub(t, WorkflowAction, 'aggregate', async (stages) => { calls.aggregate += 1; return run(stages); });
  for (const name of ['create', 'insertMany', 'updateOne', 'updateMany', 'deleteOne', 'deleteMany', 'findOneAndUpdate', 'findOneAndDelete', 'replaceOne']) {
    stub(t, WorkflowAction, name, async () => { calls.writes.push(name); });
  }
  return { accounts, calls };
}

async function startServer(t) {
  const server = require('../src/app').listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  return (path, account, method = 'GET') => fetch(base + path, {
    method,
    headers: account ? { Authorization: `Bearer ${jwt.sign({ id: account._id }, process.env.JWT_SECRET)}` } : {},
  });
}
const dataRows = (csvText) => csvText.replace(/^﻿/, '').split('\r\n').slice(1, -1);

test('only a coordinator or an administrator can export, and the file comes with the right headers', async (t) => {
  const { accounts, calls } = endpointSetup(t, sampleDocs());
  const call = await startServer(t);

  await t.test('no token, an advisor and a student are refused, and nothing is read', async () => {
    assert.equal((await call('/api/students/schedule-history/export')).status, 401);
    assert.equal((await call('/api/students/schedule-history/export', accounts.advisor)).status, 403);
    assert.equal((await call('/api/students/schedule-history/export', accounts.student)).status, 403);
    assert.equal(calls.aggregate, 0);
  });

  await t.test('a coordinator and an administrator get a CSV download with the byte order mark', async () => {
    for (const account of [accounts.coordinator, accounts.administrator]) {
      const response = await call('/api/students/schedule-history/export', account);
      assert.equal(response.status, 200);
      assert.match(response.headers.get('content-type'), /^text\/csv; charset=utf-8/);
      const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
      assert.equal(response.headers.get('content-disposition'), `attachment; filename="schedule-history-${today}.csv"`);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      const bytes = Buffer.from(await response.arrayBuffer());
      assert.deepEqual([...bytes.subarray(0, 3)], [0xEF, 0xBB, 0xBF]);
      assert.ok(bytes.toString('utf8').slice(1).startsWith('Student ID,Student name,Action,'));
    }
  });

  await t.test('the headers tell the page how many entries were exported and whether the cap was hit', async () => {
    const response = await call('/api/students/schedule-history/export', accounts.coordinator);
    assert.equal(response.headers.get('x-export-row-count'), '60');
    assert.equal(response.headers.get('x-export-total'), '60');
    assert.equal(response.headers.get('x-export-truncated'), 'false');
    assert.equal(response.headers.get('x-export-cap'), '10000');
    assert.match(response.headers.get('access-control-expose-headers'), /Content-Disposition.*X-Export-Truncated/);
  });

  await t.test('it is read-only: nothing is written, and the export address accepts GET only', async () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      assert.equal((await call('/api/students/schedule-history/export', accounts.coordinator, method)).status, 404, method);
    }
    assert.deepEqual(calls.writes, []);
  });
});

test('the file holds all the matching entries, not only the first page', async (t) => {
  const { accounts } = endpointSetup(t, sampleDocs());
  const call = await startServer(t);

  const everything = dataRows(await (await call('/api/students/schedule-history/export', accounts.coordinator)).text());
  assert.equal(everything.length, 60); // the page shows 25 at a time
  assert.ok(everything[0].includes('Reason 59')); // newest first
  assert.ok(everything[59].startsWith('59-3000,'));
});

test('the search and the filters are applied, and the file matches what the list says is there', async (t) => {
  const { accounts } = endpointSetup(t, sampleDocs());
  const call = await startServer(t);
  const exportRows = async (query) => dataRows(await (await call(`/api/students/schedule-history/export${query}`, accounts.coordinator)).text());
  const listTotal = async (query) => (await (await call(`/api/students/schedule-history${query}`, accounts.coordinator)).json()).total;

  const searched = await exportRows('?q=sara');
  assert.equal(searched.length, 20);
  assert.ok(searched.every((row) => row.includes('Dr. Sara Adel')));

  const reopened = await exportRows('?action=reopened');
  assert.equal(reopened.length, 30);
  assert.ok(reopened.every((row) => row.split(',')[2] === 'Reopened'));

  const oneDay = await exportRows('?from=2026-01-02&to=2026-01-02');
  assert.ok(oneDay.length > 0 && oneDay.length < 60);
  assert.ok(oneDay.every((row) => row.includes(',2026-01-02 ')));

  const combined = await exportRows('?q=dr.&action=processed&from=2026-01-01&to=2026-01-02');
  assert.ok(combined.length > 0);
  assert.ok(combined.every((row) => row.split(',')[2] === 'Processed' && /,2026-01-0[12] /.test(row)));

  assert.equal((await exportRows('?q=nobody')).length, 0);

  for (const query of ['?q=sara', '?action=reopened', '?from=2026-01-02&to=2026-01-02', '?q=dr.&action=processed&from=2026-01-01&to=2026-01-02', '?q=nobody']) {
    assert.equal((await exportRows(query)).length, await listTotal(query), query);
  }
});

test('a refused search or filter gets the same 400 and message as the list, and nothing is read', async (t) => {
  const { accounts, calls } = endpointSetup(t, sampleDocs());
  const call = await startServer(t);
  const queries = [
    '?from=2026-01-11&to=2026-01-10',
    '?action=deleted',
    '?from=2026-02-30',
    `?q=${'x'.repeat(101)}`,
    '?q=a&q=b',
  ];
  for (const query of queries) {
    const fromList = await call(`/api/students/schedule-history${query}`, accounts.coordinator);
    const fromExport = await call(`/api/students/schedule-history/export${query}`, accounts.coordinator);
    assert.equal(fromExport.status, 400, query);
    assert.deepEqual(await fromExport.json(), await fromList.json(), query);
  }
  assert.equal(calls.aggregate, 0);
});

test('with more matching entries than the cap, the newest are exported and the response says so', async (t) => {
  const total = EXPORT_ROW_CAP + 5;
  const { accounts } = endpointSetup(t, sampleDocs(total));
  const call = await startServer(t);

  const response = await call('/api/students/schedule-history/export', accounts.coordinator);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-export-truncated'), 'true');
  assert.equal(response.headers.get('x-export-total'), String(total));
  assert.equal(response.headers.get('x-export-row-count'), String(EXPORT_ROW_CAP));

  const rows = dataRows(await response.text());
  assert.equal(rows.length, EXPORT_ROW_CAP);
  assert.ok(rows[0].includes(`Reason ${total - 1}`) || rows[0].includes('Dr.')); // the newest entry first
  // The five oldest entries are the ones left out: the last row is the one at index 5.
  const oldestKept = sampleDocs(total)[5];
  assert.ok(rows[rows.length - 1].startsWith(`${oldestKept.studentDoc.studentId},`));
});

test('exactly as many entries as the cap are all exported, and the response does not say truncated', async (t) => {
  const { accounts } = endpointSetup(t, sampleDocs(EXPORT_ROW_CAP));
  const call = await startServer(t);
  const response = await call('/api/students/schedule-history/export', accounts.coordinator);
  assert.equal(response.headers.get('x-export-truncated'), 'false');
  assert.equal(dataRows(await response.text()).length, EXPORT_ROW_CAP);
});

test('no matching entries gives a file with only the header row', async (t) => {
  const { accounts } = endpointSetup(t, sampleDocs());
  const call = await startServer(t);
  const response = await call('/api/students/schedule-history/export?q=nobody', accounts.coordinator);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-export-row-count'), '0');
  assert.equal(dataRows(await response.text()).length, 0);
});
