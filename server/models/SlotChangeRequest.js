const mongoose = require('mongoose')

// Shared with request-management features: submitting a request does not reserve its replacement seat.
const schema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
  term: { type: mongoose.Schema.Types.ObjectId, ref: 'Term', required: true },
  schedule: { type: mongoose.Schema.Types.ObjectId, ref: 'StudentSchedule', required: true },
  courseOffering: { type: mongoose.Schema.Types.ObjectId, ref: 'CourseOffering', required: true },
  originalSlot: { type: mongoose.Schema.Types.ObjectId, ref: 'Slot', required: true },
  replacementSlot: { type: mongoose.Schema.Types.ObjectId, ref: 'Slot' },
  currentSlot: { type: mongoose.Schema.Types.ObjectId, ref: 'Slot' },
  componentType: { type: String, enum: ['lecture', 'tutorial', 'lab'] },
  preferenceNote: { type: String, trim: true, maxlength: 500 },
  approvedSlot: { type: mongoose.Schema.Types.ObjectId, ref: 'Slot' },
  responseNote: { type: String, trim: true, maxlength: 2000 },
  decidedAt: Date,
  decidedBy: {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    name: String,
    role: String,
  },
  status: { type: String, enum: ['Pending', 'Approved', 'Rejected', 'Withdrawn', 'Cancelled'], default: 'Pending' },
  resolutionReason: { type: String, trim: true, maxlength: 2000 },
}, { timestamps: true })
schema.index({ student: 1, createdAt: -1 })
schema.index({ student: 1, term: 1, status: 1 })
schema.index({ schedule: 1, originalSlot: 1 }, { unique: true, partialFilterExpression: { status: 'Pending' } })
module.exports = mongoose.model('SlotChangeRequest', schema)
