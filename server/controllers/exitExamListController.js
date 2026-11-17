// ============================================================
// Lists exit exam requests for the review pages (Reqs 108 + 109).
// The coordinator sees every request; an advisor sees the ones they sent.
// Creating and reviewing a request stay in exitExamController.js.
// ============================================================

const ExitExamRequest = require('../models/ExitExamRequest');
const { isAdvisor } = require('../utils/roles');

const STATUSES = ['Pending', 'Approved', 'Rejected'];

// GET /api/exit-exam-requests?status=Pending
exports.listExitExamRequests = async (req, res) => {
  try {
    const filter = {};
    if (req.user.role === 'coordinator') {
      // every request
    } else if (isAdvisor(req.user)) {
      filter.advisor = req.user._id;
    } else {
      return res.status(403).json({ message: 'Access denied for this role' });
    }

    const { status } = req.query;
    if (status) {
      if (!STATUSES.includes(status)) return res.status(400).json({ message: 'Invalid status' });
      filter.status = status;
    }

    const requests = await ExitExamRequest.find(filter)
      .populate('student', 'studentId fullName email')
      .populate('course', 'courseCode name creditHours')
      .populate('advisor', 'fullName email')
      .populate('reviewedBy', 'fullName')
      .sort({ createdAt: -1 });

    return res.json({ count: requests.length, requests });
  } catch (error) {
    console.error('List exit exam requests failed:', error.message);
    return res.status(500).json({ message: 'Could not load exit exam requests' });
  }
};
