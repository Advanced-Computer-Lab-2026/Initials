// Complete current-term intake staffing and align Adham/Hana with CS semester 7.
// Preview by default. --apply saves a backup and commits changes transactionally.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
const { windowsResolvedUri } = require('./seedSwapScenarios');
const User = require('../models/User');
const Student = require('../models/Student');
const Term = require('../models/Term');
const Instructor = require('../models/Instructor');
const CourseOffering = require('../models/CourseOffering');
const ScheduleTemplate = require('../models/ScheduleTemplate');
const StudentSchedule = require('../models/StudentSchedule');
const Registration = require('../models/Registration');
const SwapRequest = require('../models/SwapRequest');
const WorkflowAction = require('../models/WorkflowAction');
const { Slot } = require('../models/Slot');
const { SCHEDULE_POPULATE, describeSchedule, findEligibleGroups } = require('../services/swapRequests');
const { findOverlap } = require('../utils/groupRules');

const key = value => String(value?._id ?? value);
const digest = text => new mongoose.Types.ObjectId(crypto.createHash('sha256').update(text).digest('hex').slice(0, 24));
const intakeId = (term, text) => digest(`normal-intake-v1:${term}:${text}`);
const staffId = (term, text) => digest(`normal-intake-staff-v1:${term}:${text}`);
const idsOf = schedule => (schedule?.courses || []).flatMap(c => [...c.lectureSlots, ...c.tutorialSlots, ...c.labSlots]);
const overlaps = (a, b) => a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;

