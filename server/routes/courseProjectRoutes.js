const router = require('express').Router();
const { isObjectIdOrHexString, Types } = require('mongoose');
const CourseProject = require('../models/CourseProject');
const CourseOffering = require('../models/CourseOffering');
const Instructor = require('../models/Instructor');
const StudentSchedule = require('../models/StudentSchedule');
const Student = require('../models/Student');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');
const {
  requireCondition, sameId, placesLeft, teamFor, enrolledStudents, editProject,
  closePending, finalizeProject,
} = require('../services/courseProjects');

const studentOnly = authorizeRoles('student');
const instructorOnly = authorizeRoles('dr');

function handler(action) {
  return async (req, res, next) => {
    try {
      await action(req, res);
    } catch (error) {
      if (!error.projectStatus) return next(error);
      return res.status(error.projectStatus).json({ message: error.message });
    }
  };
}

function objectId(value) {
  requireCondition(isObjectIdOrHexString(value), 400, 'Invalid identifier.');
  return new Types.ObjectId(value);
}

function projectSummary(project) {
  return {
    id: project._id,
    courseOffering: project.courseOffering,
    title: project.title,
    teamSize: project.teamSize,
    formationDeadline: project.formationDeadline,
    finalizedAt: project.finalizedAt,
    recruiting: !project.finalizedAt && project.formationDeadline > new Date(),
  };
}

function studentInfo(student, showEmail = false) {
  if (!student) return null;
  const { _id: id, fullName, studentId, email } = student;
  return { id, fullName, studentId, ...(showEmail && { email }) };
}

async function assignedOfferings(user) {
  const instructor = await Instructor.findOne({ email: user.email, staffType: 'dr' }).select('_id').lean();
  if (!instructor) return [];
  return CourseOffering.distinct('_id', { instructors: instructor._id });
}

async function requireEnrollment(project, user) {
  const enrolled = await StudentSchedule.exists({
    student: user._id,
    status: 'Processed',
    'courses.courseOffering': project.courseOffering,
  });
  requireCondition(enrolled, 403, 'You must be enrolled in this course offering.');
}

function canRecruit(project, team) {
  return team.recruiting && placesLeft(project, team) > 0;
}

function ownedTeam(project, id, user) {
  const team = project.teams.id(id);
  requireCondition(team, 404, 'Team not found.');
  requireCondition(sameId(team.owner, user._id), 403, 'Only the team owner can do this.');
  return team;
}

function notify(project, recipient, title, message) {
  project.pendingNotifications.push({ recipient, title, message });
}

router.use(protect);

router.post('/', instructorOnly, handler(async (req, res) => {
  const { courseOfferingId, title, teamSize, formationDeadline } = req.body ?? {};
  const offering = objectId(courseOfferingId);
  requireCondition(typeof title === 'string' && title.trim() && title.trim().length <= 120,
    400, 'Enter a project title of up to 120 characters.');
  requireCondition(Number.isSafeInteger(teamSize) && teamSize >= 1, 400, 'Enter a positive whole team size.');
  const deadline = new Date(formationDeadline);
  requireCondition(typeof formationDeadline === 'string' && /(?:Z|[+-]\d{2}:\d{2})$/i.test(formationDeadline)
    && deadline > new Date(), 400, 'Enter a future formation deadline with a time zone.');
  const offerings = await assignedOfferings(req.user);
  requireCondition(offerings.some(id => sameId(id, offering)), 403, 'You must teach this course offering.');
  const project = await CourseProject.create({
    courseOffering: offering, title, teamSize, formationDeadline: deadline, createdBy: req.user._id,
  });
  res.status(201).json({ project: projectSummary(project) });
}));

router.get('/', authorizeRoles('dr', 'student'), handler(async (req, res) => {
  const offerings = req.user.role === 'dr'
    ? await assignedOfferings(req.user)
    : await StudentSchedule.distinct('courses.courseOffering', {
      student: req.user._id, status: 'Processed',
    });
  const selected = req.query.courseOfferingId === undefined ? null : objectId(req.query.courseOfferingId);
  const projects = await CourseProject.find({
    courseOffering: { $in: selected ? offerings.filter(id => sameId(id, selected)) : offerings },
  }).select('-teams -pendingNotifications')
    .populate({
      path: 'courseOffering', select: 'course term',
      populate: [{ path: 'course', select: 'courseCode name' }, { path: 'term', select: 'season academicYear' }],
    }).sort({ formationDeadline: -1 }).lean();
  res.json({ projects: projects.map(projectSummary) });
}));

