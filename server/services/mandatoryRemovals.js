const CourseOffering = require('../models/CourseOffering');
const StudentSchedule = require('../models/StudentSchedule');

// Req 69: an approved removal takes the course out of the student's unprocessed drafts.
// Advising drafts (Group A, Reqs 62-63, 74) are StudentSchedule documents with
// status 'Draft'. They store courses by course offering, so we find every offering
// of the removed course and drop those entries. Processed schedules are never touched.
// The mandatory list itself already skips approved removals: Group A's
// services/advisingApprovals.js reads approved mandatoryremovalrequests.
async function removeCourseFromUnprocessedDrafts(studentId, courseId) {
const offeringIds = await CourseOffering.find({ course: courseId }).distinct('_id');
if (offeringIds.length === 0) return 0;

const removed = new Set(offeringIds.map(String));
const drafts = await StudentSchedule.find({
    student: studentId,
    status: 'Draft',
    'courses.courseOffering': { $in: offeringIds },
});

for (const draft of drafts) {
    draft.courses = draft.courses.filter((entry) => !removed.has(String(entry.courseOffering)));
    draft.totalCreditHours = draft.courses.reduce((sum, entry) => sum + (entry.creditHours || 0), 0);
    await draft.save();
}

return drafts.length;
}

module.exports = { removeCourseFromUnprocessedDrafts };