// Add login-ready teams to the existing Operating Systems evaluation demo.
require('dotenv').config({ quiet: true });
const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
const Course = require('../models/Course');
const Term = require('../models/Term');
const CourseOffering = require('../models/CourseOffering');
const CourseProject = require('../models/CourseProject');
const Student = require('../models/Student');
const StudentSchedule = require('../models/StudentSchedule');
const User = require('../models/User');

const demoNames = [
  'Youssef Hamdi', 'Salma Nabil', 'Omar El Sayed', 'Nour Hatem', 'Hana Adel',
  'Kareem Samir', 'Reem Ashraf', 'Ziad Mostafa', 'Farida Tarek', 'Malak Fawzy',
];
const seedStudents = demoNames.map((fullName, index) => ({
  fullName,
  studentId: `69-${89001 + index}`,
  email: `${fullName.toLowerCase().replace(/\s+/g, '.')}@student.guc.edu.eg`,
}));

async function seed() {
  if (!process.argv.includes('--apply')) throw new Error('Pass --apply to add the Operating Systems demo teams.');
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI, { serverSelectionTimeoutMS: 10_000 });
  const [course, term, mazen] = await Promise.all([
    Course.findOne({ courseCode: 'CSEN 602' }).lean(),
    Term.findOne({ isCurrent: true }).lean(),
    Student.findOne({ studentId: '66-2021', fullName: 'Mazen Anwar' }).lean(),
  ]);
  if (!course || !term || !mazen) throw new Error('The expected course and demo student were not found.');
  const offering = await CourseOffering.findOne({ course: course._id, term: term._id }).lean();
  if (!offering) throw new Error('The current Operating Systems offering was not found.');
  const password = '1234';
  const hash = await bcrypt.hash(password, 10);
  const result = await mongoose.connection.transaction(async session => {
    const project = await CourseProject.findOne({ courseOffering: offering._id }).session(session);
    const mazenTeam = project?.teams.find(team => team.members.some(id => id.equals(mazen._id)));
    if (!project?.finalizedAt || !project.evaluatorsAssignedAt || !mazenTeam?.evaluator) {
      throw new Error('The expected finalized project and assigned team were not found.');
    }
    const existing = await Student.find({
      $or: [{ studentId: { $in: seedStudents.map(student => student.studentId) } },
        { email: { $in: seedStudents.map(student => student.email) } }],
    }).select('studentId fullName email password').session(session);
    if (existing.length) {
      const matching = seedStudents.map((expected, index) => existing.find(student =>
        student.studentId === expected.studentId && student.fullName === expected.fullName
        && [expected.email, `project.eval.demo${String(index + 1).padStart(2, '0')}@student.guc.edu.eg`].includes(student.email)
        && project.teams.some(team => team.members.some(member => member.equals(student._id)))));
      if (existing.length !== seedStudents.length || matching.some(student => !student)) {
        throw new Error('Demo accounts could not be matched uniquely or a destination email is in use. No records were changed.');
      }
      const currentPasswords = await Promise.all(matching.map(student =>
        student.password && bcrypt.compare(password, student.password)));
      const updates = matching.flatMap((student, index) => {
        const email = seedStudents[index].email;
        if (student.email === email && currentPasswords[index]) return [];
        return [{ updateOne: { filter: { _id: student._id }, update: { $set: { email, password: hash } } } }];
      });
      if (!updates.length) return null;
      await Student.bulkWrite(updates, { session });
      return { updatedDemoAccounts: updates.length, demoLogins: seedStudents.map(student => student.email) };
    }
    if (!(project.evaluationStart > new Date()) || mazenTeam.members.length !== 1 || mazenTeam.evaluationBooking || project.teamSize < 3) {
      throw new Error('The demo requires an open booking period and Mazen’s original unbooked singleton team.');
    }
    const evaluatorIds = [...new Set(project.teams.map(team => String(team.evaluator)))];
    const evaluators = await User.find({ _id: { $in: evaluatorIds }, role: 'ta', isActive: true })
      .select('fullName').session(session).lean();
    if (evaluators.length !== 2) throw new Error('The demo requires two active, assigned TAs.');
    const students = await Student.create(seedStudents.map(student => ({
      ...student, password: hash, studentType: 'Normal', major: mazen.major,
      currentSemester: mazen.currentSemester,
    })), { session, ordered: true });
    // The accounts are evaluation-only fixtures. They have a processed course enrollment
    // without assigned teaching sessions, so existing lecture and lab capacities stay intact.
    await StudentSchedule.create(students.map(student => ({
      student: student._id, term: term._id, status: 'Processed', scheduleType: 'Advising',
      courses: [{ courseOffering: offering._id, creditHours: course.creditHours }],
      totalCreditHours: course.creditHours, processedAt: new Date(),
    })), { session, ordered: true });
    mazenTeam.members.push(...students.slice(0, 2).map(student => student._id));
    const teamCounts = new Map(evaluators.map(ta => [
      String(ta._id), project.teams.filter(team => team.evaluator?.equals(ta._id)).length,
    ]));
    for (let index = 2; index < students.length; index += 2) {
      const evaluator = evaluators.reduce((least, ta) =>
        teamCounts.get(String(ta._id)) < teamCounts.get(String(least._id)) ? ta : least);
      const [owner, teammate] = students.slice(index, index + 2);
      project.teams.push({ owner: owner._id, members: [owner._id, teammate._id], evaluator: evaluator._id, recruiting: false });
      teamCounts.set(String(evaluator._id), teamCounts.get(String(evaluator._id)) + 1);
    }
    await project.save({ session });
    return {
      project: project.title,
      mazenTeamSize: mazenTeam.members.length,
      teamsPerTa: Object.fromEntries(evaluators.map(ta => [ta.fullName, teamCounts.get(String(ta._id))])),
      firstDemoLogin: seedStudents[0].email,
      lastDemoLogin: seedStudents.at(-1).email,
      demoPassword: password,
    };
  });
  console.log(result ? JSON.stringify(result, null, 2) : 'Demo teams are already present.');
}

seed().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => mongoose.disconnect());
