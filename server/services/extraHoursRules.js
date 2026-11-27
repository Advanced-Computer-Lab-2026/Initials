// Pure rule functions for Extra Credit Hours (reqs 59 and 83).
// No database calls here: the caller loads the data and passes it in,
// so these functions are easy to test and give the same answer every time.

const {
  MAX_TOTAL_HOURS,
  EXTRA_ABOVE_STANDARD,
  PRICE_REPEAT,
  PRICE_NEW,
  PROBATION_GPA,
  STANDARD_ALLOWANCE,
} = require('../config/extraHours');

// Bad input is the caller's mistake, so these errors carry status 400 for the controller to use later.
function inputError(message) {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
}

function isWholeNumber(value, min) {
  return Number.isInteger(value) && value >= min;
}

// Req 59 table. Throws for semesters the documents do not cover (1 and 2).
function getStandardAllowance(semester) {
  if (!isWholeNumber(semester, 1)) {
    throw inputError('Semester must be a whole number of 1 or more.');
  }

  const row = STANDARD_ALLOWANCE.find((r) => semester >= r.fromSemester && semester <= r.toSemester);
  if (!row) {
    throw inputError(`No standard allowance is defined for semester ${semester}.`);
  }
  return row.hours;
}

// Req 83. Returns every reason that fails, not just the first one.
function checkEligibility({ semester, gpa, graduatingWithinYear, currentExtraHours = 0, selectedHours } = {}, requestedHours) {
  if (typeof gpa !== 'number' || Number.isNaN(gpa) || gpa < 0.7 || gpa > 5) {
    throw inputError('GPA must be a number between 0.7 and 5.0.');
  }
  if (typeof graduatingWithinYear !== 'boolean') {
    throw inputError('graduatingWithinYear must be true or false.');
  }
  if (!isWholeNumber(currentExtraHours, 0)) {
    throw inputError('Current extra hours must be a whole number of 0 or more.');
  }
  if (!isWholeNumber(requestedHours, 1)) {
    throw inputError('Requested hours must be a whole number of 1 or more.');
  }

  const standardAllowance = getStandardAllowance(semester);
  const onProbation = gpa >= PROBATION_GPA;
  const maxTotalAllowed = graduatingWithinYear
    ? MAX_TOTAL_HOURS
    : Math.min(MAX_TOTAL_HOURS, standardAllowance + EXTRA_ABOVE_STANDARD);
  if (selectedHours !== undefined && !isWholeNumber(selectedHours, 0)) throw inputError('Selected hours must be a whole number of 0 or more.');
  const newTotal = selectedHours ?? standardAllowance + currentExtraHours + requestedHours;

  const reasons = [];
  if (onProbation) {
    reasons.push('Probation students cannot receive extra hours.');
  }
  if (newTotal > MAX_TOTAL_HOURS) {
    reasons.push(`The new total of ${newTotal} hours exceeds the ${MAX_TOTAL_HOURS}-hour maximum.`);
  } else if (newTotal > maxTotalAllowed) {
    reasons.push(
      `Students not graduating within one year may add at most ${EXTRA_ABOVE_STANDARD} hours above ` +
        `the standard allowance of ${standardAllowance} (maximum ${maxTotalAllowed}); the new total would be ${newTotal}.`
    );
  }

  return { passed: reasons.length === 0, reasons, standardAllowance, maxTotalAllowed, onProbation, selectedHours: newTotal };
}

// Req 83 pricing. Prices come only from config, never from the client.
function calculateCost(courses, requestedHours) {
  if (!Array.isArray(courses) || courses.length === 0) {
    throw inputError('At least one course is required.');
  }

  const availableHours = courses.reduce((total, course) => total + (course.creditHours || 0), 0);
  let remaining = requestedHours ?? availableHours;
  if (!isWholeNumber(remaining, 1) || remaining > availableHours) throw inputError('Choose courses covering all the extra hours needed.');
  const priced = courses.map((c, i) => {
    if (!c || !isWholeNumber(c.creditHours, 1)) {
      throw inputError(`Course ${i + 1}: credit hours must be a whole number of 1 or more.`);
    }
    if (typeof c.isRepeat !== 'boolean') {
      throw inputError(`Course ${i + 1}: isRepeat must be true or false.`);
    }
    const pricePerHour = c.isRepeat ? PRICE_REPEAT : PRICE_NEW;
    const hours = Math.min(c.creditHours, remaining);
    remaining -= hours;
    return { ...c, requestedHours: hours, pricePerHour, subtotal: hours * pricePerHour };
  }).filter(course => course.requestedHours > 0);

  return {
    courses: priced,
    totalHours: priced.reduce((sum, c) => sum + c.requestedHours, 0),
    totalCost: priced.reduce((sum, c) => sum + c.subtotal, 0),
  };
}

// Reqs 87, 91 and 92: hours count only after payment or confirmed deferral, never on approval alone.
function isActive(request) {
  return Boolean(request) && ['Paid', 'DeferredToNextInstallment'].includes(request.settlementStatus);
}

module.exports = { getStandardAllowance, checkEligibility, calculateCost, isActive };
