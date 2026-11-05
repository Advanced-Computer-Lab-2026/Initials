// Who counts as what. Teaching staff sign in as 'ta' or 'dr'.
// An advisor is not a role of its own: it is a teaching assistant whom a
// coordinator has added to the advising system (User.inAdvisingSystem).
const TEACHING_ROLES = ['ta', 'dr'];

function isAdvisor(user) {
  return Boolean(user) && user.role === 'ta' && user.inAdvisingSystem === true;
}

module.exports = { TEACHING_ROLES, isAdvisor };