async function prepare() {
  const term = await Term.findOne({ isCurrent: true }).lean();
  assert(term, 'No current term');
  const templateIds = [];
  for (const major of ['CS', 'DMET']) for (const semester of [1, 3, 5, 7, 9]) {
    for (let g = 0; g < 2; g++) for (let t = 0; t < 2; t++) templateIds.push(intakeId(term._id, `${major}:${semester}:g${g}:t${t}`));
  }
  const templates = await ScheduleTemplate.find({ _id: { $in: templateIds }, term: term._id, isPublished: true }).lean();
  assert.equal(templates.length, 40, 'Run the Normal-student intake seed first');
  const seedSlotIds = [...new Map(templates.flatMap(t => t.slots.map(slot => [key(slot), slot]))).values()];
  const allOfferings = await CourseOffering.find({ term: term._id, isPublished: true }).populate('course').populate('slots').lean();
  const slotOffering = new Map();
  const allSlots = new Map();
  for (const offering of allOfferings) for (const slot of offering.slots) { allSlots.set(key(slot), slot); slotOffering.set(key(slot), offering); }
  const seedSlots = seedSlotIds.map(id => allSlots.get(key(id)));
  assert(seedSlots.every(Boolean), 'An intake slot has lost its published offering');
  const teachers = await Instructor.find({}).lean();
  const busy = new Map();
  for (const slot of allSlots.values()) if (slot.instructor) {
    if (!busy.has(key(slot.instructor))) busy.set(key(slot.instructor), []);
    busy.get(key(slot.instructor)).push(slot);
  }
  const newStaff = [];
  const changes = [];
  const counters = { dr: 0, ta: 0 };
  const firstNames = ['Maged', 'Rania', 'Hatem', 'Dalia', 'Walid', 'Iman', 'Hazem', 'Mai', 'Sameh', 'Nahla', 'Ashraf', 'Hala', 'Nader', 'Samar', 'Osama', 'Ghada'];
  const lastNames = ['Younes', 'El Kady', 'Amin', 'Nassar', 'Fouad', 'Rizk', 'Shalaby', 'Bahgat'];
  const password = await bcrypt.hash('1234', 10);
  const unstaffed = seedSlots.filter(slot => !slot.instructor).sort((a, b) => a.day.localeCompare(b.day) || a.startTime.localeCompare(b.startTime));
  for (const slot of unstaffed) {
    const type = slot.type === 'lecture' ? 'dr' : 'ta';
    const majors = [...new Set(templates.filter(t => t.slots.some(id => key(id) === key(slot))).map(t => t.major))];
    const available = teacher => teacher.staffType === type && majors.every(major => teacher.majors.includes(major))
      && !(busy.get(key(teacher)) || []).some(other => overlaps(slot, other));
    let teacher = [...teachers, ...newStaff.map(s => s.instructor)].find(available);
    if (!teacher) {
      const i = counters[type]++;
      const name = `${firstNames[i % firstNames.length]} ${lastNames[Math.floor(i / firstNames.length) % lastNames.length]}`;
      const fullName = `${type === 'dr' ? 'Dr. ' : ''}${name}`;
      const email = `${name.toLowerCase().replaceAll(' ', '.')}.${type}.intake@guc.edu.eg`;
      const instructor = { _id: staffId(term._id, `directory:${type}:${i}`), fullName, email, staffType: type,
        majors: ['CS', 'DMET'], courseNames: [] };
      const user = { _id: staffId(term._id, `account:${type}:${i}`), fullName, email, role: type, password, isActive: true };
      await new Instructor(instructor).validate();
      await new User(user).validate();
      newStaff.push({ instructor, user });
      teacher = instructor;
    }
    const offering = slotOffering.get(key(slot));
    if (newStaff.some(staff => key(staff.instructor) === key(teacher)) && !teacher.courseNames.includes(offering.course.name)) teacher.courseNames.push(offering.course.name);
    changes.push({ slot, instructor: teacher._id });
    if (!busy.has(key(teacher))) busy.set(key(teacher), []);
    busy.get(key(teacher)).push(slot);
  }
  if (newStaff.length) {
    const emails = newStaff.map(staff => staff.user.email);
    assert(!await User.exists({ email: { $in: emails } }), 'A proposed teaching email already belongs to another account');
    assert(!await Instructor.exists({ email: { $in: emails } }), 'A proposed teaching email already exists in the directory');
  }
  const assignments = [];
  for (const [email, group] of [['adham.elhagrasy@student.guc.edu.eg', 0], ['hana.tarek.6581004@student.guc.edu.eg', 1]]) {
    const student = await Student.findOne({ email, isActive: true, studentType: 'Normal', major: 'CS', currentSemester: 7 }).select('-password').lean();
    assert(student, `No eligible account found for ${email}`);
    const previous = await StudentSchedule.findOne({ student: student._id, term: term._id }).lean();
    assert(previous && previous.status === 'Processed' && !previous.bachelorProject?.season, 'Cannot overwrite a draft or bachelor schedule');
    const template = templates.find(t => key(t) === key(intakeId(term._id, `CS:7:g${group}:t0`)));
    const selectedSlots = template.slots.map(id => allSlots.get(key(id)));
    assert(!findOverlap(selectedSlots));
    const offers = [...new Map(selectedSlots.map(s => [key(slotOffering.get(key(s))), slotOffering.get(key(s))])).values()];
    const courses = offers.map(offering => ({ courseOffering: offering._id, creditHours: offering.course.creditHours,
      ...Object.fromEntries(['lecture', 'tutorial', 'lab'].map(type => [`${type}Slots`, selectedSlots.filter(s => key(slotOffering.get(key(s))) === key(offering) && s.type === type).map(s => s._id)])),
    }));
    assert.equal(courses.length, 4, 'CS semester 7 must include all four existing published courses');
    const next = { template: template._id, studyGroup: template.studyGroup, courses, totalCreditHours: courses.reduce((sum, c) => sum + c.creditHours, 0),
      status: 'Processed', scheduleType: 'Standard', processedAt: new Date() };
    assignments.push({ student, previous, next, offerings: offers });
  }
  return { term, templates, seedSlots, allOfferings, slotOffering, newStaff, changes, assignments };
}

