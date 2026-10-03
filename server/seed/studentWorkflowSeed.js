// Development seed for the student workflow status list.
// Only touches the sample students below (matched by studentId); run with: node seed/studentWorkflowSeed.js
require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Student = require('../models/Student');
const WorkflowAction = require('../models/WorkflowAction');

const sara = { name: 'Dr. Sara Adel', email: 'sara.adel@guc.edu.eg' };
const ahmed = { name: 'Dr. Ahmed Fathy', email: 'ahmed.fathy@guc.edu.eg' };

const samples = [
  {
    student: { fullName: 'Omar Hassan', gucEmail: 'omar.hassan@student.guc.edu.eg', studentId: '58-1001', studentType: 'Normal', major: 'Computer Science', currentSemester: 5, academicStanding: 'Good Academic Standing', accountStatus: 'active' },
    actions: ['SCHEDULE_ASSIGNED'],
  },
  {
    student: { fullName: 'Mariam Khaled', gucEmail: 'mariam.khaled@student.guc.edu.eg', studentId: '58-1002', studentType: 'Normal', major: 'Engineering', currentSemester: 3, academicStanding: 'Probation', accountStatus: 'active' },
    actions: ['SCHEDULE_ASSIGNED', 'SWAP_REQUESTED'],
  },
  {
    student: { fullName: 'Youssef Ali', gucEmail: 'youssef.ali@student.guc.edu.eg', studentId: '58-1003', studentType: 'Normal', major: 'Management', currentSemester: 7, academicStanding: 'Good Academic Standing', accountStatus: 'inactive' },
    actions: ['SCHEDULE_ASSIGNED', 'SWAP_REQUESTED', 'SWAP_COMPLETED'],
  },
  {
    student: { fullName: 'Nour Ibrahim', gucEmail: 'nour.ibrahim@student.guc.edu.eg', studentId: '58-2001', studentType: 'Advising', major: 'Computer Science', currentSemester: 6, academicStanding: 'Good Academic Standing', accountStatus: 'active', advisor: sara },
    actions: [],
  },
  {
    student: { fullName: 'Karim Mostafa', gucEmail: 'karim.mostafa@student.guc.edu.eg', studentId: '58-2002', studentType: 'Advising', major: 'Engineering', currentSemester: 4, academicStanding: 'Probation', accountStatus: 'active', advisor: ahmed },
    actions: ['DRAFT_SAVED', 'SENT_FOR_REVIEW', 'CHANGE_REQUESTED'],
  },
  {
    student: { fullName: 'Laila Samir', gucEmail: 'laila.samir@student.guc.edu.eg', studentId: '58-2003', studentType: 'Advising', major: 'Pharmacy', currentSemester: 8, academicStanding: 'Good Academic Standing', accountStatus: 'active', advisor: sara },
    actions: ['DRAFT_SAVED', 'SENT_FOR_REVIEW', 'STUDENT_ACCEPTED', 'APPROVED', 'PAYMENT_DEFERRED'],
  },
];

async function seed() {
  await connectDB();

  for (const { student, actions } of samples) {
    const doc = await Student.findOneAndUpdate({ studentId: student.studentId }, student, {
      upsert: true,
      returnDocument: 'after',
      runValidators: true,
    });

    await WorkflowAction.deleteMany({ student: doc._id });

    // Space actions an hour apart so their order is unambiguous.
    const start = Date.now() - actions.length * 60 * 60 * 1000;
    for (const [i, action] of actions.entries()) {
      await WorkflowAction.create({
        student: doc._id,
        action,
        completedAt: new Date(start + i * 60 * 60 * 1000),
      });
    }
  }

  console.log(`Seeded ${samples.length} sample students`);
}

seed()
  .catch((err) => {
    console.error('Seeding failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
