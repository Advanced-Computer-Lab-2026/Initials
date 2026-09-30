const Student = require('../models/Student');
const WorkflowAction = require('../models/WorkflowAction');
const { getWorkflowState } = require('../services/workflowStatus');

// GET /api/students/workflow-status
async function listStudentWorkflowStatuses(req, res) {
  try {
    const [students, latestActions] = await Promise.all([
      Student.find().sort({ fullName: 1 }).lean(),
      WorkflowAction.aggregate([
        { $sort: { completedAt: -1, _id: -1 } },
        {
          $group: {
            _id: '$student',
            action: { $first: '$action' },
            completedAt: { $first: '$completedAt' },
          },
        },
      ]),
    ]);

    const latestByStudent = new Map(latestActions.map((a) => [String(a._id), a]));

    const rows = students.map((student) => {
      const latest = latestByStudent.get(String(student._id));
      const { status, blockingStep } = getWorkflowState(student.studentType, latest?.action);

      return {
        id: student._id,
        fullName: student.fullName,
        gucEmail: student.gucEmail,
        studentId: student.studentId,
        studentType: student.studentType,
        major: student.major,
        currentSemester: student.currentSemester,
        advisor: student.advisor?.name ? student.advisor : null,
        workflowStatus: status,
        blockingStep,
        lastUpdatedAt: latest?.completedAt ?? student.updatedAt,
      };
    });

    res.json(rows);
  } catch (err) {
    console.error('Failed to list student workflow statuses:', err);
    res.status(500).json({ message: 'Failed to load students' });
  }
}

module.exports = { listStudentWorkflowStatuses };