async function apply(plan) {
  const directory = path.join(__dirname, '..', 'demo', 'backups');
  fs.mkdirSync(directory, { recursive: true });
  const studentIds = plan.assignments.map(a => a.student._id);
  const offeringIds = [...new Map(plan.seedSlots.map(s => [key(plan.slotOffering.get(key(s))), plan.slotOffering.get(key(s))._id])).values()];
  const backup = path.join(directory, `intake-staffing-${Date.now()}.json`);
  fs.writeFileSync(backup, mongoose.mongo.BSON.EJSON.stringify({ schedules: plan.assignments.map(a => a.previous),
    registrations: await Registration.find({ student: { $in: studentIds }, term: plan.term._id }).lean(),
    requests: await SwapRequest.find({ student: { $in: studentIds }, term: plan.term._id, status: 'Open' }).lean(),
    slots: await Slot.find({ _id: { $in: [...plan.seedSlots.map(s => s._id), ...plan.assignments.flatMap(a => idsOf(a.previous))] } }).lean(),
    offerings: await CourseOffering.find({ _id: { $in: offeringIds } }).lean(),
    newStaffIds: plan.newStaff.map(s => ({ user: s.user._id, instructor: s.instructor._id })),
  }, null, 2));
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      if (plan.newStaff.length) {
        await User.insertMany(plan.newStaff.map(s => s.user), { session });
        await Instructor.insertMany(plan.newStaff.map(s => s.instructor), { session });
      }
      if (plan.changes.length) {
        const result = await Slot.bulkWrite(plan.changes.map(change => ({ updateOne: { filter: { _id: change.slot._id, instructor: null },
          update: { $set: { instructor: change.instructor } } } })), { session });
        assert.equal(result.matchedCount, plan.changes.length, 'A slot was staffed concurrently; refresh the plan');
      }
      const instructorBySlot = new Map(plan.changes.map(c => [key(c.slot), c.instructor]));
      await CourseOffering.bulkWrite(offeringIds.map(offeringId => ({ updateOne: { filter: { _id: offeringId }, update: { $addToSet: {
        instructors: { $each: [...new Map(plan.seedSlots.filter(s => key(plan.slotOffering.get(key(s))) === key(offeringId))
          .map(s => instructorBySlot.get(key(s)) || s.instructor).filter(Boolean).map(id => [key(id), id])).values()] },
      } } } })), { session });
      for (const assignment of plan.assignments) {
        const { student, previous, next, offerings } = assignment;
        const result = await StudentSchedule.updateOne({ _id: previous._id, updatedAt: previous.updatedAt },
          { $set: next, $inc: { requestRevision: 1 } }, { runValidators: true, session });
        assert.equal(result.matchedCount, 1, 'A student schedule changed while preparing the update');
        const oldRequest = await SwapRequest.findOneAndUpdate({ student: student._id, term: plan.term._id, status: 'Open' },
          { $set: { status: 'Withdrawn', statusChangedAt: new Date() } }, { session }).lean();
        if (oldRequest) await WorkflowAction.create([{ student: student._id, term: plan.term._id, action: 'SWAP_WITHDRAWN',
          performedBy: { name: 'Semester 7 curriculum update', role: 'system' } }], { session });
        await Registration.updateMany({ student: student._id, term: plan.term._id, status: 'current', course: { $nin: offerings.map(o => o.course._id) } },
          { $set: { status: 'cancelled' } }, { session });
        await Registration.bulkWrite(offerings.map(o => ({ updateOne: { filter: { student: student._id, term: plan.term._id, course: o.course._id },
          update: { $set: { status: 'current' } }, upsert: true } })), { session });
        await WorkflowAction.create([{ student: student._id, term: plan.term._id, action: 'SCHEDULE_ASSIGNED',
          performedBy: { name: 'Semester 7 curriculum update', role: 'system' } }], { session });
      }
      const affected = [...new Map(plan.assignments.flatMap(a => [...idsOf(a.previous), ...idsOf(a.next)]).map(id => [key(id), id])).values()];
      const schedules = await StudentSchedule.find({ status: 'Processed', $or: ['lectureSlots', 'tutorialSlots', 'labSlots'].map(field =>
        ({ [`courses.${field}`]: { $in: affected } })) }).session(session).lean();
      const counts = new Map();
      for (const schedule of schedules) for (const id of new Set(idsOf(schedule).map(key))) counts.set(id, (counts.get(id) || 0) + 1);
      await Slot.bulkWrite(affected.map(id => ({ updateOne: { filter: { _id: id }, update: { $set: { assignedCount: counts.get(key(id)) || 0 } } } })), { session });
    });
  } finally { await session.endSession(); }
  console.log('Backup:', backup);
}

