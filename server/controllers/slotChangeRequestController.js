const mongoose = require('mongoose');
const SlotChangeRequest = require('../models/SlotChangeRequest');
const Term = require('../models/Term');
const { submitSlotRequest, withdrawRequest } = require('./advisingSlotRequestController');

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
      .populate('originalSlot', 'type groupNumber day startTime endTime room')
      .populate('approvedSlot', 'type groupNumber day startTime endTime room')
      .populate('replacementSlot', 'type groupNumber day startTime endTime room')
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json({ requests: requests.map(request => ({
      ...request,
      currentSlot: request.currentSlot || request.originalSlot,
      replacementSlot: request.approvedSlot || request.replacementSlot,
    })) });
  } catch (_error) {
    return res.status(500).json({ message: 'Could not load your slot-change requests' });
  }
}

async function createMySlotChangeRequest(req, res, next) {
  if (!requireAdvisingStudent(req, res)) return;

  const { termId, courseOfferingId, componentType, currentSlotId } = req.body || {};
  const preferenceNote = req.body?.preferenceNote;

  if (![termId, courseOfferingId, currentSlotId].every(mongoose.isObjectIdOrHexString)) {
    return res.status(400).json({ message: 'Select a valid term, course and current slot' });
  }
  if (!['lecture', 'tutorial', 'lab'].includes(componentType)) {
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

    req.body.originalSlotId = currentSlotId;
    return submitSlotRequest(req, res, next, true);
  } catch (_error) {
    return res.status(500).json({ message: 'Could not submit the slot-change request' });
  }
}

async function withdrawMySlotChangeRequest(req, res, next) {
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

    req.body = { termId: String(request.term) };
    return withdrawRequest(req, res, next);
  } catch (_error) {
    return res.status(500).json({ message: 'Could not withdraw the slot-change request' });
  }
}

module.exports = { createMySlotChangeRequest, getMySlotChangeRequests, withdrawMySlotChangeRequest };
