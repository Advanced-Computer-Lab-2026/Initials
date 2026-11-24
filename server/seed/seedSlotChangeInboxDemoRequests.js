// Adds two clearly marked requests to existing advising students with schedules.
// Safe to rerun: each demo note is used as an idempotency key.
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const Student = require('../models/Student');
const StudentSchedule = require('../models/StudentSchedule');
const CourseOffering = require('../models/CourseOffering');
const { Slot } = require('../models/Slot');
const SlotChangeRequest = require('../models/SlotChangeRequest');

const DEMO_NOTES = [
  'TEST DATA: Req 43-47 inbox demo A',
  'TEST DATA: Req 43-47 inbox demo B',
];
const COMPONENT_FIELDS = { lecture: 'lectureSlots', tutorial: 'tutorialSlots', lab: 'labSlots' };

async function seedDemoRequests() {
  await mongoose.connect(process.env.MONGODB_URI);

  const existingNotes = await SlotChangeRequest.find({ preferenceNote: { $in: DEMO_NOTES } })
    .select('preferenceNote').lean();
  const existing = new Set(existingNotes.map((request) => request.preferenceNote));
  const notesToCreate = DEMO_NOTES.filter((note) => !existing.has(note));
  if (!notesToCreate.length) {
    console.log('The two Req 43-47 demo requests already exist; no records were added.');
    return;
  }

  const students = await Student.find({ studentType: 'Advising', advisor: { $ne: null } })
    .select('_id advisor').lean();
  const studentById = new Map(students.map((student) => [String(student._id), student]));
  const schedules = await StudentSchedule.find({ student: { $in: students.map((student) => student._id) } })
    .select('student term courses').lean();
  const offerings = await CourseOffering.find().select('course term slots').lean();
  const offeringById = new Map(offerings.map((offering) => [String(offering._id), offering]));

  const slotIds = [...new Set(schedules.flatMap((schedule) => schedule.courses.flatMap((course) =>
    Object.values(COMPONENT_FIELDS).flatMap((field) => course[field] || []),
  )).map(String))];
  const slots = await Slot.find({ _id: { $in: slotIds } })
    .select('type groupNumber day startTime endTime').lean();
  const slotById = new Map(slots.map((slot) => [String(slot._id), slot]));
  const priorRequests = await SlotChangeRequest.find({ student: { $in: students.map((student) => student._id) } })
    .select('student courseOffering componentType status').lean();

  const candidates = [];
  for (const schedule of schedules) {
    const student = studentById.get(String(schedule.student));
    if (!student) continue;
    for (const assignment of schedule.courses) {
      const offering = offeringById.get(String(assignment.courseOffering));
      if (!offering || String(offering.term) !== String(schedule.term)) continue;
      for (const [componentType, field] of Object.entries(COMPONENT_FIELDS)) {
        for (const slotId of assignment[field] || []) {
          const slot = slotById.get(String(slotId));
          if (!slot || slot.type !== componentType || !offering.slots.some((id) => String(id) === String(slotId))) continue;
          const hasActiveOrPastRequest = priorRequests.some((request) =>
            String(request.student) === String(student._id)
            && String(request.courseOffering) === String(offering._id)
            && request.componentType === componentType
            && request.status !== 'Withdrawn',
          );
          if (!hasActiveOrPastRequest) candidates.push({ student, schedule, offering, slot, componentType });
        }
      }
    }
  }

  let pair = null;
  for (let firstIndex = 0; firstIndex < candidates.length && !pair; firstIndex += 1) {
    for (let secondIndex = firstIndex + 1; secondIndex < candidates.length; secondIndex += 1) {
      const first = candidates[firstIndex];
      const second = candidates[secondIndex];
      if (String(first.student._id) !== String(second.student._id)
        && String(first.student.advisor) !== String(second.student.advisor)
        && String(first.offering.course) !== String(second.offering.course)) {
        pair = [first, second];
        break;
      }
    }
  }

  if (!pair) throw new Error('Could not find two scheduled advising students with different advisors and courses.');
  const selected = pair.slice(0, notesToCreate.length);
  const requests = selected.map((candidate, index) => ({
    student: candidate.student._id,
    term: candidate.schedule.term,
    courseOffering: candidate.offering._id,
    componentType: candidate.componentType,
    schedule: candidate.schedule._id,
    originalSlot: candidate.slot._id,
    currentSlot: candidate.slot._id,
    preferenceNote: notesToCreate[index],
    status: index === 0 ? 'Pending' : 'Rejected',
    ...(index === 1 ? { responseNote: 'TEST DATA: sample staff response' } : {}),
  }));
  await SlotChangeRequest.insertMany(requests);
  console.log(`Added ${requests.length} demo slot-change request(s): ${requests.map((request) => request.status).join(', ')}.`);
  console.log('Each request belongs to a different advisor and course. Notes begin with “TEST DATA: Req 43-47 inbox demo”.');
}

seedDemoRequests()
  .catch((error) => {
    console.error(`Could not add demo requests: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
