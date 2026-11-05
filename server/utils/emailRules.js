const STUDENT_DOMAIN = '@student.guc.edu.eg';
const STAFF_DOMAIN = '@guc.edu.eg';
const STAFF_ROLES = ['ta', 'dr', 'coordinator', 'administrator'];

// Something before the @ (no spaces, no second @), then exactly
// @guc.edu.eg or @student.guc.edu.eg. The "i" flag ignores case.
const GUC_EMAIL_PATTERN = /^[^\s@]+@(student\.)?guc\.edu\.eg$/i;

function isGucEmail(email) {
  if (typeof email !== 'string') {
    return false;
  }
  return GUC_EMAIL_PATTERN.test(email.trim());
}

function emailMatchesRole(email, role) {
  if (!isGucEmail(email)) {
    return false;
  }

  const normalizedEmail = email.trim().toLowerCase();

  if (role === 'student') {
    return normalizedEmail.endsWith(STUDENT_DOMAIN);
  }
  if (STAFF_ROLES.includes(role)) {
    return normalizedEmail.endsWith(STAFF_DOMAIN);
  }
  // Unknown or missing role never matches.
  return false;
}

module.exports = { isGucEmail, emailMatchesRole };
