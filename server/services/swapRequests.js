const StudentSchedule = require('../models/StudentSchedule');
const ScheduleTemplate = require('../models/ScheduleTemplate');
const SwapRequest = require('../models/SwapRequest');
const WorkflowAction = require('../models/WorkflowAction');
const mongoose = require('mongoose');
const Term = require('../models/Term');
const { requiredSessionsOf } = require('../utils/groupRules');
const {
  courseCodesFromSlots,
  setsMatch,
  renderTemplateSchedule,
} = require('../controllers/swapEligibleGroupsController');
const { swapDeadlinePassed } = require('../utils/swapRules');

// Register models used by populate().
require('../models/Course');
require('../models/CourseOffering');
require('../models/Slot');

const SLOT_FIELDS = ['lectureSlots', 'tutorialSlots', 'labSlots'];

const SCHEDULE_POPULATE = [
  { path: 'courses.courseOffering', populate: { path: 'course', select: 'courseCode name lectureHours tutorialHours labHours' } },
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

function loadProcessedSchedule(studentId, termId, session) {
  return StudentSchedule.findOne({ student: studentId, term: termId, status: 'Processed' }, null, { session })
    .populate(SCHEDULE_POPULATE);
}

function loadProcessedSchedulesById(ids, termId) {
  return StudentSchedule.find({ _id: { $in: ids }, term: termId, status: 'Processed' })
    .populate(SCHEDULE_POPULATE);
}

// A processed schedule as { studyGroup, courseCodes, sessions, daysOff },
// or null when its course or slot references can't be resolved.
function describeSchedule(schedule) {
  if (!schedule?.studyGroup || !schedule.courses?.length) return null;

  // Shape each slot like a template slot so renderTemplateSchedule (Req 34) can draw it.
  const slots = [];
  const seenSlots = new Set();
  for (const assignment of schedule.courses) {
    const offering = assignment.courseOffering;
    const course = offering?.course;
    if (!course?.courseCode) return null;
    if (offering.term && schedule.term && String(offering.term) !== String(schedule.term)) return null;
    if (!SLOT_FIELDS.some(field => assignment[field]?.length)) return null;
    const required = requiredSessionsOf([], course);
    const hasWorkload = Object.values(required).some(count => count > 0);

    for (const field of SLOT_FIELDS) {
      const type = field.replace('Slots', '');
      if (hasWorkload && (assignment[field]?.length || 0) !== required[type]) return null;
      for (const slot of assignment[field] || []) {
        if (!slot || slot.type !== type || seenSlots.has(String(slot._id))) return null;
        if (offering.slots?.length && !offering.slots.some(id => String(id) === String(slot._id))) return null;
        seenSlots.add(String(slot._id));
        slots.push({ ...(slot.toObject ? slot.toObject() : slot), _id: slot._id, courseOffering: { course } });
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
async function findEligibleGroups({ termId, major, semester, currentGroup, courseCodes, session }) {
  const templates = await ScheduleTemplate.find({
    term: termId,
    isPublished: true,
    major,
    semester,
    studyGroup: { $ne: currentGroup },
  }, null, { session }).populate({
    path: 'slots',
    populate: { path: 'courseOffering', populate: { path: 'course', select: 'courseCode name lectureHours tutorialHours labHours' } },
  });

  const studentCodes = new Set(courseCodes);
  const groups = [];

  for (const template of templates) {
    const templateCodes = courseCodesFromSlots(template.slots);
    if (!templateCodes || !setsMatch(studentCodes, templateCodes)) continue;
    if (template.slots.some(slot => slot.courseOffering.isPublished === false)) continue;

    const assignments = new Map();
    for (const slot of template.slots) {
      const key = String(slot.courseOffering._id || slot.courseOffering.course.courseCode);
      if (!assignments.has(key)) assignments.set(key, {
        courseOffering: slot.courseOffering, lectureSlots: [], tutorialSlots: [], labSlots: [],
      });
      assignments.get(key)[`${slot.type}Slots`]?.push(slot);
    }
    const described = describeSchedule({
      studyGroup: template.studyGroup, term: termId, courses: [...assignments.values()],
    });
    if (!described || !setsMatch(studentCodes, new Set(described.courseCodes))) continue;
    groups.push({ studyGroup: template.studyGroup, sessions: described.sessions, daysOff: described.daysOff });
  }

  return groups.sort((a, b) => a.studyGroup.localeCompare(b.studyGroup, undefined, { numeric: true }));
}

// Open requests whose term's swap deadline has passed become Expired, and the student's
// workflow records it (shown as "Swap Expired" in the workflow status list).
async function expireOverdueRequests(studentId, now = new Date()) {
  const open = await SwapRequest.find({ student: studentId, status: 'Open' }).populate('term', 'scheduleSwapDeadline');

  for (const request of open) {
    if (!swapDeadlinePassed(request.term, now)) continue;

    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const term = request.term ? await Term.findById(request.term._id).session(session).lean() : null;
        if (!swapDeadlinePassed(term, now)) return;
        if (term) {
          const locked = await Term.updateOne({
            _id: term._id, scheduleSwapDeadline: term.scheduleSwapDeadline ?? null,
          }, { $inc: { __v: 1 } }, { session, timestamps: false });
          if (locked.matchedCount !== 1) return;
        }
        const deadline = term?.scheduleSwapDeadline ? new Date(term.scheduleSwapDeadline) : null;
        const expiredAt = deadline && Number.isFinite(deadline.getTime()) ? deadline : now;
        const updated = await SwapRequest.findOneAndUpdate(
          { _id: request._id, student: studentId, status: 'Open' },
          { status: 'Expired', statusChangedAt: expiredAt },
          { session }
        );
        if (!updated) return;
        await WorkflowAction.create([{
          student: studentId, term: term?._id ?? null, action: 'SWAP_EXPIRED',
          completedAt: expiredAt, performedBy: { name: 'System', role: 'system' },
        }], { session });
      });
    } finally {
      await session.endSession();
    }
  }
}

module.exports = {
  SCHEDULE_POPULATE,
  termName,
  termSummary,
  loadProcessedSchedule,
  loadProcessedSchedulesById,
  describeSchedule,
  findEligibleGroups,
  expireOverdueRequests,
};
