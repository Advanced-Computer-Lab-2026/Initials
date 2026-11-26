// Additive fixtures for requirements 35–39. Never resets existing records.
const path = require('node:path');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

const Student = require('../models/Student');
const Term = require('../models/Term');
const Instructor = require('../models/Instructor');
const Course = require('../models/Course');
const CourseOffering = require('../models/CourseOffering');
const { Slot } = require('../models/Slot');
const LectureGroup = require('../models/LectureGroup');
const ScheduleTemplate = require('../models/ScheduleTemplate');
const StudentSchedule = require('../models/StudentSchedule');
const Registration = require('../models/Registration');
const WorkflowAction = require('../models/WorkflowAction');
const SwapRequest = require('../models/SwapRequest');
const { completeScheduleSwap } = require('../services/completeScheduleSwap');
const { findEligibleGroups, loadProcessedSchedule, describeSchedule, SCHEDULE_POPULATE } = require('../services/swapRequests');

const NAMESPACE = 'sprint2-swap-scenarios-v1';
const PASSWORD = '1234';
const ACADEMIC_YEAR = '2026-2027 (Swap demo 35-39)';
const COHORTS = [['CS', 5], ['DMET', 5], ['CS', 7], ['DMET', 7]];
const MODELS = [Term, Instructor, Course, CourseOffering, Slot, LectureGroup,
  ScheduleTemplate, Student, StudentSchedule, Registration, WorkflowAction, SwapRequest];
const day = 86400000;
const id = key => new mongoose.Types.ObjectId(crypto.createHash('sha256').update(`${NAMESPACE}:${key}`).digest('hex').slice(0, 24));
const email = (cohort, label) => `s2swap.${cohort}.${label}@student.guc.edu.eg`;

