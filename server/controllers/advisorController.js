const notifications = require('../services/notificationDispatcher');
const mongoose = require('mongoose');
const User = require('../models/User');
const Student = require('../models/Student');
const mail = require('../utils/sendEmail');
const { setStudentAdvisor, getAdvisorHistory } = require('../services/advisorAssignment');

const emailValue = (value) => typeof value === 'string' ? value.trim().toLowerCase() : '';
const publicAdvisor = (user) => ({ fullName: user.fullName, email: user.email, isActive: !!user.isActive, inAdvisingSystem: !!user.inAdvisingSystem });
const ADVISOR_FIELDS = 'fullName email isActive inAdvisingSystem';

async function listAdvisors(_req, res, next) {
  try {
    const users = await User.find({ role: 'ta' }).select(ADVISOR_FIELDS).sort({ fullName: 1, email: 1 }).lean();
    return res.json({ advisors: users.map(publicAdvisor) });
  } catch (error) { next(error); }
}

// Advisors are chosen from the teaching assistants; the response also carries the students they have advised.
async function findAdvisorByEmail(req, res, next) {
  try {
    const email = emailValue(req.query.email);
    if (!email) return res.status(400).json({ message: 'Advisor email is required.' });
    const user = await User.findOne({ email, role: 'ta' }).select(ADVISOR_FIELDS);
    if (!user) return res.status(404).json({ message: 'No teaching assistant was found with that email.' });
    return res.json({ advisor: publicAdvisor(user), history: await getAdvisorHistory(user._id) });
  } catch (error) { next(error); }
}

// Adding or removing never creates or deletes the account: it only switches inAdvisingSystem.
async function changeMembership(req, res, next, inAdvisingSystem) {
  try {
    const email = emailValue(req.body.email);
    if (!email) return res.status(400).json({ message: 'Advisor email is required.' });
    const user = await User.findOne({ email, role: 'ta' }).select(ADVISOR_FIELDS);
    if (!user) return res.status(404).json({ message: 'No teaching assistant was found with that email.' });
    if (!!user.inAdvisingSystem === inAdvisingSystem) return res.status(409).json({ message: inAdvisingSystem ? user.fullName + ' is already an advisor.' : user.fullName + ' is not an advisor.' });
    if (inAdvisingSystem && !user.isActive) return res.status(400).json({ message: 'This account is deactivated. Ask an administrator to activate it first.' });
    if (!inAdvisingSystem) {
      const assigned = await Student.countDocuments({ advisor: user._id });
      if (assigned > 0) return res.status(409).json({ message: 'This advisor still has ' + assigned + ' assigned ' + (assigned === 1 ? 'student' : 'students') + '. Reassign them before removing the advisor.' });
    }
    user.inAdvisingSystem = inAdvisingSystem;
    await user.save();
    const action = inAdvisingSystem ? 'added to' : 'removed from';
    let emailSent = true;
    try {
      await (inAdvisingSystem ? mail.sendAddedToAdvisingEmail(user) : mail.sendRemovedFromAdvisingEmail(user));
    } catch (error) {
      emailSent = false;
      console.error('Advisor notification email failed:', error.message);
    }
    return res.json({ message: user.fullName + (inAdvisingSystem ? ' is now an advisor.' : ' is no longer an advisor. Their account and advising history are kept.') + (emailSent ? '' : ' The notification email could not be sent.'), advisor: publicAdvisor(user), emailSent });
  } catch (error) { next(error); }
}
const addAdvisor = (req, res, next) => changeMembership(req, res, next, true);
const removeAdvisor = (req, res, next) => changeMembership(req, res, next, false);

async function assignAdvisor(req, res, next) {
  const studentId = typeof req.body.studentId === 'string' ? req.body.studentId.trim() : '';
  const advisorEmail = emailValue(req.body.advisorEmail);
  if (!studentId || !advisorEmail) return res.status(400).json({ message: 'Student ID and advisor email are required.' });
  let session;
  try {
    session = await mongoose.startSession();
    let result, assignment;
    await session.withTransaction(async () => {
      const student = await Student.findOne({ studentId, studentType: 'Advising' }).session(session);
      if (!student) { result = { status: 404, message: 'No advising student was found with ID ' + studentId + '.' }; return; }
      const user = await User.findOne({ email: advisorEmail, role: 'ta', isActive: true }).session(session);
      if (!user) { result = { status: 404, message: 'No active teaching assistant was found for ' + advisorEmail + '.' }; return; }
      if (!user.inAdvisingSystem) { result = { status: 400, message: user.fullName + ' is not an advisor yet. Add them as an advisor before assigning students.' }; return; }
      const previous = student.advisor;
      const alreadyAssigned = String(previous) === String(user._id);
      const previousAdvisor = previous && !alreadyAssigned ? await User.findById(previous).select('fullName') : null;
      await setStudentAdvisor(student, user._id, session);
      assignment = { studentId: student._id, advisorId: user._id };
      const who = student.fullName + ' (' + student.studentId + ')';
      const message = alreadyAssigned ? who + ' is already assigned to ' + user.fullName + '.'
        : previous ? who + ' was reassigned from ' + (previousAdvisor?.fullName || 'their previous advisor') + ' to ' + user.fullName + '.'
        : who + ' is now assigned to ' + user.fullName + '.';
      result = { status: 200, message, changed: !alreadyAssigned, advisor: publicAdvisor(user) };
    });
    if (result.changed) await notifications.safeEmit('ADVISOR_ASSIGNED', assignment);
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
module.exports = { listAdvisors, findAdvisorByEmail, addAdvisor, removeAdvisor, assignAdvisor, getAssignedAdvisor };
