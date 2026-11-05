const mongoose = require('mongoose');
const SlotChangeRequest = require('../models/SlotChangeRequest');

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

module.exports = { getMySlotChangeRequests, withdrawMySlotChangeRequest };