router.get('/:projectId', studentOnly, handler(async (req, res) => {
  const id = objectId(req.params.projectId);
  let project = await CourseProject.findById(id).lean();
  requireCondition(project, 404, 'Project not found.');
  await requireEnrollment(project, req.user);
  if (!project.finalizedAt && project.formationDeadline <= new Date()) {
    await finalizeProject(id);
    project = await CourseProject.findById(id).lean();
  }
  const summary = projectSummary(project);
  const roster = summary.recruiting ? await enrolledStudents(project.courseOffering) : [];
  const identityIds = project.teams.flatMap(team => [
    ...team.members, ...team.applications.map(application => application.applicant),
  ]);
  const identities = await Student.find({ _id: { $in: identityIds } }).select('fullName studentId email').lean();
  const identity = new Map(identities.map(student => [String(student._id), student]));
  const enrolledIds = new Set(roster.map(student => String(student._id)));
  const own = teamFor(project, req.user._id);
  const assigned = new Set(project.teams.flatMap(team => team.members.map(String)));
  const teamView = (team, showEmails) => ({
    id: team._id,
    ownerId: team.owner,
    members: team.members.map(member => studentInfo(identity.get(String(member)), showEmails)),
    placesLeft: placesLeft(project, team),
    status: !placesLeft(project, team) ? 'full' : summary.recruiting && team.recruiting ? 'open' : 'closed',
  });
  const offers = summary.recruiting && !own
    ? project.teams.filter(team => canRecruit(project, team))
      .map(team => ({
        ...teamView(team, false),
        canApply: !team.applications.some(application => sameId(application.applicant, req.user._id)),
      }))
    : [];
  const myApplications = project.teams.flatMap(team => team.applications
    .filter(application => sameId(application.applicant, req.user._id))
    .map(application => ({ id: application._id, teamId: team._id, status: application.status })));

  res.json({
    project: summary,
    offers,
    myTeam: own ? teamView(own, true) : null,
    myApplications,
    incomingApplications: own && sameId(own.owner, req.user._id)
      ? own.applications.map(application => ({
        id: application._id,
        status: application.status,
        applicant: studentInfo(identity.get(String(application.applicant))),
        canDecide: summary.recruiting && canRecruit(project, own) && application.status === 'pending'
          && enrolledIds.has(String(application.applicant)),
      }))
      : [],
    availableTeammates: own ? [] : roster.filter(student =>
      !sameId(student._id, req.user._id) && !assigned.has(String(student._id))).map(student => studentInfo(student)),
    myEmail: req.user.email,
  });
}));

router.post('/:projectId/teams', studentOnly, handler(async (req, res) => {
  const { teammateIds = [] } = req.body ?? {};
  requireCondition(Array.isArray(teammateIds), 400, 'Provide a list of teammate IDs.');
  const members = [req.user._id, ...teammateIds.map(objectId)];
  requireCondition(new Set(members.map(String)).size === members.length, 400, 'Each teammate can be added once.');
  const teamId = await editProject(objectId(req.params.projectId), async project => {
    requireCondition(members.length <= project.teamSize, 400, 'The roster exceeds the project team size.');
    const enrolled = new Set((await enrolledStudents(project.courseOffering)).map(student => String(student._id)));
    requireCondition(enrolled.has(String(req.user._id)), 403, 'You must be enrolled in this course offering.');
    for (const member of members) {
      requireCondition(enrolled.has(String(member)), 400, 'Every teammate must be enrolled in this course offering.');
      requireCondition(!teamFor(project, member), 409, 'A selected teammate already belongs to a project team.');
      for (const team of project.teams) closePending(team, member);
    }
    const team = project.teams.create({
      owner: req.user._id, members, recruiting: members.length < project.teamSize,
    });
    project.teams.push(team);
    return team._id;
  }, { recruiting: true });
  res.status(201).json({ teamId });
}));

router.post('/:projectId/teams/:teamId/applications', studentOnly, handler(async (req, res) => {
  const teamId = objectId(req.params.teamId);
  const applicationId = await editProject(objectId(req.params.projectId), async project => {
    await requireEnrollment(project, req.user);
    const team = project.teams.id(teamId);
    requireCondition(team && canRecruit(project, team), 409, 'This offer is closed.');
    requireCondition(!teamFor(project, req.user._id), 409, 'You already belong to a project team.');
    requireCondition(!team.applications.some(application => sameId(application.applicant, req.user._id)),
      409, 'You already applied to this team.');
    const application = team.applications.create({ applicant: req.user._id });
    team.applications.push(application);
    notify(project, team.owner, 'New team application', req.user.fullName + ' applied to your team for ' + project.title + '.');
    return application._id;
  }, { recruiting: true });
  res.status(201).json({ applicationId, status: 'pending' });
}));

router.patch('/:projectId/teams/:teamId/applications/:applicationId', studentOnly, handler(async (req, res) => {
  const teamId = objectId(req.params.teamId);
  const applicationId = objectId(req.params.applicationId);
  const status = req.body?.status;
  requireCondition(status === 'accepted' || status === 'rejected', 400, 'Choose accepted or rejected.');
  await editProject(objectId(req.params.projectId), async project => {
    await requireEnrollment(project, req.user);
    const team = ownedTeam(project, teamId, req.user);
    const application = team.applications.id(applicationId);
    requireCondition(application, 404, 'Application not found.');
    if (application.status === status) return;
    requireCondition(canRecruit(project, team) && application.status === 'pending',
      409, 'This application is no longer open.');
    application.status = status;
    if (status === 'accepted') {
      const enrolled = await enrolledStudents(project.courseOffering);
      requireCondition(enrolled.some(student => sameId(student._id, application.applicant)),
        409, 'The applicant is no longer enrolled.');
      requireCondition(!teamFor(project, application.applicant), 409, 'The applicant has already joined a team.');
      team.members.push(application.applicant);
      for (const otherTeam of project.teams) closePending(otherTeam, application.applicant);
      if (!placesLeft(project, team)) {
        team.recruiting = false;
        closePending(team);
      }
    }
    notify(project, application.applicant, 'Team application ' + status,
      'Your application for ' + project.title + ' was ' + status + '.');
  }, { recruiting: true });
  res.json({ status });
}));

router.patch('/:projectId/teams/:teamId/close', studentOnly, handler(async (req, res) => {
  const teamId = objectId(req.params.teamId);
  await editProject(objectId(req.params.projectId), async project => {
    await requireEnrollment(project, req.user);
    const team = ownedTeam(project, teamId, req.user);
    team.recruiting = false;
    closePending(team);
  }, { recruiting: true });
  res.json({ recruiting: false });
}));

module.exports = router;
