// Replace only the s2swap fixtures with schedules for existing semester-7 users.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { buildPlan, windowsResolvedUri } = require('./seedSwapScenarios');
const Student = require('../models/Student');
const Term = require('../models/Term');
const Course = require('../models/Course');
const Instructor = require('../models/Instructor');
const CourseOffering = require('../models/CourseOffering');
const { Slot } = require('../models/Slot');
const LectureGroup = require('../models/LectureGroup');
const ScheduleTemplate = require('../models/ScheduleTemplate');
const StudentSchedule = require('../models/StudentSchedule');
const WorkflowAction = require('../models/WorkflowAction');
const SwapRequest = require('../models/SwapRequest');
const { requiredSessionsOf } = require('../utils/groupRules');
const { validateGroupLectures, validateTutorialSessions } = require('../utils/scheduleValidation');
const { describeSchedule, SCHEDULE_POPULATE, findEligibleGroups } = require('../services/swapRequests');

const oid = () => new mongoose.Types.ObjectId();
const key = value => String(value?._id || value);
const slotIds = courses => courses.flatMap(c => [...c.lectureSlots, ...c.tutorialSlots, ...c.labSlots]);
const overlaps = (a, b) => a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;

async function prepare() {
  const old = await buildPlan();
  const demoStudents = old.records.get(Student).map(s => s._id);
  const term = await Term.findOne({ isCurrent: true }).lean();
  assert(term, 'An existing current term is required');
  assert(!old.records.get(Term).some(t => key(t) === key(term)), 'The current term cannot be a swap demo term');
  const students = await Student.find({ currentSemester: 7, studentType: 'Normal', isActive: true,
    _id: { $nin: demoStudents } }).select('-password').sort({ fullName: 1 }).lean();
  assert(students.length, 'No existing active Normal semester-7 students found');
  const offerings = await CourseOffering.find({ term: term._id, isPublished: true }).populate('course').populate('slots').lean();
  const allSlots = offerings.flatMap(o => o.slots.map(s => ({ ...s, courseOffering: o })));
  const instructors = await Instructor.find({ _id: { $nin: old.records.get(Instructor).map(i => i._id) } }).lean();
  const groups = await LectureGroup.find({ term: term._id, semester: 7 }).lean();
  const templates = await ScheduleTemplate.find({ term: term._id, semester: 7 }).lean();
  const schedules = await StudentSchedule.find({ student: { $in: students.map(s => s._id) }, term: term._id }).lean();
  const newSlots = [], plannedGroups = [], plannedTemplates = [], assignments = [];
  const templateCourses = new Map();

  function allocate(offering, type, groupNumber, occupied, daysOff, room) {
    const source = offering.slots.find(s => s.type === type);
    const staffType = type === 'lecture' ? 'dr' : 'ta';
    const eligibleStaff = instructors.filter(person => person.staffType === staffType &&
      person.majors.some(major => offering.eligibleGroups.some(g => g.semester === 7 && g.major === major)));
    const candidates = [...new Map([source?.instructor, ...eligibleStaff.map(person => person._id)].filter(Boolean).map(id => [key(id), id])).values()];
    if (!candidates.length) candidates.push(null);
    for (const instructor of candidates) {
    for (const day of ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday']) {
      if (daysOff.includes(day)) continue;
      for (const hour of [8, 10, 12, 14, 16, 18]) {
        const slot = { _id: oid(), type, groupNumber, day, startTime: `${String(hour).padStart(2, '0')}:00`,
          endTime: `${hour + 2}:00`, room, capacity: 30, assignedCount: 0, instructor, courseOffering: offering };
        if (occupied.some(other => overlaps(slot, other))) continue;
        if ([...allSlots, ...newSlots].some(other => overlaps(slot, other) &&
          (other.room === room || (instructor && other.instructor && key(instructor) === key(other.instructor))))) continue;
        newSlots.push(slot);
        return slot;
      }
    }
    }
    throw new Error(`No conflict-free ${type} time found for ${offering.course.courseCode}`);
  }

  for (const major of ['CS', 'DMET']) {
    // Match the subjects already assigned to this major's existing Normal students.
    // If there are none, extend the existing semester-7 lecture-group curriculum.
    const members = students.filter(s => s.major === major);
    const memberSchedules = schedules.filter(s => members.some(student => key(student) === key(s.student)));
    const subjectSets = [...new Set(memberSchedules.map(s => s.courses.map(c => key(c.courseOffering)).sort().join(',')))];
    assert(subjectSets.length <= 1, `Existing ${major} semester-7 students have different subjects; refusing to replace their curricula`);
    const sourceGroup = groups.find(g => g.major === major);
    let chosen = offerings.filter(o => memberSchedules.length
      ? memberSchedules[0].courses.some(c => key(c.courseOffering) === key(o))
      : sourceGroup?.lectureSlots.some(id => o.slots.some(s => key(s) === key(id))));
    chosen = chosen.filter(o => o.course?.recommendedSemester === 7 && o.eligibleGroups.some(g => g.major === major && g.semester === 7));
    assert(chosen.length, `No suitable existing semester-7 offerings for ${major}`);
    if (memberSchedules.length) assert.equal(chosen.length, memberSchedules[0].courses.length, 'Existing subjects must stay unchanged');

    for (const groupNumber of [1, 2]) {
      const existingGroup = groups.find(g => g.major === major && g.groupNumber === groupNumber);
      const identity = { term: term._id, major, semester: 7, groupNumber, daysOff: existingGroup?.daysOff || [] };
      const lectures = [];
      for (const offering of chosen) {
        const needed = requiredSessionsOf(offering.slots, offering.course).lecture;
        const reuse = offering.slots.filter(s => s.type === 'lecture' && s.groupNumber === groupNumber
          && (!existingGroup || existingGroup.lectureSlots.some(id => key(id) === key(s))));
        for (let i = 0; i < needed; i++) lectures.push(reuse[i]
          ? { ...reuse[i], courseOffering: offering }
          : allocate(offering, 'lecture', groupNumber, lectures, identity.daysOff, `${major}7 G${groupNumber} lecture`));
      }
      const groupCheck = validateGroupLectures(identity, lectures);
      assert(!groupCheck.error, groupCheck.error?.body?.message);
      const group = { ...identity, _id: existingGroup?._id || oid(), lectureSlots: lectures.map(s => s._id) };
      plannedGroups.push(group);
      for (let number = (groupNumber - 1) * 10 + 1; number <= (groupNumber - 1) * 10 + 3; number++) {
        const existing = templates.find(t => t.major === major && t.studyGroup === String(number));
        const extra = [];
        for (const offering of chosen) {
          const required = requiredSessionsOf(offering.slots, offering.course);
          for (const type of ['tutorial', 'lab']) {
            const reuse = offering.slots.filter(s => s.type === type && s.groupNumber === number);
            for (let i = 0; i < required[type]; i++) {
              const candidate = reuse[i] && { ...reuse[i], courseOffering: offering };
              extra.push(candidate && !identity.daysOff.includes(candidate.day) && ![...lectures, ...extra].some(s => overlaps(s, candidate))
                ? candidate : allocate(offering, type, number, [...lectures, ...extra], identity.daysOff, `${major}7 T${number} ${type}`));
            }
          }
        }
        const checked = validateTutorialSessions(identity, lectures, number, extra);
        assert(!checked.error, checked.error?.body?.message);
        const slots = [...lectures, ...extra];
        const template = { _id: existing?._id || oid(), term: term._id, major, semester: 7,
          studyGroup: String(number), lectureGroup: group._id, slots: slots.map(s => s._id), isPublished: true };
        plannedTemplates.push(template);
        templateCourses.set(key(template), chosen.map(offering => ({ courseOffering: offering._id,
          creditHours: offering.course.creditHours,
          lectureSlots: slots.filter(s => key(s.courseOffering) === key(offering) && s.type === 'lecture').map(s => s._id),
          tutorialSlots: slots.filter(s => key(s.courseOffering) === key(offering) && s.type === 'tutorial').map(s => s._id),
          labSlots: slots.filter(s => key(s.courseOffering) === key(offering) && s.type === 'lab').map(s => s._id),
        })));
      }
    }
    for (const [i, student] of members.entries()) {
      const current = memberSchedules.find(s => key(s.student) === key(student));
      assert(!current || (current.status === 'Processed' && current.scheduleType !== 'Advising' && !current.bachelorProject?.season),
        'Refusing to overwrite an advising or bachelor draft');
      const number = i % 2 === 0 ? 1 : 11;
      const template = plannedTemplates.find(t => t.major === major && t.studyGroup === String(number));
      const courses = templateCourses.get(key(template));
      assignments.push({ student, existing: current, schedule: { _id: current?._id || oid(), student: student._id,
        term: term._id, template: template._id, studyGroup: String(number), scheduleType: 'Standard', status: 'Processed',
        courses, totalCreditHours: courses.reduce((sum, c) => sum + c.creditHours, 0), processedAt: new Date() } });
    }
  }
  return { old, term, students, assignments, newSlots, plannedGroups, plannedTemplates };
}

