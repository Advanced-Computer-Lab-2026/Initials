const { randomInt } = require('node:crypto');
const CourseProject = require('../models/CourseProject');
const StudentSchedule = require('../models/StudentSchedule');
const Student = require('../models/Student');
const Notification = require('../models/Notification');

function requireCondition(condition, status, message) {
  if (!condition) throw Object.assign(new Error(message), { projectStatus: status });
}

const sameId = (first, second) => String(first) === String(second);
const placesLeft = (project, team) => project.teamSize - team.members.length;
const teamFor = (project, student) =>
  project.teams.find(team => team.members.some(member => sameId(member, student)));

async function enrolledStudents(offering) {
  const ids = await StudentSchedule.distinct('student', {
    status: 'Processed',
    'courses.courseOffering': offering,
  });
  return Student.find({ _id: { $in: ids }, isActive: true })
    .select('fullName studentId email').lean();
}

async function editProject(id, edit, { recruiting = false } = {}) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const project = await CourseProject.findById(id);
    requireCondition(project, 404, 'Project not found.');
    if (recruiting) {
      requireCondition(!project.finalizedAt && project.formationDeadline > new Date(),
        409, 'Team formation has ended.');
      project.$where = { finalizedAt: null, $expr: { $gt: ['$formationDeadline', '$$NOW'] } };
    }
    const result = await edit(project);
    if (!project.isModified()) return result;
    try {
      await project.save();
    } catch (error) {
      if (!['VersionError', 'DocumentNotFoundError'].includes(error.name)) throw error;
      continue;
    }
    if (project.pendingNotifications.length) {
      await deliverNotifications(project).catch(error => console.error('Project notification delivery failed', error));
    }
    return result;
  }
  requireCondition(false, 409, 'The project changed. Refresh and try again.');
}

function closePending(team, applicant) {
  for (const application of team.applications) {
    if (application.status === 'pending' && (!applicant || sameId(application.applicant, applicant))) {
      application.status = 'closed';
    }
  }
}

function assignRemainingStudents(project, studentIds) {
  const assigned = new Set(project.teams.flatMap(team => team.members.map(String)));
  const remaining = studentIds.filter(id => !assigned.has(String(id)));
  for (let index = remaining.length - 1; index > 0; index -= 1) {
    const next = randomInt(index + 1);
    [remaining[index], remaining[next]] = [remaining[next], remaining[index]];
  }

  let assignedCount = 0;
  for (const team of project.teams) {
    const newMembers = remaining.slice(assignedCount, assignedCount + placesLeft(project, team));
    team.members.push(...newMembers);
    team.randomlyAssignedMembers.push(...newMembers);
    assignedCount += newMembers.length;
    team.recruiting = false;
    closePending(team);
  }
  while (assignedCount < remaining.length) {
    const members = remaining.slice(assignedCount, assignedCount + project.teamSize);
    project.teams.push({
      members,
      randomlyAssignedMembers: members,
      recruiting: false,
    });
    assignedCount += project.teamSize;
  }
}

async function finalizeProject(id) {
  return editProject(id, async project => {
    if (project.finalizedAt || project.formationDeadline > new Date()) return;
    const students = await enrolledStudents(project.courseOffering);
    assignRemainingStudents(project, students.map(student => student._id));
    project.finalizedAt = new Date();
  });
}

async function deliverNotifications(project) {
  for (const event of project.pendingNotifications) {
    const key = { recipient: event.recipient, dedupeKey: 'course-project:' + (event.dedupeKey || event._id) };
    try {
      await Notification.updateOne(key, {
        $setOnInsert: {
          ...key,
          type: 'course-project',
          title: event.title,
          message: event.message,
          link: event.link,
        },
      }, { upsert: true });
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
    await CourseProject.updateOne({ _id: project._id }, {
      $pull: { pendingNotifications: { _id: event._id } },
    });
  }
}

function startProjectScheduler() {
  let running = false;
  async function run() {
    if (running) return;
    running = true;
    try {
      const due = CourseProject.find({ finalizedAt: null, formationDeadline: { $lte: new Date() } })
        .select('_id').lean().cursor();
      for await (const project of due) {
        await finalizeProject(project._id).catch(error => console.error('Project finalization failed', error));
      }
      await require('./projectEvaluations').processDueProjects();
      const undelivered = CourseProject.find({ 'pendingNotifications.0': { $exists: true } })
        .select('pendingNotifications').lean().cursor();
      for await (const project of undelivered) {
        await deliverNotifications(project).catch(error => console.error('Project notification retry failed', error));
      }
    } catch (error) {
      console.error('Project scheduler failed', error);
    } finally {
      running = false;
    }
  }

  void run();
  setInterval(run, 30_000).unref();
}

module.exports = {
  requireCondition, sameId, placesLeft, teamFor, enrolledStudents, editProject,
  closePending, finalizeProject, startProjectScheduler, deliverNotifications,
};
