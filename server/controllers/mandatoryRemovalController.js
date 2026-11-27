const notifications = require('../services/notificationDispatcher');
const mongoose = require('mongoose');
const MandatoryRemovalRequest = require('../models/MandatoryRemovalRequest');
const { CASE_TYPES } = require('../models/MandatoryRemovalRequest');
const Student = require('../models/Student');
const Course = require('../models/Course');
const { notifyMany } = require('../services/notificationService');
const { removeCourseFromUnprocessedDrafts } = require('../services/mandatoryRemovals');
const { loadRemovalEligibility } = require('../services/mandatoryRemovalEligibility');

// The advisor can identify the student by student ID ("61-1004") or MongoDB _id.
function findStudent(value) {
const key = typeof value === 'string' ? value.trim() : '';
if (!key) return null;
return mongoose.isValidObjectId(key)
    ? Student.findById(key)
    : Student.findOne({ studentId: key });
}

// The course can be given by course code ("CSEN 301") or MongoDB _id.
function findCourse(value) {
const key = typeof value === 'string' ? value.trim() : '';
if (!key) return null;
return mongoose.isValidObjectId(key)
    ? Course.findById(key)
    : Course.findOne({ courseCode: key });
}

// Req 64: Advisor creates a removal request.
exports.getRemovalEligibility = async (req, res) => {
try {
    const student = await findStudent(req.params.studentId);
    if (!student || student.studentType !== 'Advising' || !student.isActive) return res.status(404).json({ message: 'Active advising student not found' });
    res.set('Cache-Control', 'private, no-store');
    return res.json(await loadRemovalEligibility(student, req.query.termId));
} catch (error) {
    return res.status(error.status || 500).json({ message: error.status ? error.message : 'Could not check removal eligibility' });
}
};

exports.createRemovalRequest = async (req, res) => {
try {
    const { studentId, courseId, caseType, reason } = req.body || {};

    if (!CASE_TYPES.includes(caseType)) {
    return res.status(400).json({ message: 'Choose a valid removal case' });
    }
    if (typeof reason !== 'string' || !reason.trim()) {
    return res.status(400).json({ message: 'Enter a reason for the removal' });
    }

    const student = await findStudent(studentId);
    if (!student) return res.status(404).json({ message: 'Student not found' });
    if (student.studentType !== 'Advising') {
    return res.status(400).json({ message: 'Only advising students can have mandatory courses removed' });
    }

    const course = await findCourse(courseId);
    if (!course) return res.status(404).json({ message: 'Course not found' });

    if (!student.isActive) return res.status(400).json({ message: 'This student account is inactive' });
    const eligibility = await loadRemovalEligibility(student, req.body.termId);
    const eligibleCourse = eligibility.courses.find(item => item.courseId === String(course._id));
    if (!eligibleCourse?.cases.some(item => item.value === caseType)) {
    return res.status(400).json({ message: 'This course is not eligible for the selected removal case. Refresh the eligibility check.' });
    }

    const pending = await MandatoryRemovalRequest.exists({
    student: student._id,
    course: course._id,
    status: 'Pending',
    });
    if (pending) {
    return res.status(409).json({ message: 'A pending request for this course already exists' });
    }

    const request = await MandatoryRemovalRequest.create({
    student: student._id,
    course: course._id,
    advisor: req.user._id,
    caseType,
    reason: reason.trim(),
    });

    await notifications.safeEmit('MANDATORY_REMOVAL_REQUESTED', { studentId: student._id, dedupeKey: String(request._id), details: course.courseCode });
    return res.status(201).json({ message: 'Removal request submitted', request });
} catch (error) {
    console.error('Create removal request failed:', error.message);
    return res.status(error.status || 500).json({ message: error.status ? error.message : 'Could not submit the removal request' });
}
};

