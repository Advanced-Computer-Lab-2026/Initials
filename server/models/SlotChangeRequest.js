const mongoose = require('mongoose');

const slotChangeRequestSchema = new mongoose.Schema({
  student: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Student',
    required: true,
  },
  term: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Term',
    required: true,
  },
  courseOffering: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'CourseOffering',
    required: true,
  },
  componentType: {
    type: String,
    enum: ['lecture', 'tutorial', 'lab'],
    required: true,
  },
  currentSlot: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Slot',
    required: true,
  },
  preferenceNote: { type: String, trim: true, maxlength: 500, default: '' },
  status: {
    type: String,
    enum: ['Pending', 'Approved', 'Rejected', 'Withdrawn'],
    default: 'Pending',
    required: true,
  },
  responseNote: { type: String, trim: true, maxlength: 500, default: '' },
  replacementSlot: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Slot',
    default: null,
  },
}, { timestamps: true });

slotChangeRequestSchema.index({ student: 1, createdAt: -1 });

module.exports = mongoose.model('SlotChangeRequest', slotChangeRequestSchema);