async function apply(plan) {
  const demoStudents = plan.old.records.get(Student).map(s => s._id);
  const demoTerms = plan.old.records.get(Term).map(t => t._id);
  // Capture exact affected records locally before any deletion or reassignment.
  const cleanup = [];
  const collections = await mongoose.connection.db.listCollections().toArray();
  for (const collection of collections) {
    if (collection.name.startsWith('system.')) continue;
    const ids = [...plan.old.records].filter(([model]) => model.collection.name === collection.name).flatMap(([, docs]) => docs.map(d => d._id));
    const query = { $or: [
      { _id: { $in: ids } }, ...['student', 'recipient', 'user', 'userId', 'completedBy'].map(field => ({ [field]: { $in: demoStudents } })),
      { term: { $in: demoTerms } },
    ] };
    const docs = await mongoose.connection.db.collection(collection.name).find(query).toArray();
    if (docs.length) cleanup.push({ name: collection.name, ids: docs.map(d => d._id), documents: docs });
  }
  // Do not remove demo academics if a real student's schedule now uses them.
  const demoOfferings = plan.old.records.get(CourseOffering).map(o => o._id);
  assert(!await StudentSchedule.exists({ student: { $nin: demoStudents },
    $or: [{ term: { $in: demoTerms } }, { 'courses.courseOffering': { $in: demoOfferings } }] }),
  'A real student now references the demo academics; refusing an unsafe cleanup');
  const backupDir = path.join(__dirname, '..', 'demo', 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const backup = path.join(backupDir, `swap-replacement-${Date.now()}.json`);
  const before = {
    cleanup, groups: await LectureGroup.find({ _id: { $in: plan.plannedGroups.map(g => g._id) } }).lean(),
    templates: await ScheduleTemplate.find({ _id: { $in: plan.plannedTemplates.map(t => t._id) } }).lean(),
    schedules: plan.assignments.map(a => a.existing).filter(Boolean),
    offerings: await CourseOffering.find({ _id: { $in: plan.newSlots.map(s => s.courseOffering._id) } }).lean(),
    slots: await Slot.find({ _id: { $in: plan.assignments.flatMap(a => slotIds(a.existing?.courses || [])) } }).lean(),
  };
  fs.writeFileSync(backup, mongoose.mongo.BSON.EJSON.stringify(before, null, 2));
  const baseline = { users: await Student.countDocuments({ _id: { $nin: demoStudents } }),
    courses: await Course.countDocuments({ _id: { $nin: plan.old.records.get(Course).map(c => c._id) } }),
    terms: await Term.countDocuments({ _id: { $nin: demoTerms } }) };
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      for (const entry of cleanup) await mongoose.connection.db.collection(entry.name).deleteMany({ _id: { $in: entry.ids } }, { session });
      if (plan.newSlots.length) await Slot.insertMany(plan.newSlots.map(({ courseOffering, ...slot }) => slot), { session });
      for (const slot of plan.newSlots) await CourseOffering.updateOne({ _id: slot.courseOffering._id }, { $addToSet: { slots: slot._id } }, { session });
      for (const group of plan.plannedGroups) {
        const { _id, ...values } = group;
        await LectureGroup.updateOne({ _id }, { $set: values }, { upsert: true, runValidators: true, session });
      }
      for (const template of plan.plannedTemplates) {
        const { _id, ...values } = template;
        await ScheduleTemplate.updateOne({ _id }, { $set: values }, { upsert: true, runValidators: true, session });
      }
      const staleRequests = await SwapRequest.find({ student: { $in: plan.students.map(s => s._id) },
        term: plan.term._id, status: 'Open' }).session(session).lean();
      for (const request of staleRequests) {
        await SwapRequest.updateOne({ _id: request._id, status: 'Open' },
          { $set: { status: 'Withdrawn', statusChangedAt: new Date() } }, { session });
        await WorkflowAction.create([{ student: request.student, term: plan.term._id, action: 'SWAP_WITHDRAWN',
          performedBy: { name: 'Semester 7 schedule reassignment', role: 'system' } }], { session });
      }
      for (const assignment of plan.assignments) {
        const { _id, ...values } = assignment.schedule;
        await StudentSchedule.updateOne({ _id }, { $set: values, $inc: { requestRevision: 1 } }, { upsert: true, runValidators: true, session });
        await WorkflowAction.create([{ student: assignment.student._id, term: plan.term._id, action: 'SCHEDULE_ASSIGNED',
          performedBy: { name: 'Semester 7 schedule setup', role: 'system' } }], { session });
      }
      // Recalculate only affected slots from all processed schedules, including other students.
      const affected = new Map([...plan.newSlots.map(s => [key(s), s._id]), ...plan.assignments.flatMap(a =>
        [...slotIds(a.existing?.courses || []), ...slotIds(a.schedule.courses)].map(id => [key(id), id]))]);
      const activeSchedules = await StudentSchedule.find({ status: 'Processed', $or: ['lectureSlots', 'tutorialSlots', 'labSlots']
        .map(field => ({ [`courses.${field}`]: { $in: [...affected.values()] } })) }).session(session).lean();
      const counts = new Map();
      for (const schedule of activeSchedules) for (const id of new Set(slotIds(schedule.courses).map(key))) counts.set(id, (counts.get(id) || 0) + 1);
      for (const [idKey, slotId] of affected) await Slot.updateOne({ _id: slotId }, { $set: { assignedCount: counts.get(idKey) || 0 } }, { session });
    });
  } finally { await session.endSession(); }
  assert.equal(await Student.countDocuments(), baseline.users, 'No students may be created');
  assert.equal(await Course.countDocuments(), baseline.courses, 'No courses may be created');
  assert.equal(await Term.countDocuments(), baseline.terms, 'No terms may be created');
  for (const assignment of plan.assignments) {
    const saved = await StudentSchedule.findById(assignment.schedule._id).populate(SCHEDULE_POPULATE);
    const described = describeSchedule(saved);
    assert(described, 'Assigned schedule must render with all required sessions');
    const eligible = await findEligibleGroups({ termId: plan.term._id, major: assignment.student.major, semester: 7,
      currentGroup: described.studyGroup, courseCodes: described.courseCodes });
    assert(eligible.length >= 1, 'An assigned student must have swap destinations');
    console.log(`${assignment.student.fullName}: tutorial ${saved.studyGroup}, ${eligible.length} matching destinations`);
  }
  console.log('Removed demo records:', cleanup.map(e => `${e.name}=${e.ids.length}`).join(', '));
  console.log('Verified no added students, courses or terms. Existing login credentials unchanged.');
  console.log('Backup:', backup);
}

async function main() {
  assert(process.env.NODE_ENV !== 'production', 'Demo setup is disabled in production');
  let uri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (process.platform === 'win32') uri = await windowsResolvedUri(uri);
  await mongoose.connect(uri, { autoIndex: false, serverSelectionTimeoutMS: 10000 });
  const plan = await prepare();
  console.log(JSON.stringify({ term: `${plan.term.season} ${plan.term.academicYear}`,
    groups: plan.plannedGroups.length, tutorials: plan.plannedTemplates.length, newSlots: plan.newSlots.length,
    assignments: plan.assignments.map(a => ({ name: a.student.fullName, tutorial: a.schedule.studyGroup, major: a.student.major,
      courses: a.schedule.courses.length })) }, null, 2));
  if (process.argv.includes('--apply')) await apply(plan);
  else console.log('Preview only. Use --apply to replace the demo data.');
}
main().catch(error => { console.error(error.name.startsWith('Mongo') ? error.name : error.message); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());
