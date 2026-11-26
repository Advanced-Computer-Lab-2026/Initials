// Add realistic Normal-student accounts and complete, varied schedules to the current term.
// Preview by default. --apply writes only missing seed records; existing users are preserved.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
const { windowsResolvedUri } = require('./seedSwapScenarios');
const Student = require('../models/Student');
const Term = require('../models/Term');
const Course = require('../models/Course');
const Instructor = require('../models/Instructor');
const CourseOffering = require('../models/CourseOffering');
const { Slot } = require('../models/Slot');
const LectureGroup = require('../models/LectureGroup');
const ScheduleTemplate = require('../models/ScheduleTemplate');
const StudentSchedule = require('../models/StudentSchedule');
const Registration = require('../models/Registration');
const WorkflowAction = require('../models/WorkflowAction');
const { requiredSessionsOf, findOverlap, STUDY_DAYS } = require('../utils/groupRules');
const { validateGroupLectures, validateTutorialSessions } = require('../utils/scheduleValidation');
const { describeSchedule, findEligibleGroups } = require('../services/swapRequests');

const MODELS = [Slot, LectureGroup, ScheduleTemplate, Student, StudentSchedule, Registration, WorkflowAction];
const PASSWORD = '1234';
const PER_COHORT = 40;
const id = value => new mongoose.Types.ObjectId(crypto.createHash('sha256').update(`normal-intake-v1:${value}`).digest('hex').slice(0, 24));
const key = value => String(value?._id ?? value);
const firstNames = ['Ahmed', 'Mariam', 'Omar', 'Farida', 'Youssef', 'Nour', 'Karim', 'Salma', 'Hassan', 'Laila',
  'Ali', 'Hana', 'Mostafa', 'Yasmin', 'Adam', 'Dina', 'Tarek', 'Malak', 'Khaled', 'Nada',
  'Amr', 'Reem', 'Mahmoud', 'Heba', 'Ziad', 'Rana', 'Seif', 'Jana', 'Fady', 'Aya',
  'Ibrahim', 'Habiba', 'Mohamed', 'Nadine', 'Sherif', 'Mayar', 'Bassem', 'Menna', 'Adel', 'Tasneem'];
const lastNames = ['Mansour', 'El Sherif', 'Fawzy', 'Abdel Aziz', 'El Masry', 'Helmy', 'Shawky', 'Salah', 'Abdel Rahman', 'El Sayed',
  'Hegazy', 'Sabry', 'Rashad', 'Ashour', 'Fahmy', 'Badawy', 'El Shazly', 'Kassem', 'Saad', 'Hamdy'];
const clash = (a, b) => a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;
const assignmentSlots = courses => courses.flatMap(c => [...c.lectureSlots, ...c.tutorialSlots, ...c.labSlots]);

