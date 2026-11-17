// Fixed numbers for the Extra Credit Hours feature (reqs 59 and 83).
// No other file should hard-code these values.

// Req 83: nobody may exceed 34 total hours.
const MAX_TOTAL_HOURS = 34;

// Req 83: a student NOT graduating within one year may add at most 3 hours above the standard allowance.
const EXTRA_ABOVE_STANDARD = 3;

// Req 83: price per credit hour in EGP.
const PRICE_REPEAT = 1000;
const PRICE_NEW = 800;

// Req 59: on the GUC scale (0.7 best, 5.0 worst) a GPA of 3.70 or above means probation.
const PROBATION_GPA = 3.7;

// Req 59: probation students receive 25% fewer hours. Not used yet (see the note in extraHoursRules.js).
const PROBATION_REDUCTION = 0.25;

// Req 59: standard allowance by semester. Semesters 1-2 are not specified by the
// documents, so they are left out on purpose and getStandardAllowance throws for them.
const STANDARD_ALLOWANCE = Object.freeze([
  Object.freeze({ fromSemester: 3, toSemester: 4, hours: 34 }),
  Object.freeze({ fromSemester: 5, toSemester: 6, hours: 30 }),
  Object.freeze({ fromSemester: 7, toSemester: 7, hours: 28 }),
  Object.freeze({ fromSemester: 8, toSemester: Infinity, hours: 24 }),
]);

module.exports = {
  MAX_TOTAL_HOURS,
  EXTRA_ABOVE_STANDARD,
  PRICE_REPEAT,
  PRICE_NEW,
  PROBATION_GPA,
  PROBATION_REDUCTION,
  STANDARD_ALLOWANCE,
};