async function verify(plan) {
  const slots = await Slot.find({ _id: { $in: plan.seedSlots.map(s => s._id) } }).lean();
  assert(slots.every(s => s.instructor), 'Every intake session must have an instructor');
  const offerings = await CourseOffering.find({ term: plan.term._id, isPublished: true }).populate('slots').lean();
  const all = [...new Map(offerings.flatMap(o => o.slots.map(s => [key(s), s]))).values()];
  for (const change of plan.changes) {
    const saved = slots.find(s => key(s) === key(change.slot));
    assert(!all.some(other => key(other) !== key(saved) && key(other.instructor) === key(saved.instructor) && overlaps(saved, other)), 'New instructor assignment clashes');
    const offering = offerings.find(o => o.slots.some(s => key(s) === key(saved)));
    assert(offering.instructors.some(id => key(id) === key(saved.instructor)), 'Offering must list the assigned instructor');
  }
  for (const assignment of plan.assignments) {
    const saved = await StudentSchedule.findById(assignment.previous._id).populate(SCHEDULE_POPULATE);
    const description = describeSchedule(saved);
    assert(description && description.courseCodes.length === 4);
    const registrations = await Registration.find({ student: assignment.student._id, term: plan.term._id, status: 'current' }).lean();
    assert.equal(registrations.length, 4);
    const destinations = await findEligibleGroups({ termId: plan.term._id, major: 'CS', semester: 7,
      currentGroup: saved.studyGroup, courseCodes: description.courseCodes });
    assert(destinations.length >= 3);
    console.log(`${assignment.student.fullName}: tutorial ${saved.studyGroup}, ${description.courseCodes.join(', ')}, ${destinations.length} matching destinations`);
  }
  if (plan.newStaff.length) {
    const sample = await User.findById(plan.newStaff[0].user._id);
    assert(await bcrypt.compare('1234', sample.password));
  }
  console.log(`Verified all ${slots.length} intake sessions are staffed; new assignments have no instructor clashes.`);
}

async function main() {
  assert(process.env.NODE_ENV !== 'production', 'Test staffing is disabled in production');
  let uri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (process.platform === 'win32') uri = await windowsResolvedUri(uri);
  await mongoose.connect(uri, { autoIndex: false, serverSelectionTimeoutMS: 10000 });
  const plan = await prepare();
  console.log(JSON.stringify({ sessionsToStaff: plan.changes.length, newLecturers: plan.newStaff.filter(s => s.user.role === 'dr').length,
    newTeachingAssistants: plan.newStaff.filter(s => s.user.role === 'ta').length,
    students: plan.assignments.map(a => ({ name: a.student.fullName, tutorial: a.next.studyGroup, courses: a.offerings.map(o => o.course.courseCode) })) }, null, 2));
  if (!process.argv.includes('--apply')) return;
  await apply(plan);
  await verify(plan);
  const staffGuide = ['# Added teaching staff', '', 'Test password: **1234**. Existing staff passwords are unchanged.', '',
    '| Name | Email | Role |', '|---|---|---|', ...plan.newStaff.map(s => `| ${s.user.fullName} | ${s.user.email} | ${s.user.role} |`) ].join('\n');
  if (plan.newStaff.length) fs.writeFileSync(path.join(__dirname, '..', 'demo', 'intake-teaching-staff.md'), staffGuide);
}
main().catch(error => { console.error(error.name.startsWith('Mongo') ? error.name : error.message); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());
