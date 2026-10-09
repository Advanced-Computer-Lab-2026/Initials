const { test } = require('node:test');
const assert = require('node:assert/strict');
const { SEASONS, seasonForSemester, semesterFitsSeason, pickCurrentTerm } = require('../utils/termRules');

const term = (season, academicYear, termStart, termEnd, isCurrent = false) => ({ season, academicYear, termStart: new Date(termStart), termEnd: new Date(termEnd), isCurrent });
const TERMS = [
  term('Winter', '2025-2026', '2025-09-20', '2026-01-25'),
  term('Spring', '2025-2026', '2026-02-08', '2026-06-20'),
  term('Summer Round 1', '2025-2026', '2026-07-01', '2026-08-01'),
  term('Summer Round 2', '2025-2026', '2026-08-02', '2026-09-10'),
  term('Winter', '2026-2027', '2026-09-27', '2027-01-29'),
  term('Spring', '2026-2027', '2027-02-10', '2027-06-20'),
];
const label = (picked) => picked && `${picked.season} ${picked.academicYear}`;

test('there are two summer rounds besides Winter and Spring', () => {
  assert.deepEqual(SEASONS, ['Winter', 'Spring', 'Summer Round 1', 'Summer Round 2']);
});

test('odd semesters are Winter and even semesters are Spring', () => {
  for (const semester of [1, 3, 5, 7, 9]) assert.equal(seasonForSemester(semester), 'Winter');
  for (const semester of [2, 4, 6, 8, 10]) assert.equal(seasonForSemester(semester), 'Spring');
});

test('a group must match its term, except in the summer rounds', () => {
  assert.equal(semesterFitsSeason(3, 'Winter'), true);
  assert.equal(semesterFitsSeason(3, 'Spring'), false);
  assert.equal(semesterFitsSeason(4, 'Spring'), true);
  assert.equal(semesterFitsSeason(4, 'Winter'), false);
  assert.equal(semesterFitsSeason(3, 'Summer Round 1'), true);
  assert.equal(semesterFitsSeason(4, 'Summer Round 2'), true);
});

test('the term marked as current wins, whatever today\'s date is', () => {
  const marked = TERMS.map((item) => ({ ...item, isCurrent: item.season === 'Winter' && item.academicYear === '2025-2026' }));
  assert.equal(label(pickCurrentTerm(marked, new Date('2026-10-09'))), 'Winter 2025-2026');
  assert.equal(label(pickCurrentTerm(marked, new Date('2030-01-01'))), 'Winter 2025-2026');
});

test('with no term marked, the one running today is used', () => {
  assert.equal(label(pickCurrentTerm(TERMS, new Date('2026-10-09'))), 'Winter 2026-2027');
  assert.equal(label(pickCurrentTerm(TERMS, new Date('2026-03-01'))), 'Spring 2025-2026');
});

test('between terms the most recent one is used; before any term, the first; with none, nothing', () => {
  assert.equal(label(pickCurrentTerm(TERMS, new Date('2026-09-20'))), 'Summer Round 2 2025-2026');
  assert.equal(label(pickCurrentTerm(TERMS, new Date('2025-01-01'))), 'Winter 2025-2026');
  assert.equal(pickCurrentTerm([], new Date('2026-10-09')), null);
});
