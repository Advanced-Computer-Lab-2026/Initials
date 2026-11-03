// Handlers for /api/extra-hours. Keep these thin: read the input, call the
// service, send the response. Rules and database work live in services/.

const { searchRequestsByStudentId } = require('../services/extraHoursService');

// Errors with a statusCode are expected (bad input, not found); anything else is a 500.
function sendError(res, error, fallbackMessage) {
  if (error.statusCode) {
    return res.status(error.statusCode).json({ message: error.message });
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

module.exports = { searchByStudentId };
