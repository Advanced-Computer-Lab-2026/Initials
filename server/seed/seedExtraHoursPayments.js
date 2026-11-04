// Development fixtures only. Reruns preserve settlements and existing wallets.
const path = require('node:path');
const crypto = require('node:crypto');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const Student = require('../models/Student');
const User = require('../models/User');
const Course = require('../models/Course');
const Term = require('../models/Term');
const Approval = require('../models/ExtraHoursApproval');
const Installment = require('../models/UniversityInstallment');
const Wallet = require('../models/Wallet');
const Charge = require('../models/ExtraHoursCharge');
const Attempt = require('../models/PaymentAttempt');
const Deferred = require('../models/DeferredCharge');

const fixtureId = key => new mongoose.Types.ObjectId(crypto.createHash('sha256').update(`extra-hours-demo-v1:${key}`).digest('hex').slice(0, 24));

async function seed() {
  if (process.env.NODE_ENV === 'production') throw new Error('Demo seeding is disabled in production.');
  await require('../index').pickDnsForMongo();
  await require('../config/db')();
  const students = await Student.find({ studentType: 'Advising' }).sort({ studentId: 1 });
  const staff = await User.findOne({ role: { $in: ['coordinator', 'administrator'] }, isActive: true });
  const term = await Term.findOne().sort({ isCurrent: -1, termStart: -1 });
  if (!students.length || !staff || !term) throw new Error('Seed advising students, an active coordinator/admin, and a term first.');
  const courses = await Course.find().sort({ courseCode: 1 });
  const plans = students.map(student => ({ student, courses: courses.filter(course => course.facultyMajor.includes(student.major)).slice(0, 3) }));
  if (plans.some(plan => plan.courses.length < 3)) throw new Error('Each advising student needs at least three courses matching their major in the catalog.');
  await Promise.all([Approval, Installment, Wallet, Charge, Attempt, Deferred].map(model => model.init()));
  const now = new Date();
  const month = now.toISOString().slice(0, 7);
  const dueAt = new Date(now);
  dueAt.setUTCDate(dueAt.getUTCDate() + 45);
  let created = 0;
  for (const { student, courses: choices } of plans) {
    await Installment.updateOne({ _id: fixtureId(`${student._id}:installment:${month}`) }, { $setOnInsert: {
      student: student._id, label: `Demo university installment (${month})`, dueAt, status: 'outstanding',
    } }, { upsert: true, runValidators: true });
    await Wallet.updateOne({ student: student._id }, { $setOnInsert: {
      balance: 3000, transactions: [{ type: 'credit', amount: 3000, relatedRef: 'DEMO opening wallet credit', balanceAfter: 3000, createdAt: now }],
    } }, { upsert: true, runValidators: true });
    for (const [index, course] of choices.entries()) {
      const result = await Approval.updateOne({ _id: fixtureId(`${student._id}:${term._id}:approval:${index}`) }, { $setOnInsert: {
        student: student._id, term: term._id, approvedBy: staff._id, approvedAt: now,
        status: 'approved', hours: course.creditHours, courses: [course._id],
        amountMinor: [50000, 75000, 125000][index], currency: 'EGP',
      } }, { upsert: true, runValidators: true });
      created += result.upsertedCount;
    }
  }
  console.log(`Demo payments ready for ${students.length} advising students; ${created} new approvals (500, 750, 1250 EGP per student).`);
  console.log('Existing wallets and settled approvals were preserved. Refresh /payments. Stripe test credentials are still required for gateway checkout.');
}

if (require.main === module) seed().catch(error => {
  console.error(`Payment demo seeding failed: ${error.message}`);
  process.exitCode = 1;
}).finally(() => mongoose.disconnect());

module.exports = { fixtureId };
