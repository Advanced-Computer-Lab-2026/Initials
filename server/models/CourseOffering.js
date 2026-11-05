const mongoose = require('mongoose');
require('./Instructor');


const eligibleGroupSchema = new mongoose.Schema(
    {
        major: {
            type: String,
            required: true,
            trim: true
        },

        semester: {
            type: Number,
            required: true,
            min: 1,
            max: 10
        }
    },
    {
        _id: false
    }
);


const courseOfferingSchema = new mongoose.Schema(
    {
        course: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Course',
            required: true
        },

        term: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Term',
            required: true
        },

        // Stable IDs in the fixed instructor directory, independent of users.
        instructors: [
            {
                type: mongoose.Schema.Types.ObjectId,
                ref: 'Instructor'
            }
        ],

        eligibleGroups: {
            type: [eligibleGroupSchema],
            default: []
        },

        /*
         CourseOffering explicitly keeps
         its list of Slots.
        */
        slots: [
            {
                type: mongoose.Schema.Types.ObjectId,
                ref: 'Slot'
            }
        ],

        /*
         New offerings start unpublished.
        */
        isPublished: {
            type: Boolean,
            default: false
        }
    },
    {
        timestamps: true
    }
);


/*
 Same course cannot have two offerings
 in the same academic term.
*/
courseOfferingSchema.index(
    {
        course: 1,
        term: 1
    },
    {
        unique: true
    }
);


module.exports = mongoose.model(
    'CourseOffering',
    courseOfferingSchema
);