async function prepare() {
  const term = await Term.findOne({ isCurrent: true }).lean();
  assert(term, 'Set an existing current academic term first');
  const offerings = await CourseOffering.find({ term: term._id, isPublished: true }).populate('course').populate('slots').lean();
  const teachers = await Instructor.find({}).lean();
  const existingGroups = await LectureGroup.find({ term: term._id }).lean();
  const records = new Map(MODELS.map(model => [model, []]));
  const add = (model, seedKey, values) => {
    const doc = { _id: id(`${term._id}:${seedKey}`), ...values };
    records.get(model).push(doc);
    return doc;
  };
  const allBusy = offerings.flatMap(o => o.slots);
  const newSlots = records.get(Slot);
  const slotOffering = new Map();
  const roster = [];
  const cohorts = [];
  const skipped = [];
  const semesterNumbers = [...new Set(offerings.map(o => o.course?.recommendedSemester).filter(Boolean))].sort((a, b) => a - b);
  const occupiedGroupNumbers = new Map();
  let personIndex = 0;
  const password = await bcrypt.hash(PASSWORD, 10);
  function groupNumbers(semester, cohortKey) {
    const own = [0, 1].map(i => existingGroups.find(g => key(g) === key(id(`${term._id}:${cohortKey}:group:${i}`))));
    if (own.every(Boolean)) return own.map(g => g.groupNumber);
    if (!occupiedGroupNumbers.has(semester)) {
      occupiedGroupNumbers.set(semester, new Set([
        ...existingGroups.filter(g => g.semester === semester).map(g => g.groupNumber),
        ...offerings.filter(o => o.course?.recommendedSemester === semester).flatMap(o => o.slots.filter(s => s.type === 'lecture').map(s => s.groupNumber)),
      ]));
    }
    const used = occupiedGroupNumbers.get(semester);
    const start = Math.max(0, ...used) + 1;
    used.add(start); used.add(start + 1);
    return [start, start + 1];
  }

  function allocate(offering, type, number, occupied, rotation, room, major) {
    const staffType = type === 'lecture' ? 'dr' : 'ta';
    const staff = teachers.filter(t => t.staffType === staffType && t.majors.includes(major));
    const candidates = [];
    for (let d = 0; d < STUDY_DAYS.length; d++) for (let h = 0; h < 6; h++) {
      const day = STUDY_DAYS[(d + rotation) % STUDY_DAYS.length];
      const hour = 8 + ((h + rotation) % 6) * 2;
      const slot = { type, groupNumber: number, day, startTime: `${String(hour).padStart(2, '0')}:00`,
        endTime: `${hour + 2}:00`, room, capacity: type === 'lecture' ? 80 : 30, assignedCount: 0 };
      if (occupied.some(other => clash(slot, other))) continue;
      if ([...allBusy, ...newSlots].some(other => other.room === room && clash(slot, other))) continue;
      candidates.push({ slot, count: occupied.filter(other => other.day === day).length });
    }
    candidates.sort((a, b) => a.count - b.count);
    for (const { slot } of candidates) {
      const teacher = staff.find(t => ![...allBusy, ...newSlots].some(other => other.instructor && key(other.instructor) === key(t) && clash(slot, other)));
      if (!teacher) continue;
      return { ...slot, instructor: teacher._id };
    }
    // Slots may be unstaffed in the domain model. Never double-book an instructor.
    assert(candidates.length, `No non-overlapping time remains for ${offering.course.courseCode}`);
    return { ...candidates[0].slot, instructor: null };
  }

  for (const semester of semesterNumbers) for (const major of ['CS', 'DMET']) {
    const chosen = offerings.filter(o => o.course?.recommendedSemester === semester && o.course.offeringSeason.includes(term.season)
      && o.eligibleGroups.some(g => g.major === major && g.semester === semester)
      && Object.values(requiredSessionsOf(o.slots, o.course)).some(n => n > 0)).sort((a, b) => a.course.courseCode.localeCompare(b.course.courseCode));
    if (!chosen.length || !chosen.some(o => requiredSessionsOf(o.slots, o.course).lecture > 0)) {
      if (chosen.length) skipped.push(`${major} semester ${semester}: only non-lecture courses are available this term`);
      continue;
    }
    const cohortKey = `${major}:${semester}`;
    const groupNums = groupNumbers(semester, cohortKey);
    const templates = [];
    const courseAssignments = new Map();
    const cohortIndex = cohorts.length;
    for (let gi = 0; gi < 2; gi++) {
      const groupNumber = groupNums[gi];
      const lectures = [];
      for (const offering of chosen) {
        const counts = requiredSessionsOf(offering.slots, offering.course);
        for (let i = 0; i < counts.lecture; i++) {
          const slot = add(Slot, `${cohortKey}:g${gi}:${offering._id}:lecture:${i}`,
            allocate(offering, 'lecture', groupNumber, lectures, cohortIndex + gi * 2, `C${semester}.${major === 'CS' ? '2' : '3'}${groupNumber}`, major));
          slotOffering.set(key(slot), offering);
          lectures.push({ ...slot, courseOffering: offering });
        }
      }
      const group = add(LectureGroup, `${cohortKey}:group:${gi}`, {
        term: term._id, major, semester, groupNumber, lectureSlots: lectures.map(s => s._id), daysOff: [],
      });
      const groupCheck = validateGroupLectures(group, lectures);
      assert(!groupCheck.error, groupCheck.error?.body.message);
      for (let ti = 0; ti < 2; ti++) {
        const tutorial = (groupNumber - 1) * 10 + ti + 1;
        const extra = [];
        for (const offering of chosen) {
          const counts = requiredSessionsOf(offering.slots, offering.course);
          for (const type of ['tutorial', 'lab']) for (let i = 0; i < counts[type]; i++) {
            const slot = add(Slot, `${cohortKey}:g${gi}:t${ti}:${offering._id}:${type}:${i}`,
              allocate(offering, type, tutorial, [...lectures, ...extra], cohortIndex + gi * 2 + ti + 1,
                `C${semester}.${major === 'CS' ? '4' : '5'}${tutorial}`, major));
            slotOffering.set(key(slot), offering);
            extra.push({ ...slot, courseOffering: offering });
          }
        }
        const validation = validateTutorialSessions(group, lectures, tutorial, extra);
        assert(!validation.error, validation.error?.body.message);
        const slots = [...lectures, ...extra];
        assert(new Set(slots.map(s => s.day)).size >= Math.min(3, slots.length), 'Schedules must span several days');
        const template = add(ScheduleTemplate, `${cohortKey}:g${gi}:t${ti}`, {
          term: term._id, major, semester, lectureGroup: group._id, studyGroup: String(tutorial),
          isPublished: true, slots: slots.map(s => s._id),
        });
        templates.push(template);
        courseAssignments.set(key(template), chosen.map(offering => ({ courseOffering: offering._id, creditHours: offering.course.creditHours,
          ...Object.fromEntries(['lecture', 'tutorial', 'lab'].map(type => [`${type}Slots`, slots.filter(s => key(s.courseOffering) === key(offering) && s.type === type).map(s => s._id)])),
        })));
      }
    }
    for (let i = 0; i < PER_COHORT; i++) {
      const first = firstNames[personIndex % firstNames.length];
      const last = lastNames[Math.floor(personIndex / firstNames.length) % lastNames.length];
      const studentId = `67-${50001 + personIndex}`;
      const fullName = `${first} ${last}`;
      const email = `${first}.${last}.${studentId.replace('-', '')}`.toLowerCase().replaceAll(' ', '.') + '@student.guc.edu.eg';
      const student = add(Student, `${cohortKey}:student:${i}`, { studentId, fullName, email, password, role: 'student', studentType: 'Normal',
        major, currentSemester: semester, isActive: true, academicStanding: 'Good Academic Standing', gpa: Number((1.2 + (i % 14) / 10).toFixed(1)),
      });
      const template = templates[Math.floor(i / 10)];
      const courses = courseAssignments.get(key(template));
      add(StudentSchedule, `${cohortKey}:schedule:${i}`, { student: student._id, term: term._id, template: template._id,
        studyGroup: template.studyGroup, scheduleType: 'Standard', status: 'Processed', courses,
        totalCreditHours: courses.reduce((sum, c) => sum + c.creditHours, 0), processedAt: new Date(),
      });
      for (const offering of chosen) add(Registration, `${cohortKey}:registration:${i}:${offering.course._id}`, {
        student: student._id, term: term._id, course: offering.course._id, status: 'current',
      });
      add(WorkflowAction, `${cohortKey}:assigned:${i}`, { student: student._id, term: term._id, action: 'SCHEDULE_ASSIGNED',
        performedBy: { name: 'Normal student intake seed', role: 'system' },
      });
      roster.push({ fullName, email, studentId, major, semester, tutorial: template.studyGroup, group: groupNums[Math.floor(i / 20)], password: PASSWORD });
      personIndex++;
    }
    cohorts.push({ major, semester, students: PER_COHORT, courses: chosen.map(o => o.course.courseCode),
      tutorials: templates.map(t => t.studyGroup), days: [...new Set(records.get(Slot).filter(s => templates.some(t => t.slots.some(i => key(i) === key(s)))).map(s => s.day))] });
  }
  const counts = new Map();
  for (const schedule of records.get(StudentSchedule)) for (const slot of assignmentSlots(schedule.courses)) counts.set(key(slot), (counts.get(key(slot)) || 0) + 1);
  for (const slot of newSlots) { slot.assignedCount = counts.get(key(slot)) || 0; assert(slot.assignedCount <= slot.capacity); }
  assert(cohorts.length, 'No complete current-term curricula found');
  return { term, records, roster, cohorts, slotOffering, skipped, offerings };
}

