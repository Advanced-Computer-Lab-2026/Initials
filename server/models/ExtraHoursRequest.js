const mongoose = require('mongoose');

const DECISIONS = ['Pending', 'Approved', 'Rejected', 'Withdrawn'];
const SETTLEMENT_OPTIONS = [null, 'PayNow', 'Defer'];
// Req 95 payment statuses, plus 'NotApplicable' for requests that are not approved yet.
const SETTLEMENT_STATUSES = [
  'NotApplicable',
  'AwaitingPaymentChoice',
  'Paid',
  'DeferredToNextInstallment',
  'Failed',
  'Cancelled',
  'Refunded',
];

// One requested course. pricePerHour and subtotal are always set by the server
// (extraHoursRules.calculateCost), never taken from the client.
const requestedCourseSchema = new mongoose.Schema(
  {
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    creditHours: { type: Number, required: true, min: 1 },
    isRepeat: { type: Boolean, required: true },
    pricePerHour: { type: Number, required: true, min: 0 },
    subtotal: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

// A snapshot of the eligibility check at the time of the request, so the
// decision can be explained later even if the student's data changes.
const eligibilitySchema = new mongoose.Schema(
  {
    semester: { type: Number, min: 1 },
    gpa: { type: Number, min: 0.7, max: 5 },
    onProbation: { type: Boolean },
    standardAllowance: { type: Number, min: 0 },
    currentExtraHours: { type: Number, min: 0 },
    graduatingWithinYear: { type: Boolean },
    maxTotalAllowed: { type: Number, min: 0 },
    passed: { type: Boolean },
    reasons: { type: [String], default: [] },
  },
  { _id: false }
);

const extraHoursRequestSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    advisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    // There is no AcademicTerm model in this codebase; the team's term model is named 'Term'.
    term: { type: mongoose.Schema.Types.ObjectId, ref: 'Term' },
    courses: { type: [requestedCourseSchema], default: [] },
    totalHours: { type: Number, min: 0, default: 0 },
    totalCost: { type: Number, min: 0, default: 0 },
    eligibility: { type: eligibilitySchema },

    decision: { type: String, enum: DECISIONS, default: 'Pending' },
    decisionNote: { type: String, trim: true },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    decidedAt: { type: Date },
    withdrawnAt: { type: Date },

    settlementOption: { type: String, enum: SETTLEMENT_OPTIONS, default: null },
    settlementStatus: { type: String, enum: SETTLEMENT_STATUSES, default: 'NotApplicable' },
    settledAt: { type: Date },
  },
  { timestamps: true }
);

extraHoursRequestSchema.index({ student: 1 });
extraHoursRequestSchema.index({ advisor: 1 });
extraHoursRequestSchema.index({ decision: 1 });
extraHoursRequestSchema.index({ settlementOption: 1 });
extraHoursRequestSchema.index({ settlementStatus: 1 });

const ExtraHoursRequest = mongoose.model('ExtraHoursRequest', extraHoursRequestSchema);

module.exports = ExtraHoursRequest;
module.exports.DECISIONS = DECISIONS;
module.exports.SETTLEMENT_OPTIONS = SETTLEMENT_OPTIONS;
module.exports.SETTLEMENT_STATUSES = SETTLEMENT_STATUSES;
