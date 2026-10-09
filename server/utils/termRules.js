const { seasons: SEASONS } = require('../../shared/academicOptions.json');

// How semesters line up with terms:
//   odd semesters (1, 3, 5, ...) are taught in Winter, even semesters (2, 4, 6, ...) in Spring.
//   The two summer rounds are extra terms and take students of any semester.
const SUMMER_ROUNDS = SEASONS.filter((season) => season.startsWith('Summer'));

function seasonForSemester(semester) {
  return Number(semester) % 2 === 1 ? 'Winter' : 'Spring';
}

function semesterFitsSeason(semester, season) {
  return SUMMER_ROUNDS.includes(season) || seasonForSemester(semester) === season;
}

// The current term is the same for every student, whatever semester they are in.
// It is the term an administrator marked as current. If none is marked, it falls back to the
// term running today, then the most recent one that has started, then the next one to start.
function pickCurrentTerm(terms, now = new Date()) {
  const marked = terms.find((term) => term.isCurrent);
  if (marked) return marked;

  const newestFirst = [...terms].sort((a, b) => new Date(b.termStart) - new Date(a.termStart));
  const running = newestFirst.find((term) => new Date(term.termStart) <= now && now <= new Date(term.termEnd));
  if (running) return running;

  const started = newestFirst.find((term) => new Date(term.termStart) <= now);
  return started || newestFirst.at(-1) || null;
}

module.exports = { SEASONS, SUMMER_ROUNDS, seasonForSemester, semesterFitsSeason, pickCurrentTerm };
