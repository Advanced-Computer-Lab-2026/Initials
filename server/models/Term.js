const mongoose = require('mongoose');

const termSchema = new mongoose.Schema({
    academicYear: {
        type: String, // e.g., "2025" or "2025-2026"
        required: true
    },
    season: {
        type: String,
        enum: ['Winter', 'Spring', 'Summer'], 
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
    }
}, { timestamps: true });



module.exports = mongoose.model('Term', termSchema);