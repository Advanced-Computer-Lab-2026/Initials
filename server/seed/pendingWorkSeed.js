// Development seed for the pending-work dashboard (req 122): one sample student for every
// workflow status, so each status and blocking step shows up on the page.
//   Normal students:   "No schedule yet" + the 5 normal statuses (6 students)
//   Advising students: the 10 advising statuses (10 students)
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
const { advisors, buildSamples, NORMAL, ADVISING } = require('./pendingWorkSamples');

// Development only: every seeded account uses this fixed password.
const SEED_PASSWORD = '1234';

async function seed() {
  await connectDB();

  const advisorIdByEmail = new Map();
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
  }

  const samples = buildSamples();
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

    // Space actions an hour apart, ending at a different time per student, so order is unambiguous.
    const end = Date.now() - doc.currentSemester * 60 * 60 * 1000;
    const start = end - actions.length * 60 * 60 * 1000;
    for (const [i, action] of actions.entries()) {
      await WorkflowAction.create({ student: doc._id, action, completedAt: new Date(start + i * 60 * 60 * 1000) });
    }
  }

  console.log(`Seeded ${samples.length} sample students (${NORMAL.length} Normal, ${ADVISING.length} Advising) and ${advisors.length} advisors.`);
  console.log(`New accounts use the password ${SEED_PASSWORD}.`);
}

seed()
  .catch((err) => {
    console.error('Seeding failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