async function validate(plan) {
  for (const [model, docs] of plan.records) {
    if (model === WorkflowAction) continue; // Its full async hook runs after Student insertion.
    await Promise.all(docs.map(doc => new model(doc).validate()));
  }
  const students = plan.records.get(Student);
  const conflicts = await Student.find({ _id: { $nin: students.map(s => s._id) }, $or: [
    { email: { $in: students.map(s => s.email) } }, { studentId: { $in: students.map(s => s.studentId) } },
  ] }).select('studentId').lean();
  assert(!conflicts.length, 'One of the reserved student IDs or emails already belongs to another account');
}

async function save(plan) {
  const baseline = { students: await Student.countDocuments(), courses: await Course.countDocuments(), terms: await Term.countDocuments() };
  const backupDir = path.join(__dirname, '..', 'demo', 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const backup = path.join(backupDir, `normal-intake-${Date.now()}.json`);
  fs.writeFileSync(backup, mongoose.mongo.BSON.EJSON.stringify({
    term: plan.term._id, existingOfferings: plan.offerings.map(o => ({ _id: o._id, slots: o.slots.map(s => s._id) })),
    plannedIds: Object.fromEntries([...plan.records].map(([model, docs]) => [model.modelName, docs.map(d => d._id)])),
  }, null, 2));
  const inserted = {};
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const addedSlotIds = new Set();
      for (const [model, docs] of plan.records) {
        const existing = new Set((await model.find({ _id: { $in: docs.map(d => d._id) } }).select('_id').session(session).lean()).map(key));
        const missing = docs.filter(doc => !existing.has(key(doc)));
        if (missing.length) await model.insertMany(missing, { session, ordered: true });
        inserted[model.modelName] = missing.length;
        if (model === Slot) missing.forEach(s => addedSlotIds.add(key(s)));
      }
      const updates = new Map();
      for (const slot of plan.records.get(Slot)) if (addedSlotIds.has(key(slot))) {
        const offering = plan.slotOffering.get(key(slot));
        if (!updates.has(key(offering))) updates.set(key(offering), { id: offering._id, slots: [] });
        updates.get(key(offering)).slots.push(slot._id);
      }
      if (updates.size) {
        const changed = await CourseOffering.bulkWrite([...updates.values()].map(update => ({ updateOne: {
          filter: { _id: update.id, term: plan.term._id, isPublished: true }, update: { $addToSet: { slots: { $each: update.slots } } },
        } })), { session });
        assert.equal(changed.matchedCount, updates.size, 'An offering changed; retry with the current catalog');
      }
    });
  } finally { await session.endSession(); }
  assert.equal(await Student.countDocuments(), baseline.students + inserted.Student);
  assert.equal(await Course.countDocuments(), baseline.courses, 'No course records may be created');
  assert.equal(await Term.countDocuments(), baseline.terms, 'No academic terms may be created');
  console.log('Inserted records:'); console.table(inserted);
  console.log('Backup:', backup);
}

