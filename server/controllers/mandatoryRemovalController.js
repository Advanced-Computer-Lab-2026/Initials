const mongoose = require('mongoose');
const MandatoryRemovalRequest = require('../models/MandatoryRemovalRequest');
const { CASE_TYPES } = require('../models/MandatoryRemovalRequest');
const Student = require('../models/Student');
const Course = require('../models/Course');

//Advisor creates a removal request.
exports.createRemovalRequest = async (req, res) => {
try {
    const { studentId, courseId, caseType, reason } = req.body || {};

    if (!mongoose.isValidObjectId(studentId) || !mongoose.isValidObjectId(courseId)) {
    return res.status(400).json({ message: 'Choose a valid student and course' });
    }
    if (!CASE_TYPES.includes(caseType)) {
    return res.status(400).json({ message: 'Choose a valid removal case' });
    }
    if (typeof reason !== 'string' || !reason.trim()) {
    return res.status(400).json({ message: 'Enter a reason for the removal' });
    }

    const student = await Student.findById(studentId);
    if (!student) return res.status(404).json({ message: 'Student not found' });
    if (student.studentType !== 'Advising') {
    return res.status(400).json({ message: 'Only advising students can have mandatory courses removed' });
    }

    const course = await Course.findById(courseId);
    if (!course) return res.status(404).json({ message: 'Course not found' });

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

    return res.status(201).json({ message: 'Removal request submitted', request });
} catch (error) {
    console.error('Create removal request failed:', error.message);
    return res.status(500).json({ message: 'Could not submit the removal request' });
}
};

// Reqs 65, 66, 67: Coordinator lists, searches and filters requests.
exports.listRemovalRequests = async (req, res) => {
try {
    const { q = '', advisor, status, from, to } = req.query;
    const filter = {};

    if (status) filter.status = status;
    if (advisor) {
    if (!mongoose.isValidObjectId(advisor)) {
        return res.status(400).json({ message: 'Invalid advisor' });
    }
    filter.advisor = advisor;
    }
    if (from || to) {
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