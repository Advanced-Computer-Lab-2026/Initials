// Gives ONE test student a Processed schedule so Req. 116 "Sync now" can be tested.
//
//   node seed/processTestSchedule.js                      -> parte.tester@student.guc.edu.eg
//   node seed/processTestSchedule.js <student-email>      -> another student
//   node seed/processTestSchedule.js --dry-run            -> show what would be written, write nothing
//   node seed/processTestSchedule.js --remove             -> undo: delete the schedule + PROCESSED action
//
// What it writes (only for that one student):
//   1. one StudentSchedule built from a published ScheduleTemplate of the current term
//   2. one WorkflowAction "PROCESSED" (Advising students only, so their status shows "Processed")
//   3. +1 on assignedCount of the slots that still have room
// Running it twice does nothing the second time.

require('dotenv').config();

const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Term = require('../models/Term');
const Student = require('../models/Student');
const ScheduleTemplate = require('../models/ScheduleTemplate');
const StudentSchedule = require('../models/StudentSchedule');
const WorkflowAction = require('../models/WorkflowAction');
const Slot = require('../models/Slot');
require('../models/CourseOffering'); // registered so populate() can resolve the references
require('../models/Course');
const { pickCurrentTerm } = require('../utils/termRules');

const DEFAULT_EMAIL = 'parte.tester@student.guc.edu.eg';
const PERFORMER = { name: 'Part E test script', role: 'administrator' };

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith('--')));
const email = (args.find((a) => !a.startsWith('--')) || DEFAULT_EMAIL).toLowerCase();
const dryRun = flags.has('--dry-run');

// Same grouping the real assignment uses: one entry per course offering.
function groupByOffering(slots) {
  const map = new Map();
  for (const slot of slots) {
    const offering = slot.courseOffering;
    if (!offering) continue;
    const key = String(offering._id);
    if (!map.has(key)) map.set(key, { offering, lectureSlots: [], tutorialSlots: [], labSlots: [] });
    const entry = map.get(key);
    if (slot.type === 'lecture') entry.lectureSlots.push(slot._id);
    else if (slot.type === 'tutorial') entry.tutorialSlots.push(slot._id);
    else if (slot.type === 'lab') entry.labSlots.push(slot._id);
  }
  return [...map.values()];
}

// Prefer this student's own major/semester; fall back to the same major, then anything published.
async function findTemplate(term, student) {
  const populate = { path: 'slots', populate: { path: 'courseOffering', populate: { path: 'course' } } };
  const base = { term: term._id, isPublished: true };
  const candidates = [
    { ...base, major: student.major, semester: student.currentSemester },
    { ...base, major: student.major },
    base,
  ];
  for (const filter of candidates) {
    const template = await ScheduleTemplate.findOne(filter).populate(populate);
    if (template && template.slots.length) return template;
  }
  return null;
}

// Advising students are "Processed" only when their NEWEST workflow action is PROCESSED.
async function ensureProcessedAction(student) {
  if (student.studentType !== 'Advising') return;
  const latest = await WorkflowAction.findOne({ student: student._id }).sort({ completedAt: -1 }).lean();
  if (latest?.action === 'PROCESSED') {
    console.log('Workflow status is already Processed.');
    return;
  }
  await WorkflowAction.create({
    student: student._id,
    action: 'PROCESSED',
    completedAt: new Date(),
    performedBy: PERFORMER,
  });
  console.log(`Added the PROCESSED workflow action (newest action was ${latest?.action || 'none'}).`);
}

async function remove(student, term) {
  const schedule = await StudentSchedule.findOne({ student: student._id, term: term._id });
  if (schedule) {
    const slotIds = schedule.courses.flatMap((c) => [...c.lectureSlots, ...c.tutorialSlots, ...c.labSlots]);
    await Slot.updateMany({ _id: { $in: slotIds }, assignedCount: { $gt: 0 } }, { $inc: { assignedCount: -1 } });
    await schedule.deleteOne();
  }
  const { deletedCount } = await WorkflowAction.deleteMany({
    student: student._id,
    action: 'PROCESSED',
    'performedBy.name': PERFORMER.name,
  });
  console.log(`Removed: schedule ${schedule ? 'yes' : 'none found'}, ${deletedCount} test PROCESSED action(s).`);
}

async function main() {
  await connectDB();

  const student = await Student.findOne({ email });
  if (!student) throw new Error(`No student with email ${email}`);

  const term = pickCurrentTerm(await Term.find());
  if (!term) throw new Error('No terms exist in the database');
  console.log(`Student: ${student.fullName} (${student.studentType}, ${student.major}, semester ${student.currentSemester})`);
  console.log(`Term:    ${term.season} ${term.academicYear}${term.isCurrent ? ' (current)' : ''}`);

  if (flags.has('--remove')) return remove(student, term);

  const existing = await StudentSchedule.findOne({ student: student._id, term: term._id });
  if (existing) {
    console.log('Already has a schedule for this term.');
    await ensureProcessedAction(student);
    return null;
  }

  const template = await findTemplate(term, student);
  if (!template) throw new Error('No published schedule template with slots exists for the current term');

  const courses = groupByOffering(template.slots).map((entry) => ({
    courseOffering: entry.offering._id,
    lectureSlots: entry.lectureSlots,
    tutorialSlots: entry.tutorialSlots,
    labSlots: entry.labSlots,
    creditHours: entry.offering.course?.creditHours || 0,
  }));
  if (!courses.length) throw new Error('The chosen template has no usable course offerings');
  const totalCreditHours = courses.reduce((sum, c) => sum + c.creditHours, 0);

  console.log(`Template: ${template.major} semester ${template.semester}, group ${template.studyGroup} -> ${courses.length} courses, ${template.slots.length} slots, ${totalCreditHours} credit hours`);
  if (dryRun) {
    console.log('DRY RUN: nothing written.');
    return null;
  }

  await StudentSchedule.create({
    student: student._id,
    term: term._id,
    template: template._id,
    studyGroup: template.studyGroup,
    status: 'Processed',
    courses,
    totalCreditHours,
    processedAt: new Date(),
  });

  // Count the seat only where there is room, so a full slot is never pushed over capacity.
  const slotIds = template.slots.map((s) => s._id);
  const seats = await Slot.updateMany(
    { _id: { $in: slotIds }, $expr: { $lt: ['$assignedCount', '$capacity'] } },
    { $inc: { assignedCount: 1 } }
  );

  await ensureProcessedAction(student);

  console.log(`Done. Schedule created, ${seats.modifiedCount}/${slotIds.length} seat counts updated.`);
  console.log('Next: log in as this student -> Profile -> Google Calendar -> Sync now.');
  return null;
}

main()
  .catch((error) => {
    console.error(`Failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());