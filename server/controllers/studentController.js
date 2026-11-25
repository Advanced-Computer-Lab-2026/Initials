const mongoose = require('mongoose');
const Student = require('../models/Student');
const WorkflowAction = require('../models/WorkflowAction');
const { getWorkflowState, getStatuses, getBlockingSteps } = require('../services/workflowStatus');
const { STUDENT_TYPES, MAJORS, ACADEMIC_STANDINGS } = require('../utils/enums');
const User = require('../models/User');

async function getFilterOptions(_req, res, next) {
  try {
    const advisors = await User.find({ role: 'ta', inAdvisingSystem: true }).select('fullName').sort({ fullName: 1 }).lean();
    res.json({
      type: STUDENT_TYPES,
      advisor: ['No advisor', ...advisors.map((advisor) => advisor.fullName)],
      major: [...new Set([...MAJORS, ...require('../../shared/academicOptions.json').majors])],
      semester: Array.from({ length: 10 }, (_, index) => String(index + 1)),
      standing: [...ACADEMIC_STANDINGS, 'Not set'],
      status: ['No schedule yet', ...new Set(STUDENT_TYPES.flatMap(getStatuses))],
      blocking: getBlockingSteps(),
      account: ['active', 'inactive'],
    });
  } catch (error) { next(error); }
}
const { getLatestActions, buildPendingWork } = require('../services/studentWorkflow');
const { getPendingRequests } = require('../services/pendingRequests');
const { listScheduleHistory, MAX_PAGE_SIZE } = require('../services/scheduleHistory');

const ADVISOR_FIELDS = 'fullName email';

const SEARCH_LIMIT = 50;
// Students share the users collection with staff. Check the role as well as the discriminator.
const STUDENT_FILTER = { role: 'student', studentType: { $in: STUDENT_TYPES } };

function toStudentRow(student, latest) {
  const { status, blockingStep } = getWorkflowState(student.studentType, latest?.action);

  return {
    id: student._id,
    fullName: student.fullName,
    gucEmail: student.email,
    studentId: student.studentId,
    studentType: student.studentType,
    major: student.major,
    currentSemester: student.currentSemester,
    academicStanding: student.academicStanding,
    accountStatus: student.isActive ? 'active' : 'inactive',
    advisor: student.advisor ? { name: student.advisor.fullName, email: student.advisor.email } : null,
    workflowStatus: status,
    blockingStep,
    lastUpdatedAt: latest?.completedAt ?? student.updatedAt,
  };
}

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// GET /api/students/workflow-status
async function listStudentWorkflowStatuses(req, res) {
  try {
    const [students, latestByStudent] = await Promise.all([
      Student.find(STUDENT_FILTER).populate('advisor', ADVISOR_FIELDS).sort({ fullName: 1 }).lean(),
      getLatestActions(),
    ]);

    res.json(students.map((s) => toStudentRow(s, latestByStudent.get(String(s._id)))));
  } catch (err) {
    console.error('Failed to list student workflow statuses:', err);
    res.status(500).json({ message: 'Failed to load students' });
  }
}

// GET /api/students/pending-work
async function getPendingWork(req, res) {
  try {
    const [students, latestByStudent, pending] = await Promise.all([
      Student.find().populate('advisor', ADVISOR_FIELDS).sort({ fullName: 1 }).lean(),
      getLatestActions(),
      getPendingRequests(),
    ]);

    const rows = students.map((s) => toStudentRow(s, latestByStudent.get(String(s._id))));
    res.json({ ...buildPendingWork(rows, pending.requests), unavailableRequestTypes: pending.failed });
  } catch (err) {
    console.error('Failed to load pending work:', err);
    res.status(500).json({ message: 'Failed to load pending work' });
  }
}

// GET /api/students/search?q=<student ID, full name or GUC email>
async function searchStudents(req, res) {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (!q) {
    return res.status(400).json({ message: 'Enter a student ID, full name or GUC email' });
  }

  try {
    const pattern = new RegExp(escapeRegex(q), 'i');
    const students = await Student.find({
      ...STUDENT_FILTER,
      $or: [{ studentId: pattern }, { fullName: pattern }, { email: pattern }],
    })
      .populate('advisor', ADVISOR_FIELDS)
      .sort({ fullName: 1 })
      .limit(SEARCH_LIMIT)
      .lean();

    const latestByStudent = await getLatestActions(students.map((s) => s._id));
    res.json(students.map((s) => toStudentRow(s, latestByStudent.get(String(s._id)))));
  } catch (err) {
    console.error('Failed to search students:', err);
    res.status(500).json({ message: 'Failed to search students' });
  }
}

// GET /api/students/:id
async function getStudentDetails(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(404).json({ message: 'Student not found' });
  }

  try {
    const student = await Student.findOne({ ...STUDENT_FILTER, _id: req.params.id }).populate('advisor', ADVISOR_FIELDS).lean();
    if (!student) {
      return res.status(404).json({ message: 'Student not found' });
    }

    if (req.query?.view === 'summary') {
      const latest = await WorkflowAction.findOne({ student: student._id })
        .sort({ completedAt: -1, _id: -1 }).lean();
      return res.json(toStudentRow(student, latest));
    }

    const [actions, { entries: scheduleHistory }] = await Promise.all([
      WorkflowAction.find({ student: student._id }).sort({ completedAt: 1, _id: 1 }).lean(),
      student.studentType === 'Advising'
        ? listScheduleHistory({ studentId: student._id, pageSize: MAX_PAGE_SIZE })
        : Promise.resolve({ entries: [] }),
    ]);
    const latest = actions[actions.length - 1];
    // Processing and reopening history (req 123); only advising students have one.

    res.json({
      ...toStudentRow(student, latest),
      scheduleHistory,
      history: actions.map((a) => ({
        id: a._id,
        action: a.action,
        status: getWorkflowState(student.studentType, a.action).status,
        completedAt: a.completedAt,
        performedBy: a.performedBy?.name ? a.performedBy : null,
        reason: a.reason || null,
      })),
    });
  } catch (err) {
    console.error('Failed to load student details:', err);
    res.status(500).json({ message: 'Failed to load student' });
  }
}

module.exports = { listStudentWorkflowStatuses, getPendingWork, searchStudents, getStudentDetails, getFilterOptions };
