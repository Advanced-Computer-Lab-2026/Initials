const Instructor = require('../models/Instructor');

const instructors = [
  { _id: '660000000000000000000001', fullName: 'Dr. Youssef Nabil', email: 'youssef.nabil@guc.edu.eg', staffType: 'dr', courseNames: ['Introduction to Computer Science', 'Data Structures'], majors: ['CS', 'DMET'] },
  { _id: '660000000000000000000002', fullName: 'Dr. Mariam Khaled', email: 'mariam.khaled@guc.edu.eg', staffType: 'dr', courseNames: ['Database Systems', 'Software Engineering'], majors: ['CS', 'DMET'] },
  { _id: '660000000000000000000003', fullName: 'Dr. Omar Tarek', email: 'omar.tarek@guc.edu.eg', staffType: 'dr', courseNames: ['Computer Networks'], majors: ['CS'] },
  { _id: '660000000000000000000004', fullName: 'Dr. Salma Hany', email: 'salma.hany@guc.edu.eg', staffType: 'dr', courseNames: ['Computer Graphics', 'Digital Media'], majors: ['DMET'] },
  { _id: '660000000000000000000005', fullName: 'Dr. Ziad Emad', email: 'ziad.emad@guc.edu.eg', staffType: 'dr', courseNames: ['Software Engineering', 'Computer Graphics'], majors: ['CS', 'DMET'] },
];

async function seedInstructors() {
  // Insert missing examples without overwriting changes to existing records.
  await Instructor.bulkWrite(instructors.map((instructor) => ({ updateOne: {
    filter: { _id: instructor._id }, update: { $setOnInsert: instructor }, upsert: true,
  } })));
}

module.exports = { seedInstructors, instructors };
