const mongoose = require('mongoose');
const Course = require('../models/Course');
const CourseOffering = require('../models/CourseOffering');
const { Slot } = require('../models/Slot');
const Student = require('../models/Student');
const StudentSchedule = require('../models/StudentSchedule');
const User = require('../models/User');
const SlotChangeRequest = require('../models/SlotChangeRequest');

const STATUSES = ['Pending', 'Approved', 'Rejected', 'Withdrawn', 'Cancelled'];
const SLOT_FIELDS = 'type groupNumber day startTime endTime room capacity assignedCount';

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function studentScope(req, extra = {}) {
  const scope = { studentType: 'Advising', ...extra };
  // Apply the advisor boundary last so request filters cannot widen a TA's access.
  if (req.user.role === 'ta') scope.advisor = req.user._id;
  return scope;
}

function parseDateFilter(value, endOfDay = false) {
  if (!value) return { date: null };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return { error: 'Dates must use YYYY-MM-DD format' };
  const date = new Date(`${value}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    return { error: 'Enter a valid submission date' };
  }
  return { date };
}

function publicSlot(slot) {
  if (!slot) return null;
  return {
    id: String(slot._id),
    type: slot.type,
    groupNumber: slot.groupNumber,
    day: slot.day,
    startTime: slot.startTime,
    endTime: slot.endTime,
    room: slot.room,
    capacity: slot.capacity,
    assignedCount: slot.assignedCount,
    remainingSeats: Math.max(0, (slot.capacity || 0) - (slot.assignedCount || 0)),
  };
}

function publicRequest(request) {
  const student = request.student;
  const advisor = student?.advisor;
  const course = request.courseOffering?.course;
  return {
    id: String(request._id),
    student: student ? {
      id: String(student._id),
      studentId: student.studentId,
      fullName: student.fullName,
      email: student.email,
      advisor: advisor ? {
        id: String(advisor._id),
        fullName: advisor.fullName,
        email: advisor.email,
      } : null,
    } : null,
    course: course ? {
      id: String(course._id),
      courseCode: course.courseCode,
      name: course.name,
    } : null,
    term: request.term ? {
      id: String(request.term._id),
      season: request.term.season,
      academicYear: request.term.academicYear,
    } : null,
    componentType: request.componentType || request.originalSlot?.type,
    currentSlot: publicSlot(request.currentSlot || request.originalSlot),
    preferenceNote: request.preferenceNote || '',
    status: request.status,
    responseNote: request.responseNote || '',
    replacementSlot: publicSlot(request.approvedSlot || request.replacementSlot),
    submittedAt: request.createdAt,
  };
}

async function getStaffFilterOptions(req, res) {
  try {
    const studentIds = await Student.distinct('_id', studentScope(req));
    const [advisorIds, offeringIds] = await Promise.all([
      Student.distinct('advisor', { _id: { $in: studentIds }, advisor: { $ne: null } }),
      SlotChangeRequest.distinct('courseOffering', { student: { $in: studentIds } }),
    ]);
    const [advisors, offerings] = await Promise.all([
      User.find({ _id: { $in: advisorIds }, role: 'ta' }).select('fullName email').sort({ fullName: 1 }).lean(),
      CourseOffering.find({ _id: { $in: offeringIds } }).populate('course', 'courseCode name').lean(),
    ]);
    const courses = [...new Map(
      offerings.filter((offering) => offering.course).map((offering) => [String(offering.course._id), offering.course]),
    ).values()].sort((first, second) => first.courseCode.localeCompare(second.courseCode));

    return res.json({
      statuses: STATUSES,
      advisors: advisors.map((advisor) => ({ id: String(advisor._id), fullName: advisor.fullName, email: advisor.email })),
      courses: courses.map((course) => ({ id: String(course._id), courseCode: course.courseCode, name: course.name })),
    });
  } catch (_error) {
    return res.status(500).json({ message: 'Could not load slot-change request filters' });
  }
}

async function listStaffSlotChangeRequests(req, res) {
  const { search = '', status = '', advisorId = '', courseId = '', submittedFrom = '', submittedTo = '' } = req.query;
  if ([search, status, advisorId, courseId, submittedFrom, submittedTo].some((value) => typeof value !== 'string')) {
    return res.status(400).json({ message: 'Search and filter values must be text' });
  }
  if (status && !STATUSES.includes(status)) return res.status(400).json({ message: 'Invalid request status' });
  if (advisorId && !mongoose.isObjectIdOrHexString(advisorId)) return res.status(400).json({ message: 'Invalid advisor filter' });
  if (courseId && !mongoose.isObjectIdOrHexString(courseId)) return res.status(400).json({ message: 'Invalid course filter' });

  const from = parseDateFilter(submittedFrom);
  const to = parseDateFilter(submittedTo, true);
  if (from.error || to.error) return res.status(400).json({ message: from.error || to.error });
  if (from.date && to.date && from.date > to.date) {
    return res.status(400).json({ message: 'The start date must be on or before the end date' });
  }

  try {
    const scopedStudents = await Student.distinct('_id', studentScope(req, advisorId ? { advisor: advisorId } : {}));
    const filter = { student: { $in: scopedStudents } };

    if (status) filter.status = status;
    if (courseId) {
      const offeringIds = await CourseOffering.distinct('_id', { course: courseId });
      filter.courseOffering = { $in: offeringIds };
    }
    if (from.date || to.date) {
      filter.createdAt = {
        ...(from.date ? { $gte: from.date } : {}),
        ...(to.date ? { $lte: to.date } : {}),
      };
    }

    if (search.trim()) {
      const pattern = new RegExp(escapeRegex(search.trim()), 'i');
      const matchingStudents = await Student.distinct('_id', studentScope(req, {
        ...(advisorId ? { advisor: advisorId } : {}),
        $or: [{ studentId: pattern }, { fullName: pattern }, { email: pattern }],
      }));
      const matchingCourses = await Course.find({ courseCode: pattern }).select('_id').lean();
      const matchingOfferings = matchingCourses.length
        ? await CourseOffering.distinct('_id', { course: { $in: matchingCourses.map((course) => course._id) } })
        : [];
      const alternatives = [];
      if (matchingStudents.length) alternatives.push({ student: { $in: matchingStudents } });
      if (matchingOfferings.length) alternatives.push({ courseOffering: { $in: matchingOfferings } });
      if (alternatives.length) filter.$or = alternatives;
      else filter._id = { $in: [] };
    }

    const requests = await SlotChangeRequest.find(filter)
      .populate({ path: 'student', select: 'studentId fullName email advisor', populate: { path: 'advisor', select: 'fullName email' } })
      .populate({ path: 'courseOffering', populate: { path: 'course', select: 'courseCode name' } })
      .populate('term', 'academicYear season')
      .populate('originalSlot', SLOT_FIELDS)
      .populate('approvedSlot', SLOT_FIELDS)
      .populate('currentSlot', SLOT_FIELDS)
      .sort({ createdAt: -1, _id: -1 })
      .lean();

    return res.json({ requests: requests.map(publicRequest), total: requests.length });
  } catch (_error) {
    return res.status(500).json({ message: 'Could not load slot-change requests' });
  }
}

function overlaps(first, second) {
  return first.day === second.day && first.startTime < second.endTime && second.startTime < first.endTime;
}

async function getStaffSlotChangeRequest(req, res) {
  if (!mongoose.isObjectIdOrHexString(req.params.requestId)) {
    return res.status(400).json({ message: 'Invalid slot-change request id' });
  }

  try {
    const request = await SlotChangeRequest.findById(req.params.requestId)
      .populate({ path: 'student', select: 'studentId fullName email advisor', populate: { path: 'advisor', select: 'fullName email' } })
      .populate({ path: 'courseOffering', populate: [{ path: 'course', select: 'courseCode name' }, { path: 'slots', select: SLOT_FIELDS }] })
      .populate('term', 'academicYear season')
      .populate('originalSlot', SLOT_FIELDS)
      .populate('approvedSlot', SLOT_FIELDS)
      .populate('currentSlot', SLOT_FIELDS)
      .populate('replacementSlot', SLOT_FIELDS)
      .lean();

    if (request) {
      request.currentSlot ||= request.originalSlot;
      request.componentType ||= request.currentSlot?.type;
    }
    if (!request?.student || !request.courseOffering || !request.currentSlot) {
      return res.status(404).json({ message: 'Slot-change request not found' });
    }
    if (req.user.role === 'ta' && String(request.student.advisor?._id || request.student.advisor) !== String(req.user._id)) {
      return res.status(404).json({ message: 'Slot-change request not found' });
    }

    const schedule = await StudentSchedule.findOne({ student: request.student._id, term: request.term?._id })
      .populate({ path: 'courses.courseOffering', populate: { path: 'course', select: 'courseCode name' } })
      .populate('courses.lectureSlots', SLOT_FIELDS)
      .populate('courses.tutorialSlots', SLOT_FIELDS)
      .populate('courses.labSlots', SLOT_FIELDS)
      .lean();

    const scheduledSlots = [];
    if (schedule) {
      for (const assignment of schedule.courses) {
        const course = assignment.courseOffering?.course;
        for (const slot of [...(assignment.lectureSlots || []), ...(assignment.tutorialSlots || []), ...(assignment.labSlots || [])]) {
          if (slot) scheduledSlots.push({ ...slot, courseCode: course?.courseCode || 'Course', courseName: course?.name || '' });
        }
      }
    }

    const alternatives = (request.courseOffering.slots || [])
      .filter((slot) => slot && slot.type === request.componentType && String(slot._id) !== String(request.currentSlot._id))
      .map((slot) => {
        const conflicts = scheduledSlots
          .filter((scheduled) => String(scheduled._id) !== String(request.currentSlot._id) && overlaps(slot, scheduled))
          .map((scheduled) => ({
            courseCode: scheduled.courseCode,
            courseName: scheduled.courseName,
            type: scheduled.type,
            groupNumber: scheduled.groupNumber,
            day: scheduled.day,
            startTime: scheduled.startTime,
            endTime: scheduled.endTime,
            room: scheduled.room,
          }));
        const remainingSeats = Math.max(0, (slot.capacity || 0) - (slot.assignedCount || 0));
        return {
          ...publicSlot(slot),
          conflicts,
          hasTimetableClash: conflicts.length > 0,
          isAvailable: Boolean(schedule) && remainingSeats > 0 && conflicts.length === 0,
        };
      })
      .sort((first, second) => first.groupNumber - second.groupNumber || first.day.localeCompare(second.day) || first.startTime.localeCompare(second.startTime));

    return res.json({
      request: publicRequest(request),
      comparison: {
        scheduleAvailable: Boolean(schedule),
        alternatives,
      },
    });
  } catch (_error) {
    return res.status(500).json({ message: 'Could not load request details and slot alternatives' });
  }
}

module.exports = { getStaffFilterOptions, getStaffSlotChangeRequest, listStaffSlotChangeRequests };
