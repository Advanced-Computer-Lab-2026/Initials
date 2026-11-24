const StudentSchedule = require('../models/StudentSchedule');
const ScheduleTemplate = require('../models/ScheduleTemplate');
const SwapRequest = require('../models/SwapRequest');
const WorkflowAction = require('../models/WorkflowAction');
const {
  courseCodesFromSlots,
  setsMatch,
  renderTemplateSchedule,
} = require('../controllers/swapEligibleGroupsController');
const { swapDeadlinePassed } = require('../utils/swapRules');

// Register models used by populate().
require('../models/Term');
require('../models/Course');
require('../models/CourseOffering');
require('../models/Slot');

const SLOT_FIELDS = ['lectureSlots', 'tutorialSlots', 'labSlots'];

const SCHEDULE_POPULATE = [
  { path: 'courses.courseOffering', populate: { path: 'course', select: 'courseCode name' } },
  ...SLOT_FIELDS.map((path) => ({ path: `courses.${path}` })),
];

function termName(term) {
  return `${term.season} ${term.academicYear}`;
}

function termSummary(term, now = new Date()) {
  return {
    id: term._id,
    name: termName(term),
    scheduleSwapDeadline: term.scheduleSwapDeadline,
    deadlinePassed: swapDeadlinePassed(term, now),
  };
}

function loadProcessedSchedule(studentId, termId) {
  return StudentSchedule.findOne({ student: studentId, term: termId, status: 'Processed' })
    .populate(SCHEDULE_POPULATE);
}

function loadProcessedSchedulesById(ids, termId) {
  return StudentSchedule.find({ _id: { $in: ids }, term: termId, status: 'Processed' })
    .populate(SCHEDULE_POPULATE);
}

// A processed schedule as { studyGroup, courseCodes, sessions, daysOff },
// or null when its course or slot references can't be resolved.
function describeSchedule(schedule) {
  if (!schedule || schedule.courses.length === 0) return null;

  // Shape each slot like a template slot so renderTemplateSchedule (Req 34) can draw it.
  const slots = [];
  for (const assignment of schedule.courses) {
    const course = assignment.courseOffering?.course;
    if (!course?.courseCode) return null;

    for (const field of SLOT_FIELDS) {
      for (const slot of assignment[field]) {
        if (!slot) return null;
        slots.push({ ...slot.toObject(), _id: slot._id, courseOffering: { course } });
      }
    }
  }

  const courseCodes = courseCodesFromSlots(slots);
  if (!courseCodes) return null;

  const { sessions, daysOff } = renderTemplateSchedule(slots);
  return {
    studyGroup: schedule.studyGroup,
    courseCodes: [...courseCodes].sort(),
    sessions,
    daysOff,
  };
}

// Req 34's rule: published tutorials of the same term, major and semester, other than the
// student's own, whose course-code set exactly matches the student's.
async function findEligibleGroups({ termId, major, semester, currentGroup, courseCodes }) {
  const templates = await ScheduleTemplate.find({
    term: termId,
    isPublished: true,
    major,
    semester,
    studyGroup: { $ne: currentGroup },
  }).populate({
    path: 'slots',
    populate: { path: 'courseOffering', populate: { path: 'course', select: 'courseCode name' } },
  });

  const studentCodes = new Set(courseCodes);
  const groups = [];

  for (const template of templates) {
    const templateCodes = courseCodesFromSlots(template.slots);
    if (!templateCodes || !setsMatch(studentCodes, templateCodes)) continue;

    const { sessions, daysOff } = renderTemplateSchedule(template.slots);
    groups.push({ studyGroup: template.studyGroup, sessions, daysOff });
  }

  return groups.sort((a, b) => a.studyGroup.localeCompare(b.studyGroup, undefined, { numeric: true }));
}

// Open requests whose term's swap deadline has passed become Expired, and the student's
// workflow records it (shown as "Swap Expired" in the workflow status list).
async function expireOverdueRequests(studentId, now = new Date()) {
  const open = await SwapRequest.find({ student: studentId, status: 'Open' }).populate('term', 'scheduleSwapDeadline');

  for (const request of open) {
    if (!swapDeadlinePassed(request.term, now)) continue;

    const updated = await SwapRequest.findOneAndUpdate(
      { _id: request._id, status: 'Open' },
      { status: 'Expired', statusChangedAt: request.term?.scheduleSwapDeadline ?? now }
    );
    if (updated) {
      await WorkflowAction.create({
        student: studentId,
        action: 'SWAP_EXPIRED',
        completedAt: request.term?.scheduleSwapDeadline ?? now,
        performedBy: { name: 'System', role: 'system' },
      });
    }
  }
}

module.exports = {
  termName,
  termSummary,
  loadProcessedSchedule,
  loadProcessedSchedulesById,
  describeSchedule,
  findEligibleGroups,
  expireOverdueRequests,
};