// Reqs 65, 66, 67: Coordinator lists, searches and filters requests.
// Query: ?q=<student ID, course code, advisor name or GUC email>&advisor=<id>&status=&date=YYYY-MM-DD
exports.listRemovalRequests = async (req, res) => {
try {
    const { q = '', advisor, status, date, from, to } = req.query;
    const filter = {};

    if (status) filter.status = status;
    if (advisor) {
    if (!mongoose.isValidObjectId(advisor)) {
        return res.status(400).json({ message: 'Invalid advisor' });
    }
    filter.advisor = advisor;
    }
    if (date) {
    const start = typeof date === 'string' && /^[1-9]\d{3}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00.000Z`) : null;
    if (!start || !Number.isFinite(start.getTime()) || start.toISOString().slice(0, 10) !== date) {
        return res.status(400).json({ message: 'Choose a valid submission date' });
    }
    filter.createdAt = { $gte: start, $lt: new Date(start.getTime() + 86400000) };
    } else if (from || to) {
    filter.createdAt = {};
    if (from) filter.createdAt.$gte = new Date(from);
    if (to) {
        const end = new Date(to);
        end.setHours(23, 59, 59, 999); // include the whole "to" day
        filter.createdAt.$lte = end;
    }
    }

    const requests = await MandatoryRemovalRequest.find(filter)
    .populate('student', 'studentId fullName email')
    .populate('course', 'courseCode name')
    .populate('advisor', 'fullName email')
    .sort({ createdAt: -1 })
    .lean();

    const term = String(q).trim().toLowerCase();
    const results = term
    ? requests.filter((r) =>
        [r.student?.studentId, r.course?.courseCode, r.advisor?.fullName, r.advisor?.email].some(
            (value) => value && String(value).toLowerCase().includes(term)
        )
        )
    : requests;

    return res.json({ requests: results });
} catch (error) {
    console.error('List removal requests failed:', error.message);
    return res.status(500).json({ message: 'Could not load removal requests' });
}
};

// Req 68: Coordinator opens one request to see its details.
exports.getRemovalRequest = async (req, res) => {
try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({ message: 'Invalid request' });
    }

    const request = await MandatoryRemovalRequest.findById(id)
    .populate('student', 'studentId fullName email major currentSemester completedHours academicStanding advisingReason')
    .populate('course', 'courseCode name creditHours courseType recommendedSemester')
    .populate('advisor', 'fullName email')
    .populate('decidedBy', 'fullName email')
    .lean();

    if (!request) return res.status(404).json({ message: 'Removal request not found' });

    return res.json({ request });
} catch (error) {
    console.error('Get removal request failed:', error.message);
    return res.status(500).json({ message: 'Could not load the removal request' });
}
};

// Req 69: Coordinator approves or rejects with a response note.
// Body: { decision: 'Approved' | 'Rejected', responseNote }
// An approved course stops being mandatory (Group A's services/advisingApprovals.js reads
// approved requests) and is removed from the student's unprocessed draft schedules.
exports.decideRemovalRequest = async (req, res) => {
try {
    const { id } = req.params;
    const { decision, responseNote } = req.body || {};

    if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({ message: 'Invalid request' });
    }
    if (!['Approved', 'Rejected'].includes(decision)) {
    return res.status(400).json({ message: 'Decision must be Approved or Rejected' });
    }
    if (typeof responseNote !== 'string' || !responseNote.trim()) {
    return res.status(400).json({ message: 'Enter a response note' });
    }

    // Only a Pending request can be decided; checking and updating in one step means two
    // coordinators can't decide the same request at the same time.
    const request = await MandatoryRemovalRequest.findOneAndUpdate(
    { _id: id, status: 'Pending' },
    {
        status: decision,
        responseNote: responseNote.trim(),
        decidedBy: req.user._id,
        decidedAt: new Date(),
    },
    { new: true }
    )
    .populate('student', 'studentId fullName')
    .populate('course', 'courseCode name');

    if (!request) {
    const exists = await MandatoryRemovalRequest.exists({ _id: id });
    return exists
        ? res.status(409).json({ message: 'This request has already been decided' })
        : res.status(404).json({ message: 'Removal request not found' });
    }

    // Approved: take the course out of the student's unprocessed drafts.
    let draftsUpdated = 0;
    let draftWarning;
    if (decision === 'Approved') {
    try {
        draftsUpdated = await removeCourseFromUnprocessedDrafts(request.student._id, request.course._id);
    } catch (draftError) {
        console.error('Removing course from drafts failed:', draftError.message);
        draftWarning = 'The decision was saved, but the course could not be removed from the student\'s drafts.';
    }
    }

    // Tell the advisor and the student. A failed notification must not undo the decision.
    try {
    const courseCode = request.course?.courseCode || 'the course';
    await notifyMany([request.advisor, request.student?._id], {
        type: 'mandatory-removal-decision',
        title: `Mandatory-course removal ${decision.toLowerCase()}`,
        message: `The request to remove ${courseCode} was ${decision.toLowerCase()}: ${request.responseNote}`,
    });
    } catch (notifyError) {
    console.error('Removal decision notification failed:', notifyError.message);
    }

    return res.json({ message: `Removal request ${decision.toLowerCase()}`, request, draftsUpdated, draftWarning });
} catch (error) {
    console.error('Decide removal request failed:', error.message);
    return res.status(500).json({ message: 'Could not save the decision' });
}
};