async function verify(plan) {
  const schedules = await StudentSchedule.find({ _id: { $in: plan.records.get(StudentSchedule).map(s => s._id) } }).lean();
  const slots = await Slot.find({ _id: { $in: plan.records.get(Slot).map(s => s._id) } }).lean();
  const bySlot = new Map(slots.map(s => [key(s), s]));
  const savedOfferings = await CourseOffering.find({ _id: { $in: plan.offerings.map(o => o._id) } }).populate('course').lean();
  const byOffering = new Map(savedOfferings.map(o => [key(o), o]));
  const registrations = await Registration.find({ student: { $in: plan.records.get(Student).map(s => s._id) }, term: plan.term._id, status: 'current' }).lean();
  assert.equal(schedules.length, plan.roster.length);
  const counts = new Map();
  for (const schedule of schedules) {
    const populated = { ...schedule, courses: schedule.courses.map(c => ({ ...c, courseOffering: byOffering.get(key(c.courseOffering)),
      ...Object.fromEntries(['lectureSlots', 'tutorialSlots', 'labSlots'].map(field => [field, c[field].map(slot => bySlot.get(key(slot)))])),
    })) };
    assert(describeSchedule(populated), 'Saved schedule must contain every required session');
    const ownSlots = assignmentSlots(schedule.courses).map(slot => bySlot.get(key(slot)));
    assert(!findOverlap(ownSlots), 'Student timetable has a clash');
    assert(new Set(ownSlots.map(s => s.day)).size >= Math.min(3, ownSlots.length), 'Timetable must span multiple days');
    const actualSubjects = registrations.filter(r => key(r.student) === key(schedule.student)).map(r => key(r.course)).sort();
    assert.deepEqual(actualSubjects, schedule.courses.map(c => key(byOffering.get(key(c.courseOffering)).course)).sort());
    for (const slot of ownSlots) counts.set(key(slot), (counts.get(key(slot)) || 0) + 1);
  }
  // Existing students may join these tutorials later (e.g. Adham and Hana).
  // Count all occupants, while keeping the seed's own 400 schedule checks above.
  counts.clear();
  const enrolled = await StudentSchedule.find({ term: plan.term._id, status: 'Processed', $or: ['lectureSlots', 'tutorialSlots', 'labSlots']
    .map(field => ({ [`courses.${field}`]: { $in: slots.map(s => s._id) } })) }).lean();
  for (const schedule of enrolled) for (const slotId of new Set(assignmentSlots(schedule.courses).map(key))) counts.set(slotId, (counts.get(slotId) || 0) + 1);
  for (const slot of slots) assert.equal(slot.assignedCount, counts.get(key(slot)) || 0);
  for (const major of ['CS', 'DMET']) {
    const example = plan.roster.find(r => r.major === major && r.semester === 7);
    if (!example) continue;
    const cohort = plan.cohorts.find(c => c.major === major && c.semester === 7);
    const courses = plan.offerings.filter(o => cohort.courses.includes(o.course.courseCode));
    const eligible = await findEligibleGroups({ termId: plan.term._id, major, semester: 7, currentGroup: example.tutorial,
      courseCodes: courses.map(o => o.course.courseCode) });
    assert(eligible.length >= 3, 'Each new semester-7 student needs at least three matching tutorial destinations');
  }
  const exampleStudent = await Student.findOne({ email: plan.roster[0].email });
  assert(await bcrypt.compare(PASSWORD, exampleStudent.password));
  console.log(`Verified ${schedules.length} schedules, every course registration, multi-day timetables, seat counts and sample login.`);
}

