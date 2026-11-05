const mongoose = require('mongoose');
const { seasons: SEASONS } = require('../../shared/academicOptions.json');

const termSchema = new mongoose.Schema({
    academicYear: {
        type: String, // e.g., "2025" or "2025-2026"
        required: true
    },
    season: {
        type: String,
        enum: SEASONS, // Winter, Spring, Summer Round 1, Summer Round 2
        required: true
    },
    termStart: {
        type: Date,
        required: true
    },
    termEnd: {
        type: Date,
        required: true
    },
    teachingStart: {
        type: Date,
        required: true
    },
    teachingEnd: {
        type: Date,
        required: true
    },
    advisingDeadline: {
        type: Date,
        required: true
    },
    scheduleSwapDeadline: {
        type: Date,
        required: true
    },
    // The one term everybody is in right now, set by an administrator. At most one term has it.
    isCurrent: {
        type: Boolean,
        default: false
    }
}, { timestamps: true });



module.exports = mongoose.model('Term', termSchema);