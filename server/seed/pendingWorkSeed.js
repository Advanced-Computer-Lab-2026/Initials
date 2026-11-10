// Development seed for the pending-work dashboard (req 122) and the schedule history (req 123).
//   Normal students:   "No schedule yet" + the 5 normal statuses (6 students)
//   Advising students: the 10 advising statuses, plus 2 that were processed and reopened more than once (12 students)
// The pending-work page shows one student for every status. The schedule history page shows their
// PROCESSED and REOPENED entries, each with a staff name, GUC email and role, a version, and for a
// reopen the reason.
// The sample data lives in pendingWorkSamples.js.
// Only touches the accounts in that file (advisors matched by email, students by studentId 59-xxxx),
// and every sample student's workflow history is replaced each run, so it is safe to re-run.
// Run with: npm run seed:pending-work   (from server/)
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');
const Student = require('../models/Student');
const WorkflowAction = require('../models/WorkflowAction');
const { setStudentAdvisor } = require('../services/advisorAssignment');
const { SCHEDULE_ACTIONS, recordScheduleAction } = require('../services/scheduleHistory');
const { advisors, buildSamples, NORMAL, ADVISING } = require('./pendingWorkSamples');

// Development only: every seeded account uses this fixed password.
const SEED_PASSWORD = '1234';
const DAY_MS = 24 * 60 * 60 * 1000;

// Who "processed" and "reopened" the sample schedules, in turn. The history keeps a copy of these
// details, so the coordinator needs no account here (the seed creates none).
const SAMPLE_COORDINATOR = { fullName: 'Dr. Mona Abdelrahman', email: 'mona.abdelrahman@guc.edu.eg', role: 'coordinator' };
// The first four are used first, and are on purpose: Arabic text, a comma with quotes, and text that starts like a
// spreadsheet formula, to check that the schedule history CSV export keeps them intact and never runs them.
const REOPEN_REASONS = [
  'Student needs a different lab group',
  'طلب الطالب تغيير المجموعة',
  'Student asked for "Group 3", then changed their mind',
  '=1+1 typed by mistake in the reason',
  'Course offering capacity changed',
  'Timetable clash found after processing',
  'Advisor corrected a missing course',
];

async function seed() {
  await connectDB();

  const advisorIdByEmail = new Map();
  const advisorDocs = [];
  for (const advisor of advisors) {
    let doc = await User.findOne({ email: advisor.email });
    if (!doc) {
      doc = await User.create({ ...advisor, role: 'ta', password: await bcrypt.hash(SEED_PASSWORD, 10) });
    }
    // Students are assigned to these advisors below, so they must be in the advising system.
    if (!doc.inAdvisingSystem) {
      doc.inAdvisingSystem = true;
      await doc.save();
    }
    advisorIdByEmail.set(advisor.email, doc._id);
    advisorDocs.push(doc);
  }
  const staff = [...advisorDocs, SAMPLE_COORDINATOR];

  const samples = buildSamples();
  let scheduleEntries = 0;
  let reopenings = 0;
  for (const { student, actions, advisor } of samples) {
    let doc = await Student.findOne({ studentId: student.studentId });
    if (doc) {
      doc.set(student);
      await doc.save();
    } else {
      doc = await Student.create({ ...student, password: await bcrypt.hash(SEED_PASSWORD, 10) });
    }
    // Sets Student.advisor and records the assignment in the advisor history.
    await setStudentAdvisor(doc, advisorIdByEmail.get(advisor) ?? null);

    await WorkflowAction.deleteMany({ student: doc._id });

    // Space actions a day apart, ending at a different time per student. The order is unambiguous, and the
    // schedule history spreads over about two weeks, so its date range filter has something to filter.
    const end = Date.now() - doc.currentSemester * 60 * 60 * 1000;
    const start = end - actions.length * DAY_MS;
    for (const [i, action] of actions.entries()) {
      const completedAt = new Date(start + i * DAY_MS);
      if (SCHEDULE_ACTIONS.includes(action)) {
        // The same function the processing and reopening features call, so the version is worked out for us.
        await recordScheduleAction({
          studentId: doc._id,
          action,
          staff: staff[scheduleEntries % staff.length],
          reason: action === 'REOPENED' ? REOPEN_REASONS[reopenings++ % REOPEN_REASONS.length] : undefined,
          completedAt,
        });
        scheduleEntries += 1;
      } else {
        await WorkflowAction.create({ student: doc._id, action, completedAt });
      }
    }
  }

  console.log(`Seeded ${samples.length} sample students (${NORMAL.length} Normal, ${ADVISING.length} Advising) and ${advisors.length} advisors.`);
  console.log(`Recorded ${scheduleEntries} schedule history entries (processed or reopened).`);
  console.log(`New accounts use the password ${SEED_PASSWORD}.`);
}

seed()
  .catch((err) => {
    console.error('Seeding failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