function writeGuide(plan) {
  const csv = ['Name,Email,Student ID,Major,Semester,Group,Tutorial,Password', ...plan.roster.map(r =>
    [r.fullName, r.email, r.studentId, r.major, r.semester, r.group, r.tutorial, r.password].join(','))].join('\n');
  fs.mkdirSync(path.join(__dirname, '..', 'demo'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, '..', 'demo', 'normal-students-roster.csv'), csv);
  const examples = plan.cohorts.flatMap(cohort => {
    const members = plan.roster.filter(r => r.major === cohort.major && r.semester === cohort.semester);
    return [members[0], members[20]];
  });
  const md = `# Normal student test accounts\n\nTerm: **${plan.term.season} ${plan.term.academicYear}**. Password: **1234** for all new accounts.\n\n${plan.roster.length} new Normal students have processed schedules and registrations. Existing students, passwords, schedules, courses and terms are preserved. Names are realistic fictional test identities.\n\n## Accounts to start with\n\n| Name | Email | Major | Semester | Tutorial |\n|---|---|---|---|---|\n${examples.map(r => `| ${r.fullName} | ${r.email} | ${r.major} | ${r.semester} | ${r.tutorial} |`).join('\n')}\n\nFull roster: [demo/normal-students-roster.csv](demo/normal-students-roster.csv).\n\n## Course coverage\n\n${plan.cohorts.map(c => `- **${c.major}, semester ${c.semester}** — ${c.students} students; tutorials ${c.tutorials.join(', ')}; all available published subjects: ${c.courses.join(', ')}.`).join('\n')}\n\nOnly published offerings for the current season and the course's recommended semester are scheduled. Unpublished courses, courses without usable session workloads, and Spring-only courses are not activated. ${plan.skipped.join('; ')}. No fabricated subjects are added. The intake itself reuses existing teaching staff. For the latest Adham/Hana assignments, completed staffing and new teaching-account credentials, see [SWAP_TEST_DATA.md](SWAP_TEST_DATA.md). Use \`npm.cmd run seed:intake-staffing -- --apply\` to fill remaining unstaffed sessions. No instructor is double-booked.\n\n## Test schedule swaps (35–39)\n\nPick two accounts above with the **same major and semester** but different tutorials. As the first, select the second's tutorial and submit a request. As the second, open Available swaps and accept it. Check both full schedules and histories. Submit another request to test withdrawing it. Many students occupy each tutorial, so you can also test competing completions in two browsers. No swap requests are created in advance.\n\n## Rerun\n\nFrom server, preview using \`npm.cmd run seed:normal-intake\`. Insert missing records using \`npm.cmd run seed:normal-intake -- --apply\`. Reruns preserve existing accounts and swap progress. Local rollback metadata is stored in the ignored demo/backups folder.\n`;
  fs.writeFileSync(path.join(__dirname, '..', 'NORMAL_STUDENT_TEST_DATA.md'), md);
}

