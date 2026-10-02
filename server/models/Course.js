import mongoose from 'mongoose';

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
        type: String,
        required: true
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
    }]
}, { timestamps: true });

// THIS IS THE LINE THAT FIXES YOUR ERROR:
export default mongoose.model('Course', courseSchema);