// Windows' resolver can work on hotspot networks where Node's SRV/TXT DNS times out.
// Resolve only the hostname through PowerShell; never pass credentials to a shell.
async function windowsResolvedUri(uri) {
  if (!uri.startsWith('mongodb+srv://')) return uri;
  const parsed = new URL(uri);
  if (!/^[a-zA-Z0-9.-]+$/.test(parsed.hostname)) throw new Error('Invalid Atlas DNS hostname');
  if (!parsed.hostname.endsWith('.mongodb.net')) throw new Error('Windows DNS fallback is only supported for Atlas');
  const command = `$srv = @(Resolve-DnsName -Name '_mongodb._tcp.${parsed.hostname}' -Type SRV -DnsOnly -QuickTimeout -ErrorAction Stop | Where-Object Type -eq SRV | Select-Object NameTarget,Port); @{ srv = $srv } | ConvertTo-Json -Depth 4 -Compress`;
  const { stdout } = await promisify(execFile)('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], { timeout: 20000, windowsHide: true });
  const resolved = JSON.parse(stdout);
  assert(resolved.srv.length, 'Atlas returned no database servers');
  const hosts = resolved.srv.map(record => {
    const host = record.NameTarget.replace(/\.$/, '');
    assert(host.endsWith(`.${parsed.hostname.split('.').slice(1).join('.')}`), 'Unexpected Atlas DNS target');
    assert(Number.isInteger(record.Port) && record.Port > 0 && record.Port <= 65535);
    return `${host}:${record.Port}`;
  });
  // Atlas authenticates database users in admin. The driver discovers the replica
  // set from the servers, so this path needs no TXT lookup or hardcoded shard names.
  const options = new URLSearchParams(parsed.searchParams);
  if (!options.has('authSource')) options.set('authSource', 'admin');
  if (!options.has('tls') && !options.has('ssl')) options.set('tls', 'true');
  const auth = parsed.username ? `${parsed.username}:${parsed.password}@` : '';
  return `mongodb://${auth}${hosts.join(',')}${parsed.pathname || '/'}?${options}`;
}

async function buildPlan(now = new Date()) {
  const records = new Map(MODELS.map(model => [model, []]));
  const add = (model, key, values) => {
    const doc = { _id: id(key), ...values };
    records.get(model).push(doc);
    return doc;
  };
  const term = add(Term, 'term:open', {
    academicYear: ACADEMIC_YEAR, season: 'Winter', isCurrent: false,
    termStart: new Date(+now - 14 * day), teachingStart: new Date(+now - 7 * day),
    advisingDeadline: new Date(+now - day), scheduleSwapDeadline: new Date(+now + 45 * day),
    teachingEnd: new Date(+now + 90 * day), termEnd: new Date(+now + 100 * day),
  });
  const expiredTerm = add(Term, 'term:expired', {
    ...term, _id: id('term:expired'), season: 'Spring',
    termStart: new Date(+now - 100 * day), teachingStart: new Date(+now - 90 * day),
    advisingDeadline: new Date(+now - 91 * day), scheduleSwapDeadline: new Date(+now - day),
    teachingEnd: new Date(+now - 2 * day), termEnd: new Date(+now + day),
  });
  const password = await bcrypt.hash(PASSWORD, 10);
  const completions = [];
  const accounts = [];
  let studentNumber = 97000;

  for (const [major, semester] of COHORTS) {
    const key = `${major.toLowerCase()}${semester}`;
    const tutorialNumbers = [...Array.from({ length: 11 }, (_, i) => i + 1), 21];
    const lecturers = [1, 2, 3].map(group => add(Instructor, `${key}:dr:${group}`, {
      fullName: `Dr. Swap Demo ${major} ${semester}-${group}`,
      email: `s2swap.${key}.dr${group}@guc.edu.eg`, staffType: 'dr', majors: [major],
    }));
    const assistants = tutorialNumbers.map(tutorial => add(Instructor, `${key}:ta:${tutorial}`, {
      fullName: `Swap Demo TA ${major} ${semester}-${tutorial}`,
      email: `s2swap.${key}.ta${tutorial}@guc.edu.eg`, staffType: 'ta', majors: [major],
    }));
    const courses = ['Algorithms', 'Databases', 'Networks', 'Extra Subject'].map((name, i) =>
      add(Course, `${key}:course:${i}`, {
        courseCode: `S2SW-${major}-${semester}0${i + 1}`, name: `Swap Demo ${name}`,
        creditHours: 4, lectureHours: 2, tutorialHours: 2, labHours: 2,
        courseType: 'core', facultyMajor: [major], recommendedSemester: semester,
        offeringSeason: ['Winter', 'Spring'],
      }));
    const templates = new Map();
    const assignments = new Map();
    const offerings = courses.map((course, i) => add(CourseOffering, `${key}:offering:${i}`, {
      course: course._id, term: term._id, isPublished: true,
      instructors: [...lecturers, ...assistants].map(person => person._id),
      eligibleGroups: [{ major, semester }], slots: [],
    }));
    const lectures = new Map();
    const times = ['08:30', '10:15', '12:00', '13:45'];
    const ends = ['10:00', '11:45', '13:30', '15:15'];
    for (const group of [1, 2, 3]) {
      const groupSlots = courses.slice(0, group === 3 ? 4 : 3).map((course, i) => add(Slot, `${key}:lecture:${group}:${i}`, {
        type: 'lecture', groupNumber: group, day: group === 1 ? 'Saturday' : 'Sunday',
        startTime: times[i], endTime: ends[i], room: `Demo ${key} G${group} Hall`,
        instructor: lecturers[group - 1]._id, capacity: 100, assignedCount: 0,
      }));
      groupSlots.forEach((slot, i) => offerings[i].slots.push(slot._id));
      lectures.set(group, groupSlots);
      add(LectureGroup, `${key}:group:${group}`, {
        term: term._id, major, semester, groupNumber: group,
        lectureSlots: groupSlots.map(slot => slot._id),
        daysOff: group === 1 ? ['Sunday', 'Tuesday', 'Thursday'] : ['Saturday', 'Monday', 'Wednesday'],
      });
    }
    for (const tutorial of tutorialNumbers) {
      const group = Math.ceil(tutorial / 10);
      const courseCount = tutorial === 21 ? 4 : 3;
      const assignedCourses = courses.slice(0, courseCount).map((course, i) => {
        const sessions = ['tutorial', 'lab'].map(type => add(Slot, `${key}:${type}:${tutorial}:${i}`, {
          type, groupNumber: tutorial,
          day: type === 'tutorial' ? (group === 1 ? 'Monday' : 'Tuesday') : (group === 1 ? 'Wednesday' : 'Thursday'),
          startTime: times[i], endTime: ends[i], room: `Demo ${key} T${tutorial} ${type}`,
          instructor: assistants[tutorialNumbers.indexOf(tutorial)]._id,
          capacity: tutorial === 2 ? 2 : 30, assignedCount: 0,
        }));
        offerings[i].slots.push(...sessions.map(slot => slot._id));
        return { courseOffering: offerings[i]._id, creditHours: 4,
          lectureSlots: [lectures.get(group)[i]._id],
          tutorialSlots: [sessions[0]._id], labSlots: [sessions[1]._id] };
      });
      assignments.set(tutorial, assignedCourses);
      templates.set(tutorial, add(ScheduleTemplate, `${key}:template:${tutorial}`, {
        term: term._id, major, semester, lectureGroup: id(`${key}:group:${group}`),
        studyGroup: String(tutorial), isPublished: tutorial !== 10,
        slots: assignedCourses.flatMap(course => [...course.lectureSlots, ...course.tutorialSlots, ...course.labSlots]),
      }));
    }
    const students = new Map();
    function makeStudent(label, tutorial, options = {}) {
      const { draft = false, noSchedule = false, advising = false, expired = false } = options;
      const student = add(Student, `${key}:student:${label}`, {
        fullName: `Swap Demo ${major} ${semester} ${label.toUpperCase()}`,
        email: email(key, label), password, studentId: `98-${++studentNumber}`,
        role: 'student', isActive: true, studentType: advising ? 'Advising' : 'Normal',
        ...(advising ? { advisingReason: 'Probation', academicStanding: 'Probation' } : {}),
        major, currentSemester: semester, completedHours: (semester - 1) * 18, gpa: 2,
      });
      students.set(label, student);
      accounts.push({ email: student.email, major, semester, tutorial: noSchedule ? 'None' : tutorial,
        scenario: label, password: PASSWORD });
      if (noSchedule) return student;
      const chosenTerm = expired ? expiredTerm : term;
      const coursesForStudent = assignments.get(tutorial);
      // The expired term gets its own offerings/slots/templates below, never cross-term references.
      const schedule = add(StudentSchedule, `${key}:schedule:${label}`, {
        student: student._id, term: chosenTerm._id, template: templates.get(tutorial)._id,
        studyGroup: String(tutorial), status: draft ? 'Draft' : 'Processed',
        scheduleType: advising ? 'Advising' : 'Standard', courses: coursesForStudent,
        totalCreditHours: coursesForStudent.length * 4,
        ...(draft ? {} : { processedAt: new Date(+now - 2 * day) }),
      });
      for (const assignment of coursesForStudent) add(Registration, `${key}:registration:${label}:${assignment.courseOffering}`, {
        student: student._id, course: offerings.find(o => String(o._id) === String(assignment.courseOffering)).course,
        term: chosenTerm._id, status: 'current',
      });
      if (!draft && !advising) add(WorkflowAction, `${key}:assigned:${label}`, {
        student: student._id, term: chosenTerm._id, action: 'SCHEDULE_ASSIGNED',
        completedAt: new Date(+now - 2 * day), performedBy: { name: 'Swap demo seed', role: 'system' },
      });
      student.demoSchedule = schedule;
      return student;
    }
    for (const tutorial of tutorialNumbers) makeStudent(`t${tutorial}`, tutorial, { draft: tutorial === 10 });
    makeStudent('race', 2);
    makeStudent('draft', 1, { draft: true });
    makeStudent('unscheduled', 1, { noSchedule: true });
    makeStudent('advising', 1, { advising: true });
    makeStudent('expired', 1, { expired: true });

    function request(label, destinations, status = 'Open', requestTerm = term) {
      const student = students.get(label);
      const createdAt = new Date(+now - (status === 'Expired' ? 3 : 1) * day);
      const result = add(SwapRequest, `${key}:request:${label}`, {
        student: student._id, term: requestTerm._id, schedule: student.demoSchedule._id,
        major, semester, currentGroup: student.demoSchedule.studyGroup,
        courseCodes: courses.slice(0, label === 't21' ? 4 : 3).map(course => course.courseCode).sort(),
        desiredGroups: destinations.map(String), status, createdAt,
        statusChangedAt: status === 'Open' ? null : new Date(+now - 12 * 3600000),
      });
      add(WorkflowAction, `${key}:requested:${label}`, {
        student: student._id, term: requestTerm._id, action: 'SWAP_REQUESTED', completedAt: createdAt,
        performedBy: { name: student.fullName, role: 'student' },
      });
      if (status !== 'Open') add(WorkflowAction, `${key}:closed:${label}`, {
        student: student._id, term: requestTerm._id,
        action: status === 'Withdrawn' ? 'SWAP_WITHDRAWN' : 'SWAP_EXPIRED',
        completedAt: result.statusChangedAt, performedBy: { name: 'Swap demo seed', role: 'system' },
      });
      return result;
    }
    request('t1', [2, 3, 11]);
    request('t2', [1]);
    request('t4', [1, 2, 3, 11]);
    request('t5', [2], 'Withdrawn');
    const completed = request('t7', [8]);
    completions.push({ requestId: completed._id, studentId: students.get('t8')._id });
    request('expired', [2], 'Expired', expiredTerm);

    // Independent expired-term copies keep exact subjects but cannot appear in the active term.
    const cloneSlot = original => {
      const cloneId = id(`expired-slot:${original}`);
      if (!records.get(Slot).some(slot => slot._id.equals(cloneId))) {
        const source = records.get(Slot).find(slot => slot._id.equals(original));
        add(Slot, `expired-slot:${original}`, { ...source, _id: cloneId, assignedCount: 0 });
      }
      return cloneId;
    };
    const expiredAssignments = assignments.get(1).map((assignment, i) => {
      const clone = {};
      for (const field of ['lectureSlots', 'tutorialSlots', 'labSlots']) clone[field] = assignment[field].map(cloneSlot);
      const offering = add(CourseOffering, `${key}:expired-offering:${i}`, {
        ...offerings[i], _id: id(`${key}:expired-offering:${i}`), term: expiredTerm._id,
        slots: Object.values(clone).flat(),
      });
      return { ...assignment, ...clone, courseOffering: offering._id };
    });
    const expiredGroup = add(LectureGroup, `${key}:expired-group`, {
      term: expiredTerm._id, major, semester, groupNumber: 1,
      lectureSlots: expiredAssignments.flatMap(a => a.lectureSlots), daysOff: ['Sunday', 'Tuesday', 'Thursday'],
    });
    const expiredTemplate = add(ScheduleTemplate, `${key}:expired-template`, {
      term: expiredTerm._id, major, semester, lectureGroup: expiredGroup._id,
      studyGroup: '1', isPublished: true,
      slots: expiredAssignments.flatMap(a => [...a.lectureSlots, ...a.tutorialSlots, ...a.labSlots]),
    });
    Object.assign(students.get('expired').demoSchedule, { template: expiredTemplate._id, courses: expiredAssignments });
    // demoSchedule is build-time metadata, never a persisted Student field.
    for (const student of students.values()) delete student.demoSchedule;
  }
  const occupancy = new Map();
  for (const schedule of records.get(StudentSchedule).filter(s => s.status === 'Processed')) {
    for (const course of schedule.courses) for (const field of ['lectureSlots', 'tutorialSlots', 'labSlots']) {
      for (const slotId of course[field]) occupancy.set(String(slotId), (occupancy.get(String(slotId)) || 0) + 1);
    }
  }
  for (const slot of records.get(Slot)) slot.assignedCount = occupancy.get(String(slot._id)) || 0;
  return { records, completions, accounts, term, expiredTerm };
}

async function validatePlan(plan) {
  const ids = new Set();
  for (const [model, docs] of plan.records) for (const doc of docs) {
    assert(!ids.has(String(doc._id)), `Duplicate fixture ID for ${model.modelName}`);
    ids.add(String(doc._id));
    const instance = new model(doc);
    // The workflow hook reads MongoDB. Check fixture actions offline, and run its full
    // validation during insertion after the students exist in the same transaction.
    if (model === WorkflowAction) {
      assert(WorkflowAction.schema.path('action').enumValues.includes(doc.action));
      assert(plan.records.get(Student).some(student => student._id.equals(doc.student)));
      assert(Number.isFinite(+doc.completedAt));
    } else await instance.validate();
  }
  for (const slot of plan.records.get(Slot)) assert(slot.assignedCount <= slot.capacity);
  for (const schedule of plan.records.get(StudentSchedule)) {
    const offerings = new Map(plan.records.get(CourseOffering).map(o => [String(o._id), o]));
    for (const course of schedule.courses) {
      const offering = offerings.get(String(course.courseOffering));
      assert.equal(String(offering.term), String(schedule.term));
      for (const field of ['lectureSlots', 'tutorialSlots', 'labSlots']) for (const slot of course[field]) {
        assert(offering.slots.some(value => String(value) === String(slot)));
      }
    }
  }
}

async function seed(plan) {
  const session = await mongoose.startSession();
  const inserted = {};
  const createdRequests = new Set();
  try {
    await session.withTransaction(async () => {
      createdRequests.clear();
      for (const [model, docs] of plan.records) {
        const existing = new Set((await model.find({ _id: { $in: docs.map(d => d._id) } }).select('_id').session(session).lean()).map(d => String(d._id)));
        const missing = docs.filter(doc => !existing.has(String(doc._id)));
        // Abort on natural-key collisions rather than overwriting unrelated records.
        if (missing.length) await model.insertMany(missing, { session, ordered: true });
        inserted[model.modelName] = missing.length;
        if (model === SwapRequest) for (const doc of missing) createdRequests.add(String(doc._id));
      }
    });
  } finally { await session.endSession(); }
  for (const job of plan.completions) if (createdRequests.has(String(job.requestId))) {
    await completeScheduleSwap(job.studentId, job.requestId, plan.term._id);
  }
  // Validate the production eligibility and schedule rendering paths against saved fixtures.
  const example = await Student.findById(id('cs5:student:t3')).lean();
  const described = describeSchedule(await loadProcessedSchedule(example._id, plan.term._id));
  assert(described, 'Demo schedule must render all three session types');
  const eligible = await findEligibleGroups({ termId: plan.term._id, major: 'CS', semester: 5,
    currentGroup: described.studyGroup, courseCodes: described.courseCodes });
  assert(!eligible.some(group => ['10', '21', described.studyGroup].includes(group.studyGroup)), 'Ineligible tutorials must be hidden');
  const schedules = await StudentSchedule.find({ _id: { $in: plan.records.get(StudentSchedule).map(s => s._id) } })
    .populate(SCHEDULE_POPULATE).lean();
  const registrations = await Registration.find({ student: { $in: plan.records.get(Student).map(s => s._id) }, status: 'current' }).lean();
  const occupancy = new Map();
  for (const schedule of schedules) {
    assert(describeSchedule(schedule), 'Every saved demo schedule must have its complete sessions');
    const registeredCodes = registrations.filter(r => String(r.student) === String(schedule.student) && String(r.term) === String(schedule.term))
      .map(r => String(r.course)).sort();
    assert.deepEqual(schedule.courses.map(c => String(c.courseOffering.course._id)).sort(), registeredCodes,
      'Swaps must preserve the registered subjects');
    if (schedule.status !== 'Processed') continue;
    for (const course of schedule.courses) for (const field of ['lectureSlots', 'tutorialSlots', 'labSlots']) {
      for (const slot of course[field]) occupancy.set(String(slot._id), (occupancy.get(String(slot._id)) || 0) + 1);
    }
  }
  const savedSlots = await Slot.find({ _id: { $in: plan.records.get(Slot).map(s => s._id) } }).lean();
  for (const slot of savedSlots) assert.equal(slot.assignedCount, occupancy.get(String(slot._id)) || 0,
    'Saved seat counts must match processed assignments');
  assert(await bcrypt.compare(PASSWORD, example.password), 'Demo login password must work');
  console.log('Inserted records (existing fixtures and testing progress preserved):');
  console.table(inserted);
  console.log(`Choose term: Winter ${ACADEMIC_YEAR}`);
  console.log('All demo passwords: 1234. Accounts and scenarios: server/SWAP_TEST_DATA.md');
  console.log(`Example eligible tutorials for CS5 T3: ${eligible.map(group => group.studyGroup).join(', ')}`);
  console.log(`Verified ${schedules.length} saved schedules, subject registrations, seat counts and demo login password.`);
}

async function main() {
  if (process.env.NODE_ENV === 'production') throw new Error('Demo seeding is disabled in production');
  const plan = await buildPlan();
  await validatePlan(plan);
  console.log('Validated fixture schemas, capacities and cross-term references.');
  console.table([...plan.records].map(([model, docs]) => ({ model: model.modelName, count: docs.length })));
  if (process.argv.includes('--check')) return;
  let uri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!uri) throw new Error('Set MONGODB_URI or MONGO_URI in server/.env');
  if (process.argv.includes('--windows-dns')) uri = await windowsResolvedUri(uri);
  const timeout = setTimeout(() => { console.error('MongoDB connection timed out. No fixtures were inserted.'); process.exit(1); }, 30000);
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000, connectTimeoutMS: 10000 });
  } finally { clearTimeout(timeout); }
  console.log('MongoDB connected. Inserting demo fixtures transactionally...');
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  if (!hello.setName && hello.msg !== 'isdbgrid') throw new Error('Seeding needs MongoDB transactions (Atlas or a replica set)');
  await seed(plan);
}

if (require.main === module) main().catch(error => {
  // Driver errors can include connection information. Print only their type.
  console.error('Swap demo seed failed:', error.name.startsWith('Mongo') ? error.name : error.message);
  process.exitCode = 1;
}).finally(() => mongoose.disconnect());

module.exports = { buildPlan, validatePlan, id, ACADEMIC_YEAR, windowsResolvedUri };