async function main() {
  assert(process.env.NODE_ENV !== 'production', 'Demo seeding is disabled in production');
  let uri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (process.platform === 'win32') uri = await windowsResolvedUri(uri);
  await mongoose.connect(uri, { autoIndex: false, serverSelectionTimeoutMS: 10000 });
  console.log('Connected. Preparing current-term intake...');
  const plan = await prepare();
  await validate(plan);
  const savedSlots = await Slot.find({ _id: { $in: plan.records.get(Slot).map(s => s._id) } }).select('instructor').lean();
  const existingSlotIds = new Set(savedSlots.map(key));
  console.table(plan.cohorts.map(c => ({ major: c.major, semester: c.semester, students: c.students, courses: c.courses.length, tutorials: c.tutorials.join(', ') })));
  console.log(JSON.stringify({ students: plan.roster.length, slots: plan.records.get(Slot).length,
    existingSessionsNeedingInstructor: savedSlots.filter(s => !s.instructor).length,
    newSessionsNeedingInstructor: plan.records.get(Slot).filter(s => !s.instructor && !existingSlotIds.has(key(s))).length, skipped: plan.skipped }));
  if (process.argv.includes('--verify')) { await verify(plan); return; }
  if (!process.argv.includes('--apply')) { console.log('Preview only. Add --apply to insert.'); return; }
  await save(plan);
  await verify(plan);
  writeGuide(plan);
  console.log('Accounts and scenarios: server/NORMAL_STUDENT_TEST_DATA.md');
}
main().catch(error => { console.error(error.name.startsWith('Mongo') ? error.name : error.message); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());
