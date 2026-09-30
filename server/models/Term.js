import mongoose from 'mongoose';

const termSchema = new mongoose.Schema({
    termName: {
        type: String,
        required: true,
        unique: true,
        trim: true // e.g., "Winter 2026"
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

export default mongoose.model('Term', termSchema);
