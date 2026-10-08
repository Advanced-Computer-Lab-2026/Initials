const mongoose = require('mongoose');

const courseSchema = new mongoose.Schema({
    courseCode: { 
        type: String, 
        required: true, 
        unique: true,
        trim: true 
    },
    name: { 
        type: String, 
        required: true,
        trim: true
    },
    creditHours: { 
        type: Number, 
        required: true, 
        min: 1 
    },
    // Weekly contact hours per session type. Two hours make one session,
    // so 4 lecture hours means 2 lectures every week.
    lectureHours: {
        type: Number,
        default: 0,
        min: 0
    },
    tutorialHours: {
        type: Number,
        default: 0,
        min: 0
    },
    labHours: {
        type: Number,
        default: 0,
        min: 0
    },
    courseType: { 
        type: String, 
        required: true,
        enum: ['core', 'elective', 'huma'] 
    },
   facultyMajor: {
    type: [String],
    required: true,
    default: [],
    validate: {
        validator: (values) =>
            Array.isArray(values) &&
            values.length > 0,

        message:
            'At least one major/faculty is required.'
    }
},
    recommendedSemester: {
        type: Number,
        required: true,
        min: 1,
        max: 10
    },
    prerequisites: [{ 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'Course' 
    }],
    offeringSeason: {
    type: [{
        type: String,
        enum: [
            'Winter',
            'Spring',
            'Summer'
        ]
    }],

    required: true,
    default: [],

    validate: {
        validator: (values) =>
            Array.isArray(values) &&
            values.length > 0,

        message:
            'At least one offering season is required.'
    }
}
}, { timestamps: true });

// How many lectures, tutorials and labs one student attends every week.
courseSchema.virtual('sessionsPerWeek').get(function () {
    return {
        lecture: Math.ceil((this.lectureHours || 0) / 2),
        tutorial: Math.ceil((this.tutorialHours || 0) / 2),
        lab: Math.ceil((this.labHours || 0) / 2)
    };
});
courseSchema.set('toJSON', { virtuals: true });
courseSchema.set('toObject', { virtuals: true });

const Course = mongoose.model('Course', courseSchema);

// Mongoose creates schema indexes after connecting. Removing obsolete indexes
// with syncIndexes belongs in an explicit migration, not model import/startup.

module.exports = Course;
