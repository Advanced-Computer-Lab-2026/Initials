const mongoose = require('mongoose');
const User = require('../models/User');
const Student = require('../models/Student');
const { setStudentAdvisor, getAdvisorHistory } = require('../services/advisorAssignment');

const emailValue = (value) => typeof value === 'string' ? value.trim().toLowerCase() : '';
const publicAdvisor = (user) => ({ fullName: user.fullName, email: user.email, isActive: !!user.isActive });

// An advisor is a User with role 'advisor'; the response also carries the students they have advised.
async function findAdvisorByEmail(req, res, next) {
  try {
    const email = emailValue(req.query.email);
    if (!email) return res.status(400).json({ message: 'Advisor email is required.' });
    const user = await User.findOne({ email, role: 'advisor' }).select('fullName email isActive');
    if (!user) return res.status(404).json({ message: 'Advisor not found.' });
    return res.json({ advisor: publicAdvisor(user), history: await getAdvisorHistory(user._id) });
  } catch (error) { next(error); }
}

async function assignAdvisor(req, res, next) {
  const studentId = typeof req.body.studentId === 'string' ? req.body.studentId.trim() : '';
  const advisorEmail = emailValue(req.body.advisorEmail);
  if (!studentId || !advisorEmail) return res.status(400).json({ message: 'Student ID and advisor email are required.' });
  let session;
  try {
    session = await mongoose.startSession();
    let result;
    await session.withTransaction(async () => {
      const student = await Student.findOne({ studentId, studentType: 'Advising' }).session(session);
      if (!student) { result = { status: 404, message: 'Advising student not found.' }; return; }
      const user = await User.findOne({ email: advisorEmail, role: 'advisor', isActive: true }).session(session);
      if (!user) { result = { status: 404, message: 'Active advisor account not found.' }; return; }
      const previous = student.advisor;
      const alreadyAssigned = String(previous) === String(user._id);
      await setStudentAdvisor(student, user._id, session);
      result = { status: 200, message: alreadyAssigned ? 'This advisor is already assigned.' : previous ? 'Advisor reassigned successfully.' : 'Advisor assigned successfully.', advisor: publicAdvisor(user) };
    });
    const { status, ...body } = result;
    return res.status(status).json(body);
  } catch (error) { next(error); }
  finally { if (session) await session.endSession(); }
}

async function getAssignedAdvisor(req, res, next) {
  try {
    const student = await Student.findOne({ _id: req.user._id, studentType: 'Advising' }).populate('advisor', 'fullName email').lean();
    if (!student) return res.status(404).json({ message: 'This page is available to advising students.' });
    return res.json({ advisor: student.advisor ? { fullName: student.advisor.fullName, email: student.advisor.email } : null });
  } catch (error) { next(error); }
}
module.exports = { findAdvisorByEmail, assignAdvisor, getAssignedAdvisor };
