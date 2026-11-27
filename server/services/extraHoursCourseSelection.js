const StudentSchedule = require('../models/StudentSchedule');
const mandatorySelection = require('./mandatorySelectionService');
const { courseCategory } = require('./bachelorProjectService');
const { eligibleOtherCourses } = require('./eligibleCourseService');
const { summarizeDraft } = require('./extraHoursDraftSummary');

function requestableCourses(student, term, selection, schedule) {
  const activeSelection = { ...selection, mandatory: selection.mandatory.filter(course => !course.removalApproved) };
  const mandatoryIds = new Set(activeSelection.mandatory.filter(mandatorySelection.isMandatoryDue).map(course => course.id));
  const eligibleOfferings = new Set(eligibleOtherCourses(student, term, activeSelection, schedule).map(course => course.offeringId));
  return selection.offerings.filter(offering => {
    const course = offering.course;
    if (!course || selection.completed.has(String(course._id))) return false;
    if (!offering.isPublished || String(offering.term) !== String(term._id) || !(course.offeringSeason || []).includes(term.season)) return false;
    if (schedule?.bachelorProject?.season && !courseCategory(course)) return false;
    return mandatoryIds.has(String(course._id)) || eligibleOfferings.has(String(offering._id));
  }).map(offering => offering.course).sort((a, b) => a.courseCode.localeCompare(b.courseCode));
}

async function loadRequestableCourseContext(student, term) {
  const [selection, schedule] = await Promise.all([
    mandatorySelection.loadMandatorySelection(student, term._id, { term }),
    StudentSchedule.findOne({ student: student._id, term: term._id }).lean(),
  ]);
  const summary = summarizeDraft(selection, schedule);
  const saved = new Set(schedule.courses.map(assignment => String(assignment.courseOffering)));
  const savedCourseIds = new Set(selection.offerings.filter(offering => saved.has(String(offering._id))).map(offering => String(offering.course?._id)));
  return { selection, schedule, summary, courses: requestableCourses(student, term, selection, schedule).filter(course => !savedCourseIds.has(String(course._id))) };
}

module.exports = { loadRequestableCourseContext, requestableCourses };
