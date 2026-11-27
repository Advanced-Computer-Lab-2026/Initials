const test = require('node:test');
const assert = require('node:assert/strict');
const { runProbationCheck, previousSemesterTerm } = require('../services/probationWarnings');

const T = (id, season, start) => ({ _id: id, season, termStart: new Date(start), termEnd: new Date(start).getTime() + 1e10 });
const spring = T('spring', 'Spring', '2026-02-01');
const summer = T('summer', 'Summer Round 1', '2026-07-01');
const winter = T('winter', 'Winter', '2026-09-20');
const NOW = new Date('2027-01-20');

function setup({ students, records = [], terms = [spring, summer, winter] }) {
  const store = [...records];
  const emitted = [];
  const overrides = {
    Term: { find: () => ({ lean: async () => terms }) },
    Student: { find: () => ({ select: () => ({ lean: async () => students }) }) },
    ProbationRecord: {
      updateOne: async (f, u) => {
        const hit = store.find((r) => r.student === f.student && r.term === f.term);
        if (hit) Object.assign(hit, u.$set); else store.push({ student: f.student, term: f.term, ...u.$set });
      },
      updateMany: async (f, u) => {
        store.filter((r) => r.term === f.term && r.standing === f.standing && !f.student.$nin.includes(r.student) && (!f.student.$eq || r.student === f.student.$eq)).forEach((r) => Object.assign(r, u.$set));
      },
      find: (f) => ({ lean: async () => store.filter((r) => r.term === f.term && r.standing === f.standing && f.student.$in.includes(r.student)) }),
    },
    safeEmit: async (event, payload) => { emitted.push({ event, payload }); return { delivered: 1 }; },
  };
  return { store, emitted, overrides };
}

test('previousSemesterTerm skips summer rounds', () => {
  assert.equal(previousSemesterTerm([spring, summer, winter], winter)._id, 'spring');
  assert.equal(previousSemesterTerm([winter], winter), null);
});

test('current probation uses GPA at or above 3.70 rather than a stored standing label', async () => {
  const { overrides } = setup({ students: [] });
  overrides.Student.find = filter => {
    assert.deepEqual(filter, { studentType: 'Advising', isActive: true, gpa: { $gte: 3.7, $lte: 5 } });
    return { select: () => ({ lean: async () => [] }) };
  };
  await runProbationCheck({ now: NOW, dryRun: true }, overrides);
});

test('warns a student on probation this term and last semester', async () => {
  const { overrides, emitted } = setup({ students: [{ _id: 's1', fullName: 'A' }], records: [{ student: 's1', term: 'spring', standing: 'Probation' }] });
  const r = await runProbationCheck({ now: NOW }, overrides);
  assert.equal(r.delivered, 1);
  assert.equal(emitted[0].event, 'PROBATION_WARNING');
  assert.equal(emitted[0].payload.dedupeKey, 's1:winter');
});

test('does not warn on a first probation semester or when last term was good', async () => {
  const { overrides, emitted, store } = setup({ students: [{ _id: 's1' }, { _id: 's2' }], records: [{ student: 's2', term: 'spring', standing: 'Good Academic Standing' }] });
  const r = await runProbationCheck({ now: NOW }, overrides);
  assert.equal(r.toWarn, 0);
  assert.equal(emitted.length, 0);
  assert.equal(store.filter((x) => x.term === 'winter' && x.standing === 'Probation').length, 2); // recorded for next time
});

test('a student who recovered has the current record corrected', async () => {
  const { overrides, store } = setup({ students: [], records: [{ student: 's1', term: 'winter', standing: 'Probation' }] });
  await runProbationCheck({ now: NOW }, overrides);
  assert.equal(store[0].standing, 'Good Academic Standing');
});

test('dry run writes and sends nothing but reports who would be warned', async () => {
  const { overrides, emitted, store } = setup({ students: [{ _id: 's1', fullName: 'A' }], records: [{ student: 's1', term: 'spring', standing: 'Probation' }] });
  const r = await runProbationCheck({ now: NOW, dryRun: true }, overrides);
  assert.deepEqual(r.students, ['A']);
  assert.equal(emitted.length, 0);
  assert.equal(store.length, 1);
});

test('skips in a summer term and when there is no earlier term', async () => {
  const s1 = setup({ students: [], terms: [summer] });
  assert.equal((await runProbationCheck({ now: new Date('2026-07-10') }, s1.overrides)).delivered, 0);
  assert.equal(s1.store.length, 0);
  const s2 = setup({ students: [{ _id: 's1' }], terms: [winter] });
  const r = await runProbationCheck({ now: NOW }, s2.overrides);
  assert.equal(r.previousTerm, null);
  assert.equal(r.delivered, 0);
});


test('does not warn before the second probation semester ends', async () => {
  const { overrides, emitted } = setup({ students: [{ _id: 's1' }], records: [{ student: 's1', term: 'spring', standing: 'Probation' }] });
  await runProbationCheck({ now: new Date('2026-11-10') }, overrides);
  assert.equal(emitted.length, 0);
});

test('detects two completed probation semesters after the next term becomes current', async () => {
  const next = { ...T('next', 'Spring', '2027-02-01'), isCurrent: true };
  const { overrides, emitted } = setup({ students: [{ _id: 's1' }], terms: [spring, summer, winter, next],
    records: ['spring', 'winter'].map(term => ({ student: 's1', term, standing: 'Probation' })) });
  await runProbationCheck({ now: new Date('2027-02-10') }, overrides);
  assert.equal(emitted[0].payload.dedupeKey, 's1:winter');
});


test('a targeted probation check does not change another student standing', async () => {
  const { overrides, store } = setup({ students: [], records: [
    { student: 'jana', term: 'winter', standing: 'Probation' },
    { student: 'another', term: 'winter', standing: 'Probation' },
  ] });
  overrides.Student.find = filter => {
    assert.equal(filter._id, 'jana');
    return { select: () => ({ lean: async () => [] }) };
  };
  await runProbationCheck({ now: NOW, studentId: 'jana' }, overrides);
  assert.equal(store.find(row => row.student === 'jana').standing, 'Good Academic Standing');
  assert.equal(store.find(row => row.student === 'another').standing, 'Probation');
});
