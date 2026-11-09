const mongoose = require('mongoose');

const SWAP_REQUEST_STATUSES = ['Open', 'Completed', 'Withdrawn', 'Expired'];

// Req 35: a Normal student's whole-schedule swap request.
// currentGroup, major, semester and courseCodes are copied from the student's
// processed schedule when the request is submitted; the student never sends them.
const swapRequestSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    term: { type: mongoose.Schema.Types.ObjectId, ref: 'Term', required: true },
    schedule: { type: mongoose.Schema.Types.ObjectId, ref: 'StudentSchedule', required: true },
    major: { type: String, required: true, trim: true },
    semester: { type: Number, required: true, min: 1 },
    currentGroup: { type: String, required: true, trim: true },
    courseCodes: { type: [String], required: true },
    desiredGroups: {
      type: [{ type: String, trim: true }],
      validate: {
        validator: (groups) => groups.length > 0,
        message: 'Choose at least one desired group',
      },
    },
    status: { type: String, enum: SWAP_REQUEST_STATUSES, default: 'Open' },
    // When the request stopped being Open (completed, withdrawn or expired).
    statusChangedAt: { type: Date, default: null },
    // Set when another student completes the swap (Req 37): who completed it
    // and the group the requester moved into.
    completedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', default: null },
    completedGroup: { type: String, trim: true, default: null },
  },
  { timestamps: true }
);

// A student may have only one active (Open) swap request.
swapRequestSchema.index(
  { student: 1 },
  { unique: true, partialFilterExpression: { status: 'Open' } }
);

// Req 38 lists the requests a student completed for someone else.
swapRequestSchema.index({ completedBy: 1 }, { sparse: true });

// Req 36 looks up open requests that want a given group.
swapRequestSchema.index({ term: 1, status: 1, major: 1, semester: 1, desiredGroups: 1 });

module.exports = mongoose.model('SwapRequest', swapRequestSchema);
module.exports.SWAP_REQUEST_STATUSES = SWAP_REQUEST_STATUSES;
