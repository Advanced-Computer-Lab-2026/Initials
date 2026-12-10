const router = require('express').Router();
const { isObjectIdOrHexString, Types } = require('mongoose');
const CourseProject = require('../models/CourseProject');
const CourseOffering = require('../models/CourseOffering');
const Instructor = require('../models/Instructor');
const Term = require('../models/Term');
const StudentSchedule = require('../models/StudentSchedule');
const Student = require('../models/Student');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');
const {
  requireCondition, sameId, placesLeft, teamFor, enrolledStudents, editProject,
  closePending, finalizeProject,
} = require('../services/courseProjects');

const studentOnly = authorizeRoles('student');
const instructorOnly = authorizeRoles('dr');
const evaluations = require('../services/projectEvaluations');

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
    evaluationStart: project.evaluationStart,
    evaluationEnd: project.evaluationEnd,
    finalizedAt: project.finalizedAt,
    recruiting: !project.finalizedAt && project.formationDeadline > new Date(),
  };
}

function studentInfo(student, showEmail = false, randomlyAssigned = false) {
  if (!student) return null;
  const { _id: id, fullName, studentId, email } = student;
  return { id, fullName, studentId, ...(showEmail && { email, randomlyAssigned }) };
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

function blocksApplication(application) {
  return application && !['closed', 'withdrawn'].includes(application.status);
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

const projectEvaluationRoles = authorizeRoles('student', 'ta', 'dr');
router.get('/evaluations', projectEvaluationRoles, handler(async (req, res) => {
  res.json({ projects: await evaluations.list(req.user) });
}));
router.get('/:projectId/evaluation', projectEvaluationRoles, handler(async (req, res) => {
  const attendees = typeof req.query.attendees === 'string' && req.query.attendees ? req.query.attendees.split(',') : [];
  res.json(await evaluations.view(req.params.projectId, req.user, attendees, req.query.team));
}));
router.post('/:projectId/evaluation/slots', authorizeRoles('ta'), handler(async (req, res) => {
  res.status(201).json(await evaluations.publish(req.params.projectId, req.user, req.body));
}));
router.post('/:projectId/evaluation/reminders', authorizeRoles('ta'), handler(async (req, res) => {
  res.json(await evaluations.remindTeams(req.params.projectId, req.user));
}));
for (const [method, action] of [['post', 'book'], ['patch', 'move'], ['delete', 'cancel']]) {
  router[method]('/:projectId/evaluation/booking', authorizeRoles('student', 'ta'), handler(async (req, res) => {
    res.json(await evaluations.setBooking(req.params.projectId, req.user, action, req.body));
  }));
}

function evaluationFields({ evaluationStart, evaluationEnd }, formationDeadline) {
  const start = new Date(evaluationStart);
  const end = new Date(evaluationEnd);
  requireCondition([evaluationStart, evaluationEnd].every(value =>
    typeof value === 'string' && /(?:Z|[+-]\d{2}:\d{2})$/i.test(value))
    && formationDeadline < start && start > new Date() && start < end, 400,
  'Evaluation dates must be in order, and evaluations must start in the future after team formation ends.');
  return { evaluationStart: start, evaluationEnd: end };
}

function projectFields({ title, teamSize, formationDeadline, evaluationStart, evaluationEnd }) {
  requireCondition(typeof title === 'string' && title.trim() && title.trim().length <= 120,
    400, 'Enter a project title of up to 120 characters.');
  requireCondition(Number.isSafeInteger(teamSize) && teamSize >= 1, 400, 'Enter a positive whole team size.');
  const deadline = new Date(formationDeadline);
  requireCondition(typeof formationDeadline === 'string' && /(?:Z|[+-]\d{2}:\d{2})$/i.test(formationDeadline)
    && deadline > new Date(), 400, 'Enter a future formation deadline with a time zone.');
  const fields = { title: title.trim(), teamSize, formationDeadline: deadline };
  if (evaluationStart !== undefined || evaluationEnd !== undefined) {
    Object.assign(fields, evaluationFields({ evaluationStart, evaluationEnd }, deadline));
  }
  return fields;
}

async function requireCurrentTeachingOffering(user, offering, deadline) {
  const offerings = await assignedOfferings(user);
  requireCondition(offerings.some(id => sameId(id, offering)), 403, 'You must teach this course offering.');
  const currentTerm = await Term.findOne({ isCurrent: true }).select('termStart termEnd').lean();
  requireCondition(currentTerm && await CourseOffering.exists({ _id: offering, term: currentTerm._id }),
    409, 'Projects can only be changed for the current semester.');
  requireCondition(currentTerm.termStart <= deadline && deadline <= currentTerm.termEnd,
    400, 'Choose a deadline between the semester start and end.');
}

router.put('/:projectId/evaluation-period', instructorOnly, handler(async (req, res) => {
  const id = objectId(req.params.projectId);
  const existing = await CourseProject.findById(id).select('courseOffering formationDeadline').lean();
  requireCondition(existing, 404, 'Project not found.');
  await requireCurrentTeachingOffering(req.user, existing.courseOffering, existing.formationDeadline);
  const project = await editProject(id, current => {
    requireCondition(!current.evaluationStart, 409, 'This project already has an evaluation period.');
    current.set(evaluationFields(req.body ?? {}, current.formationDeadline));
    return projectSummary(current);
  });
  res.json({ project });
}));

router.post('/', instructorOnly, handler(async (req, res) => {
  const offering = objectId(req.body?.courseOfferingId);
  const fields = projectFields(req.body);
  await requireCurrentTeachingOffering(req.user, offering, fields.formationDeadline);
  const duplicateMessage = 'This course offering already has a project.';
  requireCondition(!await CourseProject.exists({ courseOffering: offering }), 409, duplicateMessage);
  requireCondition(fields.evaluationStart, 400, 'Enter the evaluation start and end times.');
  await CourseProject.init();
  let project;
  try {
    project = await CourseProject.create({
      courseOffering: offering, ...fields, createdBy: req.user._id,
    });
  } catch (error) {
    if (error.code !== 11000 || !error.keyPattern?.courseOffering) throw error;
    requireCondition(false, 409, duplicateMessage);
  }
  res.status(201).json({ project: projectSummary(project) });
}));

router.patch('/:projectId', instructorOnly, handler(async (req, res) => {
  const fields = projectFields(req.body ?? {});
  const id = objectId(req.params.projectId);
  const existing = await CourseProject.findById(id).select('courseOffering').lean();
  requireCondition(existing, 404, 'Project not found.');
  await requireCurrentTeachingOffering(req.user, existing.courseOffering, fields.formationDeadline);
  const project = await editProject(id, current => {
    requireCondition(!current.evaluationStart || fields.evaluationStart, 400, 'Enter the evaluation start and end times.');
    requireCondition(current.teams.every(team => team.members.length <= fields.teamSize),
      409, 'The team size cannot be smaller than an existing team.');
    current.set(fields);
    for (const team of current.teams) {
      if (placesLeft(current, team) === 0) {
        team.recruiting = false;
        closePending(team);
      }
    }
    return projectSummary(current);
  }, { recruiting: true });
  res.json({ project });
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
    members: team.members.map(member => studentInfo(identity.get(String(member)), showEmails,
      team.randomlyAssignedMembers?.some(id => sameId(id, member)))),
    placesLeft: placesLeft(project, team),
    status: !placesLeft(project, team) ? 'full' : summary.recruiting && team.recruiting ? 'open' : 'closed',
  });
  const offers = summary.recruiting && !own
    ? project.teams.filter(team => canRecruit(project, team))
      .map(team => ({
        ...teamView(team, false),
        canApply: !team.applications.some(application =>
          sameId(application.applicant, req.user._id) && blocksApplication(application)),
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
    classmates: own ? [] : roster.filter(student => !sameId(student._id, req.user._id))
      .map(student => ({ ...studentInfo(student), alreadyOnTeam: assigned.has(String(student._id)) })),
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
    const enrolled = new Map((await enrolledStudents(project.courseOffering)).map(student => [String(student._id), student]));
    requireCondition(enrolled.has(String(req.user._id)), 403, 'You must be enrolled in this course offering.');
    for (const member of members) {
      requireCondition(enrolled.has(String(member)), 400, 'Every teammate must be enrolled in this course offering.');
      requireCondition(!teamFor(project, member), 409, sameId(member, req.user._id)
        ? 'You already belong to a team for this project.'
        : enrolled.get(String(member)).fullName + ' is already in a team for this project.');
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
    const existing = team.applications.findLast(application => sameId(application.applicant, req.user._id)
      && application.status !== 'withdrawn');
    requireCondition(!blocksApplication(existing), 409, 'You already applied to this team.');
    const application = existing || team.applications.create({ applicant: req.user._id });
    if (existing) application.status = 'pending';
    else team.applications.push(application);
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

router.patch('/:projectId/teams/:teamId/applications/:applicationId/withdraw', studentOnly, handler(async (req, res) => {
  const teamId = objectId(req.params.teamId);
  const applicationId = objectId(req.params.applicationId);
  await editProject(objectId(req.params.projectId), async project => {
    await requireEnrollment(project, req.user);
    const application = project.teams.id(teamId)?.applications.id(applicationId);
    requireCondition(application && sameId(application.applicant, req.user._id), 404, 'Application not found.');
    if (application.status === 'withdrawn') return;
    requireCondition(application.status === 'pending', 409, 'Only pending applications can be withdrawn.');
    application.status = 'withdrawn';
  }, { recruiting: true });
  res.json({ status: 'withdrawn' });
}));

router.patch('/:projectId/teams/:teamId/close', studentOnly, handler(async (req, res) => {
  const teamId = objectId(req.params.teamId);
  await editProject(objectId(req.params.projectId), async project => {
    await requireEnrollment(project, req.user);
    const team = ownedTeam(project, teamId, req.user);
    team.recruiting = false;
  }, { recruiting: true });
  res.json({ recruiting: false });
}));

router.patch('/:projectId/teams/:teamId/reopen', studentOnly, handler(async (req, res) => {
  const teamId = objectId(req.params.teamId);
  await editProject(objectId(req.params.projectId), async project => {
    await requireEnrollment(project, req.user);
    const team = ownedTeam(project, teamId, req.user);
    requireCondition(placesLeft(project, team) > 0, 409, 'This team is full.');
    team.recruiting = true;
  }, { recruiting: true });
  res.json({ recruiting: true });
}));

router.delete('/:projectId/teams/:teamId/membership', studentOnly, handler(async (req, res) => {
  const teamId = objectId(req.params.teamId);
  await editProject(objectId(req.params.projectId), async project => {
    await requireEnrollment(project, req.user);
    const team = project.teams.id(teamId);
    requireCondition(team && sameId(teamFor(project, req.user._id)?._id, teamId),
      404, 'You are not a member of this team.');

    team.members = team.members.filter(member => !sameId(member, req.user._id));
    if (!team.members.length) {
      team.deleteOne();
      return;
    }
    if (sameId(team.owner, req.user._id)) team.owner = team.members[0];
    const application = team.applications.find(item => sameId(item.applicant, req.user._id) && item.status === 'accepted');
    if (application) application.status = 'closed';
  }, { recruiting: true });
  res.status(204).end();
}));

module.exports = router;
