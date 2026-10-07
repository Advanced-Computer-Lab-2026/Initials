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

const Course = mongoose.model('Course', courseSchema);

// Removes leftover indexes (like the old code_1) that are no longer in the schema
Course.syncIndexes().catch((err) => console.error('Index sync failed:', err.message));

module.exports = Course;