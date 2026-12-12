const mongoose = require('mongoose');
require('./Instructor');


const DAYS = [
    'Saturday',
    'Sunday',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday'
];


const SLOT_TYPES = [
    'lecture',
    'tutorial',
    'lab'
];


const TIME_RE =
    /^([01]\d|2[0-3]):[0-5]\d$/;


const slotSchema = new mongoose.Schema(
    {
        type: {
            type: String,
            required: true,
            enum: SLOT_TYPES
        },

        groupNumber: {
            type: Number,
            required: true,
            min: 1
        },

        day: {
            type: String,
            required: true,
            enum: DAYS
        },

        startTime: {
            type: String,
            required: true,
            match: TIME_RE
        },

        endTime: {
            type: String,
            required: true,
            match: TIME_RE
        },

        room: {
            type: String,
            required: true,
            trim: true
        },

        roomId: { type: mongoose.Schema.Types.ObjectId, ref: 'Room' },

        capacity: {
            type: Number,
            required: true,
            min: 1
        },

        assignedCount: {
            type: Number,
            default: 0,
            min: 0
        },
        jtaAssignmentVersion: { type: Number, select: false },

        /*
         Instructor is optional,
         but if provided it uses the fixed instructor directory.
        */
        instructor: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Instructor',
            default: null
        }
    },
    {
        timestamps: true,

        /*
         Needed so virtual
         remainingCapacity appears in JSON.
        */
        toJSON: {
            virtuals: true
        },

        toObject: {
            virtuals: true
        }
    }
);


/*
 System-calculated remaining capacity.
 Do NOT store it separately.
*/
slotSchema.virtual(
    'remainingCapacity'
).get(function () {

    return (
        this.capacity -
        this.assignedCount
    );
});


/*
 The offering that lists this slot in its slots array.
 Read-only: the link itself is stored on CourseOffering.
*/
slotSchema.virtual('courseOffering', {
    ref: 'CourseOffering',
    localField: '_id',
    foreignField: 'slots',
    justOne: true
});


const Slot = mongoose.model('Slot', slotSchema);

module.exports = { Slot, DAYS, SLOT_TYPES };
