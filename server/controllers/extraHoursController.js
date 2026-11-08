// Handlers for /api/extra-hours. Keep these thin: read the input, call the
// service, send the response. Rules and database work live in services/.

const {
  searchRequestsByStudentId,
  listRequests,
  listAdvisors,
  decideRequest,
  listMyRequests,
  getMyRequest,
  getRequestHistory,
} = require('../services/extraHoursService');

// Errors with a statusCode are expected (bad input, not found); anything else is a 500.
// error.details carries extra fields such as { reasons: [...] }.
function sendError(res, error, fallbackMessage) {
  if (error.statusCode) {
    return res.status(error.statusCode).json({ message: error.message, ...error.details });
  }
  console.error(fallbackMessage, error);
  return res.status(500).json({ message: fallbackMessage });
}

// GET /api/extra-hours/search?studentId=64-12345 (req 85, coordinator only)
async function searchByStudentId(req, res) {
  try {
    const result = await searchRequestsByStudentId(req.query.studentId);
    return res.json(result);
  } catch (error) {
    return sendError(res, error, 'Failed to search extra-hours requests');
  }
}

// GET /api/extra-hours?advisor=&decision=&settlementOption=&settlementStatus=&studentId=&page=&limit=
// (req 86, coordinator only)
async function listExtraHoursRequests(req, res) {
  try {
    const result = await listRequests(req.query);
    return res.json(result);
  } catch (error) {
    return sendError(res, error, 'Failed to load extra-hours requests');
  }
}

// GET /api/extra-hours/advisors (req 86, coordinator only): fills the Advisor filter dropdown.
async function getAdvisors(req, res) {
  try {
    const result = await listAdvisors();
    return res.json(result);
  } catch (error) {
    return sendError(res, error, 'Failed to load advisors');
  }
}

// PATCH /api/extra-hours/:id/decision  body: { decision: 'Approved' | 'Rejected', note }
// (req 87, coordinator only)
async function decideExtraHoursRequest(req, res) {
  try {
    const result = await decideRequest(req.params.id, req.body, req.user._id);
    return res.json(result);
  } catch (error) {
    return sendError(res, error, 'Failed to save the decision');
  }
}

// GET /api/extra-hours/mine?decision=Approved (req 88, advising students only)
async function listMyExtraHoursRequests(req, res) {
  try {
    const result = await listMyRequests(req.user._id, req.query);
    return res.json(result);
  } catch (error) {
    return sendError(res, error, 'Failed to load your extra-hours requests');
  }
}

// GET /api/extra-hours/mine/:id (req 88, advising students only)
async function getMyExtraHoursRequest(req, res) {
  try {
    const result = await getMyRequest(req.user._id, req.params.id);
    return res.json(result);
  } catch (error) {
    return sendError(res, error, 'Failed to load the extra-hours request');
  }
}

// GET /api/extra-hours/:id/history (req 95: coordinator, submitting advisor, owning advising student)
async function getExtraHoursHistory(req, res) {
  try {
    const result = await getRequestHistory(req.params.id, req.user);
    return res.json(result);
  } catch (error) {
    return sendError(res, error, 'Failed to load the request history');
  }
}

module.exports = {
  searchByStudentId,
  listExtraHoursRequests,
  getAdvisors,
  decideExtraHoursRequest,
  listMyExtraHoursRequests,
  getMyExtraHoursRequest,
  getExtraHoursHistory,
};
