const mongoose = require('mongoose');
const SlotChangeRequest = require('../models/SlotChangeRequest');
const StudentSchedule = require('../models/StudentSchedule');
const Term = require('../models/Term');
const { getLatestActions } = require('../services/studentWorkflow');
const { getWorkflowState } = require('../services/workflowStatus');

const COMPONENT_SLOTS = {
  lecture: 'lectureSlots',
  tutorial: 'tutorialSlots',
  lab: 'labSlots',
};

function requireAdvisingStudent(req, res) {
  if (req.user?.role !== 'student' || req.user.studentType !== 'Advising') {
    res.status(403).json({ message: 'Only advising students can access slot-change requests' });
    return false;
  }
  return true;
}

async function getMySlotChangeRequests(req, res) {
  if (!requireAdvisingStudent(req, res)) return;

  try {
    const requests = await SlotChangeRequest.find({ student: req.user._id })
      .populate({ path: 'courseOffering', populate: { path: 'course', select: 'courseCode name' } })
      .populate('term', 'name academicYear season')
      .populate('currentSlot', 'type groupNumber day startTime endTime room')
      .populate('replacementSlot', 'type groupNumber day startTime endTime room')
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json({ requests });
  } catch (_error) {
    return res.status(500).json({ message: 'Could not load your slot-change requests' });
  }
}

async function createMySlotChangeRequest(req, res) {
  if (!requireAdvisingStudent(req, res)) return;

  const { termId, courseOfferingId, componentType, currentSlotId } = req.body || {};
  const preferenceNote = req.body?.preferenceNote;

  if (![termId, courseOfferingId, currentSlotId].every(mongoose.isObjectIdOrHexString)) {
    return res.status(400).json({ message: 'Select a valid term, course and current slot' });
  }
  if (!Object.hasOwn(COMPONENT_SLOTS, componentType)) {
    return res.status(400).json({ message: 'Component type must be lecture, tutorial or lab' });
  }
  if (preferenceNote !== undefined && typeof preferenceNote !== 'string') {
    return res.status(400).json({ message: 'Preference note must be text' });
  }
  if (typeof preferenceNote === 'string' && preferenceNote.trim().length > 500) {
    return res.status(400).json({ message: 'Preference note must be 500 characters or fewer' });
  }

  try {
    const term = await Term.findById(termId).select('advisingDeadline');
    if (!term) return res.status(404).json({ message: 'Academic term not found' });
    if (term.advisingDeadline <= new Date()) {
      return res.status(409).json({ message: 'The advising deadline has passed; slot-change requests are closed' });
    }

    const latestAction = (await getLatestActions([req.user._id])).get(String(req.user._id));
    const workflowStatus = getWorkflowState('Advising', latestAction?.action).status;
    if (workflowStatus !== 'Ready for Student Review') {
      return res.status(409).json({ message: 'A slot-change request is available only while your schedule is Ready for Student Review' });
    }

    const schedule = await StudentSchedule.findOne({ student: req.user._id, term: termId });
    if (!schedule) {
      return res.status(409).json({ message: 'There is no review-ready schedule for this term' });
    }

    const assignment = schedule.courses.find(
      (course) => String(course.courseOffering) === String(courseOfferingId),
    );
    const assignedSlots = assignment?.[COMPONENT_SLOTS[componentType]] || [];
    if (!assignedSlots.some((slotId) => String(slotId) === String(currentSlotId))) {
      return res.status(409).json({ message: 'The selected slot is not assigned to your current schedule' });
    }

    const request = await SlotChangeRequest.create({
      student: req.user._id,
      term: termId,
      courseOffering: courseOfferingId,
      componentType,
      currentSlot: currentSlotId,
      preferenceNote: preferenceNote?.trim() || '',
      status: 'Pending',
    });
    const populatedRequest = await SlotChangeRequest.findById(request._id)
      .populate({ path: 'courseOffering', populate: { path: 'course', select: 'courseCode name' } })
      .populate('term', 'name academicYear season')
      .populate('currentSlot', 'type groupNumber day startTime endTime room')
      .lean();

    return res.status(201).json({
      request: populatedRequest,
      message: 'Slot-change request submitted for your advisor to review',
    });
  } catch (_error) {
    return res.status(500).json({ message: 'Could not submit the slot-change request' });
  }
}

async function withdrawMySlotChangeRequest(req, res) {
  if (!requireAdvisingStudent(req, res)) return;

  const { requestId } = req.params;
  if (!mongoose.isObjectIdOrHexString(requestId)) {
    return res.status(400).json({ message: 'Invalid slot-change request id' });
  }

  try {
    const request = await SlotChangeRequest.findOne({ _id: requestId, student: req.user._id });
    if (!request) {
      return res.status(404).json({ message: 'Slot-change request not found' });
    }
    if (request.status !== 'Pending') {
      return res.status(409).json({ message: 'Only pending slot-change requests can be withdrawn' });
    }

    // Include Pending in the update filter so a concurrent advisor decision wins safely.
    const withdrawn = await SlotChangeRequest.findOneAndUpdate(
      { _id: request._id, student: req.user._id, status: 'Pending' },
      { $set: { status: 'Withdrawn' } },
      { new: true, runValidators: true },
    );
    if (!withdrawn) {
      return res.status(409).json({ message: 'This request is no longer pending and cannot be withdrawn' });
    }

    return res.status(200).json({ request: withdrawn, message: 'Slot-change request withdrawn' });
  } catch (_error) {
    return res.status(500).json({ message: 'Could not withdraw the slot-change request' });
  }
}

module.exports = { createMySlotChangeRequest, getMySlotChangeRequests, withdrawMySlotChangeRequest };
