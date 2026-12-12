const mongoose = require('mongoose');
const { offeringConflicts } = require('../services/offeringConflicts');
const { normalizeRoomCode, intervalsOverlap } = require('../utils/roomAvailability');
const { indexRooms, roomAssignmentProblem, availableRoomFor,
    loadRoomInventory, withRoomWrite } = require('../services/physicalRooms');

class RoomAssignmentError extends Error {}

function setPhysicalRoom(slot, inventory) {
    const room = inventory.byCode.get(normalizeRoomCode(slot.room));
    const problem = roomAssignmentProblem(slot, room);
    if (problem) throw new RoomAssignmentError(problem);
    return Object.assign(slot, { room: room.code, roomId: room._id });
}
const Instructor = require('../models/Instructor');

const Course = require('../models/Course');
const Term = require('../models/Term');
const CourseOffering = require('../models/CourseOffering');
const { Slot, DAYS, SLOT_TYPES } = require('../models/Slot');

// Add this after your teammate's User model is merged:
// const User = require("../models/User");


const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;


/* =========================================================
   GENERAL HELPERS
   ========================================================= */

const clean = (value) => {
    return String(value ?? '')
        .trim()
        .replace(/\s+/g, ' ');
};


const toMinutes = (time) => {
    const [hours, minutes] = time
        .split(':')
        .map(Number);

    return hours * 60 + minutes;
};


/* =========================================================
   VALIDATE ELIGIBLE GROUPS
   ========================================================= */

const validateEligibleGroups = (groups) => {

    if (
        !Array.isArray(groups) ||
        groups.length === 0
    ) {
        return {
            valid: false,
            message:
                'At least one eligible major/semester group is required.'
        };
    }


    const cleanedGroups = [];


    for (const group of groups) {

        const major =
            clean(group?.major);

        const semester =
            Number(group?.semester);


        if (!major) {
            return {
                valid: false,
                message:
                    'Each eligible group must have a major.'
            };
        }


        if (
            !Number.isInteger(semester) ||
            semester < 1 ||
            semester > 10
        ) {
            return {
                valid: false,
                message:
                    'Semester must be between 1 and 10.'
            };
        }


        const duplicate =
            cleanedGroups.some(
                (existing) =>
                    existing.major.toLowerCase() ===
                        major.toLowerCase() &&
                    existing.semester ===
                        semester
            );


        if (duplicate) {
            return {
                valid: false,
                message:
                    `${major} semester ${semester} was added more than once.`
            };
        }


        cleanedGroups.push({
            major,
            semester
        });
    }


    return {
        valid: true,
        groups: cleanedGroups
    };
};


/* =========================================================
   VALIDATE INSTRUCTOR IDS
   ========================================================= */

const validateInstructors = async (instructors) => {

    if (
        !Array.isArray(instructors) ||
        instructors.length === 0
    ) {
        return {
            valid: false,
            message:
                'At least one instructor is required.'
        };
    }


    const uniqueInstructors = [];


    for (const instructorId of instructors) {

        if (
            !mongoose.isValidObjectId(
                instructorId
            )
        ) {
            return {
                valid: false,
                message:
                    'Choose instructors from the instructor directory.'
            };
        }


        const id =
            String(instructorId);


        if (
            !uniqueInstructors.includes(id)
        ) {
            uniqueInstructors.push(id);
        }
    }


    const count = await Instructor.countDocuments({ _id: { $in: uniqueInstructors } });
    if (count !== uniqueInstructors.length) {
        return { valid: false, message: 'Choose instructors from the instructor directory.' };
    }

    return {
        valid: true,
        instructors:
            uniqueInstructors
    };
};


/* =========================================================
   VALIDATE SLOT DATA
   ========================================================= */

const validateSlot = (body) => {

    const type =
        String(body.type ?? '')
            .trim()
            .toLowerCase();


    const groupNumber =
        Number(body.groupNumber);


    const day =
        DAYS.find(
            (allowedDay) =>
                allowedDay.toLowerCase() ===
                String(body.day ?? '')
                    .trim()
                    .toLowerCase()
        );


    const startTime =
        String(body.startTime ?? '')
            .trim();


    const endTime =
        String(body.endTime ?? '')
            .trim();


    const room =
        clean(body.room);


    const capacity =
        Number(body.capacity);


    const instructor =
        body.instructor || null;


    /* -------------------------
       Type
       ------------------------- */

    if (
        !SLOT_TYPES.includes(type)
    ) {
        return {
            valid: false,
            message:
                'Slot type must be lecture, tutorial or lab.'
        };
    }


    /* -------------------------
       Group number
       ------------------------- */

    if (
        !Number.isInteger(groupNumber) ||
        groupNumber < 1
    ) {
        return {
            valid: false,
            message:
                'Group number must be a positive integer.'
        };
    }


    /* -------------------------
       Day
       ------------------------- */

    if (!day) {
        return {
            valid: false,
            message:
                `Day must be one of: ${DAYS.join(', ')}.`
        };
    }


    /* -------------------------
       Time format
       ------------------------- */

    if (
        !TIME_RE.test(startTime) ||
        !TIME_RE.test(endTime)
    ) {
        return {
            valid: false,
            message:
                'Start and end time must use HH:MM format.'
        };
    }


    /* -------------------------
       End must be after start
       ------------------------- */

    if (
        toMinutes(endTime) <=
        toMinutes(startTime)
    ) {
        return {
            valid: false,
            message:
                'End time must be after start time.'
        };
    }


    /* -------------------------
       Room
       ------------------------- */

    if (!room) {
        return {
            valid: false,
            message:
                'Room is required.'
        };
    }


    /* -------------------------
       Capacity
       ------------------------- */

    if (
        !Number.isInteger(capacity) ||
        capacity < 1
    ) {
        return {
            valid: false,
            message:
                'Capacity must be a positive integer.'
        };
    }


    /* -------------------------
       Instructor
       ------------------------- */

    if (
        instructor &&
        !mongoose.isValidObjectId(
            instructor
        )
    ) {
        return {
            valid: false,
            message:
                'Instructor id is invalid.'
        };
    }


    return {
        valid: true,

        slot: {
            type,
            groupNumber,
            day,
            startTime,
            endTime,
            room,
            capacity,
            instructor
        }
    };
};


/* =========================================================
   CHECK SLOT INSTRUCTOR MATCHES THE SLOT TYPE
   ========================================================= */

// Someone teaches a course when they are on the offering's teaching team,
// or the course is listed against their name in the teaching directory.
const teachesOffering = async (person, offering) => {

    const onTeam = (offering.instructors || []).some(
        (id) => String(id?._id || id) === String(person._id)
    );

    if (onTeam) {
        return true;
    }

    const course = await Course
        .findById(offering.course?._id || offering.course)
        .select('name')
        .lean();

    const courseName = String(course?.name || '').trim().toLowerCase();

    return Boolean(courseName) && (person.courseNames || []).some(
        (name) => String(name).trim().toLowerCase() === courseName
    );
};


const slotStaffProblem = async (slot, offering) => {

    if (!slot.instructor) {
        return null;
    }

    const person = await Instructor
        .findById(slot.instructor)
        .select('staffType courseNames')
        .lean();

    if (!person) {
        return 'Choose the slot instructor from the teaching directory.';
    }

    const isTeachingAssistant = person.staffType === 'ta';

    if (slot.type === 'lecture' && isTeachingAssistant) {
        return 'A lecture must be given to an instructor (Dr), not a teaching assistant.';
    }

    if (slot.type !== 'lecture' && !isTeachingAssistant) {
        return 'A tutorial or lab must be given to a teaching assistant, not an instructor (Dr).';
    }

    if (!(await teachesOffering(person, offering))) {
        return isTeachingAssistant
            ? 'This teaching assistant does not teach this course. Add them to the offering’s teaching team first.'
            : 'This instructor does not teach this course. Add them to the offering’s teaching team first.';
    }

    return null;
};


/* =========================================================
   CHECK SLOT INSTRUCTOR BELONGS TO OFFERING
   ========================================================= */

const instructorBelongsToOffering = (
    offering,
    instructorId
) => {

    /*
     Instructor inside a Slot is optional.
    */

    if (!instructorId) {
        return true;
    }


    return offering.instructors.some(
        (id) =>
            String(id) ===
            String(instructorId)
    );
};


/* =========================================================
   FIND ROOM OR INSTRUCTOR CONFLICT
   ========================================================= */

const findConflict = async (
    offering,
    slotData,
    excludeSlotId = null, session = null
) => {

    /*
     Only offerings in the SAME TERM
     can conflict with each other.
    */

    const offeringsInTerm =
        await CourseOffering
            .find({
                term:
                    offering.term
            })
            .select('slots').session(session);


    /*
     Collect all slot IDs from all offerings
     in this term.
    */

    const slotIds =
        offeringsInTerm.flatMap(
            (item) =>
                item.slots
        );


    /*
     Only slots on the same day
     can overlap.
    */

    const existingSlots =
        await Slot.find({
            _id: {
                $in:
                    slotIds
            },

            day:
                slotData.day
        }).session(session);


    const newStart =
        toMinutes(
            slotData.startTime
        );

    const newEnd =
        toMinutes(
            slotData.endTime
        );


    for (
        const existing
        of existingSlots
    ) {

        /*
         When updating a slot,
         do not compare it with itself.
        */

        if (
            excludeSlotId &&
            String(existing._id) ===
                String(excludeSlotId)
        ) {
            continue;
        }


        const existingStart =
            toMinutes(
                existing.startTime
            );

        const existingEnd =
            toMinutes(
                existing.endTime
            );


        /*
         Check time overlap.
        */

        const overlaps =
            newStart < existingEnd &&
            existingStart < newEnd;


        if (!overlaps) {
            continue;
        }


        /* -------------------------
           Room conflict
           ------------------------- */

        if (
            ((existing.roomId && slotData.roomId)
                ? String(existing.roomId) === String(slotData.roomId)
                : normalizeRoomCode(existing.room) === normalizeRoomCode(slotData.room))
        ) {
            return (
                `Room ${slotData.room} is already occupied ` +
                'during this time.'
            );
        }


        /* -------------------------
           Instructor conflict
           ------------------------- */

        if (
            slotData.instructor &&
            existing.instructor &&
            String(
                slotData.instructor
            ) ===
            String(
                existing.instructor
            )
        ) {
            return (
                'The instructor already has another ' +
                'slot during this time.'
            );
        }
    }


    return null;
};


/* =========================================================
   REQ 22
   CREATE COURSE OFFERING
   ========================================================= */

const createOffering = async (
    req,
    res
) => {

    try {

        const {
            course: courseId,
            term: termId,
            instructors,
            eligibleGroups
        } = req.body;


        /* =====================================================
           VALIDATE COURSE
           ===================================================== */

        if (
            !mongoose.isValidObjectId(
                courseId
            )
        ) {
            return res.status(400).json({
                message:
                    'Invalid course id.'
            });
        }


        const course =
            await Course.findById(
                courseId
            );


        if (!course) {
            return res.status(404).json({
                message:
                    'Course not found.'
            });
        }


        /* =====================================================
           VALIDATE TERM
           ===================================================== */

        if (
            !mongoose.isValidObjectId(
                termId
            )
        ) {
            return res.status(400).json({
                message:
                    'Invalid academic term id.'
            });
        }


        const term =
            await Term.findById(
                termId
            );


        if (!term) {
            return res.status(404).json({
                message:
                    'Academic term not found.'
            });
        }


        /* =====================================================
           VALIDATE OFFERING SEASON
           ===================================================== */

        if (course.offeringSeason) {

            const seasonAllowed =
                Array.isArray(
                    course.offeringSeason
                )
                    ? course.offeringSeason.includes(
                        term.season
                    )
                    : course.offeringSeason ===
                        term.season;


            if (!seasonAllowed) {
                return res.status(400).json({
                    message:
                        `${course.courseCode} is not offered in ${term.season}.`
                });
            }
        }


        /* =====================================================
           PREVENT DUPLICATE OFFERING
           ===================================================== */

        const existingOffering =
            await CourseOffering.findOne({
                course:
                    courseId,

                term:
                    termId
            });


        if (existingOffering) {
            return res.status(400).json({
                message:
                    'This course already has an offering in this academic term.'
            });
        }


        /* =====================================================
           VALIDATE INSTRUCTORS
           ===================================================== */

        const instructorValidation =
            await validateInstructors(
                instructors
            );


        if (
            !instructorValidation.valid
        ) {
            return res.status(400).json({
                message:
                    instructorValidation.message
            });
        }





        /* =====================================================
           VALIDATE ELIGIBLE GROUPS
           ===================================================== */

        const groupValidation =
            validateEligibleGroups(
                eligibleGroups
            );


        if (!groupValidation.valid) {
            return res.status(400).json({
                message:
                    groupValidation.message
            });
        }


        /* =====================================================
           CREATE OFFERING
           ===================================================== */

        const offering =
            await CourseOffering.create({

                course:
                    courseId,

                term:
                    termId,

                instructors:
                    instructorValidation.instructors,

                eligibleGroups:
                    groupValidation.groups,

                slots:
                    [],

                /*
                 Requirement 27:
                 New offerings start unpublished.
                */

                isPublished:
                    false
            });


        const result =
            await CourseOffering
                .findById(
                    offering._id
                )
                .populate('course')
                .populate('term')

                .populate('instructors', 'fullName email staffType courseNames majors')
                .populate({ path: 'slots', populate: { path: 'instructor', select: 'fullName email staffType courseNames majors' } });


        return res
            .status(201)
            .json(result);


    } catch (error) {

        console.error(error);


        return res.status(500).json({
            message:
                'Server error while creating course offering.',

            error:
                error.message
        });
    }
};


/* =========================================================
   REQ 22
   CREATE SLOT
   ========================================================= */

const createSlot = async (
    req,
    res
) => {

    try {

        const { id } =
            req.params;


        /* =====================================================
           VALIDATE OFFERING
           ===================================================== */

        if (
            !mongoose.isValidObjectId(id)
        ) {
            return res.status(400).json({
                message:
                    'Invalid course offering id.'
            });
        }


        const offering =
            await CourseOffering.findById(
                id
            );


        if (!offering) {
            return res.status(404).json({
                message:
                    'Course offering not found.'
            });
        }


        /* =====================================================
           ONE REQUEST ADDS A WHOLE GROUP:
           one slot per weekly session, all sharing the type,
           group number, capacity and instructor.
           body.sessions = [{ day, startTime, endTime, room }]
           ===================================================== */

        const requested =
            Array.isArray(req.body.sessions) &&
            req.body.sessions.length > 0
                ? req.body.sessions
                : [req.body];

        const sessions = [];

        for (const session of requested) {

            const validation =
                validateSlot({
                    ...req.body,
                    ...session
                });

            if (!validation.valid) {
                return res.status(400).json({
                    message:
                        validation.message
                });
            }

            sessions.push(validation.slot);
        }

        const slotData =
            sessions[0];


        const inventory = indexRooms(await loadRoomInventory());
        sessions.forEach(slot => setPhysicalRoom(slot, inventory));

        /* =====================================================
           THE COURSE FIXES HOW MANY SESSIONS A GROUP HAS PER WEEK
           (2 contact hours = 1 session)
           ===================================================== */

        const course =
            await Course.findById(
                offering.course
            );

        const perWeek =
            course?.sessionsPerWeek;

        const hasWeeklyHours =
            perWeek &&
            perWeek.lecture + perWeek.tutorial + perWeek.lab > 0;

        if (hasWeeklyHours) {

            const required =
                perWeek[slotData.type];

            if (required === 0) {
                return res.status(400).json({
                    message:
                        `${course.courseCode} has no ${slotData.type} sessions.`
                });
            }

            if (sessions.length !== required) {
                return res.status(400).json({
                    message:
                        `${course.courseCode} has ${required} ${slotData.type} session(s) per week. Choose ${required} time(s) for this group.`
                });
            }
        }


        /* =====================================================
           A GROUP CANNOT BE IN TWO SESSIONS AT ONCE
           ===================================================== */

        for (let i = 0; i < sessions.length; i++) {
            for (let j = i + 1; j < sessions.length; j++) {
                if (
                    sessions[i].day === sessions[j].day &&
                    toMinutes(sessions[i].startTime) < toMinutes(sessions[j].endTime) &&
                    toMinutes(sessions[j].startTime) < toMinutes(sessions[i].endTime)
                ) {
                    return res.status(400).json({
                        message:
                            `Two of the chosen times overlap on ${sessions[i].day}.`
                    });
                }
            }
        }


        /* =====================================================
           VALIDATE SLOT INSTRUCTOR
           ===================================================== */


        /* A lecture is taught by an instructor (Dr); a tutorial or lab by a teaching assistant. */
        const slotDataStaffProblem =
            await slotStaffProblem(slotData, offering);

        if (slotDataStaffProblem) {
            return res.status(400).json({
                message: slotDataStaffProblem
            });
        }

        /* Whoever is given a slot joins this offering's teaching team automatically. */
        if (
            !instructorBelongsToOffering(
                offering,
                slotData.instructor
            )
        ) {
            await CourseOffering.updateOne(
                { _id: offering._id },
                { $addToSet: { instructors: slotData.instructor } }
            );
            offering.instructors.push(slotData.instructor);
        }


        /* =====================================================
           PREVENT DUPLICATE GROUP
           ===================================================== */

        const duplicate =
            await Slot.findOne({
                _id: {
                    $in:
                        offering.slots
                },

                type:
                    slotData.type,

                groupNumber:
                    slotData.groupNumber
            });

        if (duplicate) {
            return res.status(400).json({
                message:
                    `${slotData.type} group ${slotData.groupNumber} already exists in this offering.`
            });
        }


        /* =====================================================
           CHECK CONFLICT
           ===================================================== */

        const created = await withRoomWrite(sessions.map(slot => slot.roomId), async dbSession => {
            const currentInventory = indexRooms(await loadRoomInventory(dbSession));
            const currentOffering = await CourseOffering.findById(offering._id).session(dbSession);
            if (!currentOffering) throw new RoomAssignmentError('Course offering no longer exists.');
            const existingGroup = await Slot.findOne({ _id: { $in: currentOffering.slots },
                type: slotData.type, groupNumber: slotData.groupNumber }).session(dbSession);
            if (existingGroup) throw new RoomAssignmentError('This session group already exists.');
            for (const slot of sessions) {
                setPhysicalRoom(slot, currentInventory);
                const conflict = await findConflict(currentOffering, slot, null, dbSession);
                if (conflict) throw new RoomAssignmentError(conflict);
            }
            const inserted = await Slot.insertMany(sessions.map(slot => ({ ...slot, assignedCount: 0 })), { session: dbSession });
            await CourseOffering.updateOne({ _id: currentOffering._id },
                { $push: { slots: { $each: inserted.map(slot => slot._id) } } }, { session: dbSession });
            return inserted;
        });
        const result =
            await Slot
                .find({
                    _id: {
                        $in:
                            created.map((slot) => slot._id)
                    }
                })
                .populate('instructor', 'fullName email staffType courseNames majors');


        /*
         A request without sessions keeps the old
         single-slot response shape.
        */
        return res
            .status(201)
            .json(
                Array.isArray(req.body.sessions)
                    ? result
                    : result[0]
            );

    } catch (error) {
        if (error instanceof RoomAssignmentError) return res.status(400).json({ message: error.message });

        console.error(error);


        return res.status(500).json({
            message:
                'Server error while creating slot.',

            error:
                error.message
        });
    }
};


/* =========================================================
   REQ 23
   VIEW OFFERINGS FOR A TERM
   ========================================================= */

const listOfferings = async (
    req,
    res
) => {

    try {

        const filter = {};


        /*
         Example:

         GET /api/offerings?term=TERM_ID
        */

        if (req.query.term) {

            if (
                !mongoose.isValidObjectId(
                    req.query.term
                )
            ) {
                return res.status(400).json({
                    message:
                        'Invalid academic term id.'
                });
            }


            const term =
                await Term.findById(
                    req.query.term
                );


            if (!term) {
                return res.status(404).json({
                    message:
                        'Academic term not found.'
                });
            }


            filter.term =
                req.query.term;
        }


        const offerings =
            await CourseOffering
                .find(filter)

                .populate(
                    'course'
                )

                .populate(
                    'term'
                )



                .populate('instructors', 'fullName email staffType courseNames majors')
                .populate({ path: 'slots', populate: { path: 'instructor', select: 'fullName email staffType courseNames majors' } })

                .sort({
                    createdAt:
                        -1
                }).lean();

        const conflicts = offeringConflicts(offerings);
        for (const offering of offerings) {
            offering.conflicts = conflicts.get(String(offering._id)) || [];
            for (const slot of offering.slots || []) {
                slot.remainingCapacity = slot.capacity - slot.assignedCount;
            }
        }


        return res
            .status(200)
            .json(
                offerings
            );


    } catch (error) {

        console.error(error);


        return res.status(500).json({
            message:
                'Server error while retrieving course offerings.',

            error:
                error.message
        });
    }
};


/* =========================================================
   REQ 23
   VIEW ONE OFFERING
   ========================================================= */

const getOffering = async (
    req,
    res
) => {

    try {

        const { id } =
            req.params;


        /* =====================================================
           VALIDATE OFFERING
           ===================================================== */

        if (
            !mongoose.isValidObjectId(id)
        ) {
            return res.status(400).json({
                message:
                    'Invalid course offering id.'
            });
        }


        const offering =
            await CourseOffering
                .findById(id)

                .populate(
                    'course'
                )

                .populate(
                    'term'
                )



                .populate('instructors', 'fullName email staffType courseNames majors')
                .populate({ path: 'slots', populate: { path: 'instructor', select: 'fullName email staffType courseNames majors' } });


        if (!offering) {
            return res.status(404).json({
                message:
                    'Course offering not found.'
            });
        }


        const termOfferings = await CourseOffering.find({ term: offering.term._id })
            .populate('course', 'courseCode')
            .populate({ path: 'slots', populate: { path: 'instructor', select: 'fullName' } })
            .lean();
        const result = offering.toObject();
        result.conflicts = offeringConflicts(termOfferings).get(String(offering._id)) || [];

        return res
            .status(200)
            .json(
                result
            );


    } catch (error) {

        console.error(error);


        return res.status(500).json({
            message:
                'Server error while retrieving course offering.',

            error:
                error.message
        });
    }
};


/* =========================================================
   REQ 24
   DUPLICATE OFFERINGS FROM PREVIOUS TERM
   ========================================================= */

const duplicateOfferings = async (
    req,
    res
) => {

    try {

        const {
            sourceTermId,
            targetTermId
        } = req.body;


        /* =====================================================
           VALIDATE SOURCE TERM
           ===================================================== */

        if (
            !mongoose.isValidObjectId(
                sourceTermId
            )
        ) {
            return res.status(400).json({
                message:
                    'Invalid source academic term id.'
            });
        }


        const sourceTerm =
            await Term.findById(
                sourceTermId
            );


        if (!sourceTerm) {
            return res.status(404).json({
                message:
                    'Source academic term not found.'
            });
        }


        /* =====================================================
           VALIDATE TARGET TERM
           ===================================================== */

        if (
            !mongoose.isValidObjectId(
                targetTermId
            )
        ) {
            return res.status(400).json({
                message:
                    'Invalid target academic term id.'
            });
        }


        const targetTerm =
            await Term.findById(
                targetTermId
            );


        if (!targetTerm) {
            return res.status(404).json({
                message:
                    'Target academic term not found.'
            });
        }


        /* =====================================================
           SOURCE AND TARGET CANNOT BE SAME
           ===================================================== */

        if (
            String(sourceTerm._id) ===
            String(targetTerm._id)
        ) {
            return res.status(400).json({
                message:
                    'Source and target academic terms cannot be the same.'
            });
        }


        /* =====================================================
           KNOWN SEASONS ONLY
           ===================================================== */

        const allowedSeasons = require('../../shared/academicOptions.json').seasons;


        if (
            !allowedSeasons.includes(
                sourceTerm.season
            )
        ) {
            return res.status(400).json({
                message:
                    'The source term must be Winter, Spring or a summer round.'
            });
        }


        if (
            !allowedSeasons.includes(
                targetTerm.season
            )
        ) {
            return res.status(400).json({
                message:
                    'The target term must be Winter, Spring or a summer round.'
            });
        }


        /* =====================================================
           GET SOURCE OFFERINGS
           ===================================================== */

        // Fetch shared data once rather than querying for every course and slot.
        const [sourceOfferings, targetOfferings] = await Promise.all([
            CourseOffering.find({ term: sourceTerm._id }).lean(),
            CourseOffering.find({ term: targetTerm._id }).select('course slots').lean()
        ]);
        if (!sourceOfferings.length) {
            return res.status(404).json({ message: 'The source academic term has no course offerings.' });
        }
        const [courses, sourceSlots] = await Promise.all([
            Course.find({ _id: { $in: sourceOfferings.map(item => item.course) } }).select('courseCode').lean(),
            Slot.find({ _id: { $in: sourceOfferings.flatMap(item => item.slots) } }).lean()
        ]);
        const courseById = new Map(courses.map(course => [String(course._id), course]));
        const slotById = new Map(sourceSlots.map(slot => [String(slot._id), slot]));
        const existingCourses = new Set(targetOfferings.map(item => String(item.course)));
        const copied = [];
        const skipped = [];
        const conflicts = [];

        for (const sourceOffering of sourceOfferings) {
            const course = courseById.get(String(sourceOffering.course));
            if (!course) {
                skipped.push({ course: sourceOffering.course, reason: 'Course no longer exists in the catalogue.' });
                continue;
            }
            if (existingCourses.has(String(sourceOffering.course))) {
                skipped.push({ course: course.courseCode, reason: 'Course offering already exists in target term.' });
                continue;
            }
            const slotsToCopy = sourceOffering.slots.map(id => slotById.get(String(id))).filter(Boolean);
            let outcome;
            try {
                outcome = await withRoomWrite(null, async session => {
                    const inventory = indexRooms(await loadRoomInventory(session));
                    const target = await CourseOffering.find({ term: targetTerm._id }).select('course slots').session(session).lean();
                    if (target.some(item => String(item.course) === String(sourceOffering.course))) {
                        throw new RoomAssignmentError('Course offering already exists in target term.');
                    }
                    const occupied = await Slot.find({ _id: { $in: target.flatMap(item => item.slots) } }).session(session).lean();
                    const copies = [];
                    const instructorConflicts = [];
                    for (const original of slotsToCopy) {
                        const { type, groupNumber, day, startTime, endTime, capacity, instructor, room, roomId } = original;
                        const slot = { type, groupNumber, day, startTime, endTime, capacity, instructor, room, roomId, assignedCount: 0 };
                        const selectedRoom = availableRoomFor(slot, inventory, occupied);
                        if (!selectedRoom) {
                            throw new RoomAssignmentError('No compatible free room for ' + type + ' group ' + groupNumber
                                + ' on ' + day + ' ' + startTime + '–' + endTime + ' (' + capacity + ' seats).');
                        }
                        Object.assign(slot, { room: selectedRoom.code, roomId: selectedRoom._id });
                        if (instructor && occupied.some(other => other.day === day && other.instructor
                            && String(other.instructor) === String(instructor) && intervalsOverlap(other, slot))) {
                            instructorConflicts.push({ course: course.courseCode, type, groupNumber,
                                conflict: 'The instructor already has another slot during this time.' });
                        }
                        occupied.push(slot);
                        copies.push(slot);
                    }
                    const inserted = copies.length ? await Slot.insertMany(copies, { session }) : [];
                    const [newOffering] = await CourseOffering.create([{
                        course: sourceOffering.course,
                        term: targetTerm._id,
                        instructors: sourceOffering.instructors,
                        eligibleGroups: sourceOffering.eligibleGroups,
                        slots: inserted.map(slot => slot._id),
                        isPublished: false
                    }], { session });
                    return { newOffering, instructorConflicts };
                });
            } catch (error) {
                if (!(error instanceof RoomAssignmentError)) throw error;
                skipped.push({ course: course.courseCode, reason: error.message });
                continue;
            }
            const { newOffering, instructorConflicts } = outcome;
            conflicts.push(...instructorConflicts);
            existingCourses.add(String(sourceOffering.course));
            copied.push({ course: course.courseCode, offeringId: newOffering._id });
        }

        return res.status(201).json({

            message:
                'Course offering duplication completed.',

            copiedCount:
                copied.length,

            skippedCount:
                skipped.length,

            conflictCount:
                conflicts.length,

            copied,

            skipped,

            conflicts
        });


    } catch (error) {

        console.error(error);


        return res.status(500).json({

            message:
                'Server error while duplicating course offerings.',

            error:
                error.message
        });
    }
};


/* =========================================================
   REQ 25
   UPDATE COURSE OFFERING
   ========================================================= */

const updateOffering = async (
    req,
    res
) => {

    try {

        const { id } =
            req.params;


        /* =====================================================
           VALIDATE OFFERING
           ===================================================== */

        if (
            !mongoose.isValidObjectId(id)
        ) {
            return res.status(400).json({
                message:
                    'Invalid course offering id.'
            });
        }


        const offering =
            await CourseOffering.findById(
                id
            );


        if (!offering) {
            return res.status(404).json({
                message:
                    'Course offering not found.'
            });
        }


        /* =====================================================
           UPDATE INSTRUCTORS
           ===================================================== */

        if (
            req.body.instructors !==
            undefined
        ) {

            const validation =
                await validateInstructors(
                    req.body.instructors
                );


            if (!validation.valid) {
                return res.status(400).json({
                    message:
                        validation.message
                });
            }





            /*
             Instructor cannot be removed if
             still assigned to one of the slots.
            */

            const slots =
                await Slot.find({

                    _id: {
                        $in:
                            offering.slots
                    },

                    instructor: {
                        $ne:
                            null
                    }
                });


            for (
                const slot
                of slots
            ) {

                const stillExists =
                    validation.instructors.some(
                        (instructorId) =>
                            String(
                                instructorId
                            ) ===
                            String(
                                slot.instructor
                            )
                    );


                if (!stillExists) {
                    return res.status(400).json({
                        message:
                            'An instructor cannot be removed while still assigned to a slot.'
                    });
                }
            }


            offering.instructors =
                validation.instructors;
        }


        /* =====================================================
           UPDATE ELIGIBLE GROUPS
           ===================================================== */

        if (
            req.body.eligibleGroups !==
            undefined
        ) {

            const validation =
                validateEligibleGroups(
                    req.body.eligibleGroups
                );


            if (!validation.valid) {
                return res.status(400).json({
                    message:
                        validation.message
                });
            }


            offering.eligibleGroups =
                validation.groups;
        }


        await offering.save();


        const result =
            await CourseOffering
                .findById(id)

                .populate(
                    'course'
                )

                .populate(
                    'term'
                )



                .populate('instructors', 'fullName email staffType courseNames majors')
                .populate({ path: 'slots', populate: { path: 'instructor', select: 'fullName email staffType courseNames majors' } });


        return res
            .status(200)
            .json(result);


    } catch (error) {

        console.error(error);


        return res.status(500).json({

            message:
                'Server error while updating course offering.',

            error:
                error.message
        });
    }
};


/* =========================================================
   REQ 25
   UPDATE SLOT
   ========================================================= */

const updateSlot = async (
    req,
    res
) => {

    try {

        const {
            id,
            slotId
        } = req.params;


        /* =====================================================
           VALIDATE OFFERING
           ===================================================== */

        if (
            !mongoose.isValidObjectId(id)
        ) {
            return res.status(400).json({
                message:
                    'Invalid course offering id.'
            });
        }


        const offering =
            await CourseOffering.findById(
                id
            );


        if (!offering) {
            return res.status(404).json({
                message:
                    'Course offering not found.'
            });
        }


        /* =====================================================
           VALIDATE SLOT
           ===================================================== */

        if (
            !mongoose.isValidObjectId(
                slotId
            )
        ) {
            return res.status(400).json({
                message:
                    'Invalid slot id.'
            });
        }


        const slot =
            await Slot.findById(
                slotId
            );


        if (!slot) {
            return res.status(404).json({
                message:
                    'Slot not found.'
            });
        }


        /* =====================================================
           SLOT MUST BELONG TO OFFERING
           ===================================================== */

        const belongsToOffering =
            offering.slots.some(
                (currentSlotId) =>
                    String(
                        currentSlotId
                    ) ===
                    String(
                        slot._id
                    )
            );


        if (!belongsToOffering) {
            return res.status(400).json({
                message:
                    'This slot does not belong to this course offering.'
            });
        }


        /* =====================================================
           MERGE OLD + NEW DATA
           ===================================================== */

        const updatedData = {

            ...slot.toObject(),

            ...req.body,

            /*
             Keep these fixed.
            */

            type:
                slot.type,

            groupNumber:
                slot.groupNumber
        };


        const validation =
            validateSlot(
                updatedData
            );


        if (!validation.valid) {
            return res.status(400).json({
                message:
                    validation.message
            });
        }


        const newSlot =
            validation.slot;


        /* =====================================================
           REQUIREMENT 25:
           CAPACITY >= ASSIGNED COUNT
           ===================================================== */

        if (
            newSlot.capacity <
            slot.assignedCount
        ) {
            return res.status(400).json({
                message:
                    `Capacity cannot be lower than the current assigned-student count of ${slot.assignedCount}.`
            });
        }


        /* =====================================================
           INSTRUCTOR MUST BELONG TO OFFERING
           ===================================================== */


        /* A lecture is taught by an instructor (Dr); a tutorial or lab by a teaching assistant. */
        setPhysicalRoom(newSlot, indexRooms(await loadRoomInventory()));

        const newSlotStaffProblem =
            await slotStaffProblem(newSlot, offering);

        if (newSlotStaffProblem) {
            return res.status(400).json({
                message: newSlotStaffProblem
            });
        }

        /* Whoever is given a slot joins this offering's teaching team automatically. */
        if (
            !instructorBelongsToOffering(
                offering,
                newSlot.instructor
            )
        ) {
            await CourseOffering.updateOne(
                { _id: offering._id },
                { $addToSet: { instructors: newSlot.instructor } }
            );
            offering.instructors.push(newSlot.instructor);
        }


        /* =====================================================
           CHECK CONFLICT
           ===================================================== */

        await withRoomWrite([slot.roomId, newSlot.roomId].filter(Boolean), async dbSession => {
            setPhysicalRoom(newSlot, indexRooms(await loadRoomInventory(dbSession)));
            const current = await Slot.findById(slot._id).session(dbSession);
            if (!current) throw new RoomAssignmentError('This slot no longer exists.');
            if (newSlot.capacity < current.assignedCount) {
                throw new RoomAssignmentError('Capacity cannot be lower than the current assigned-student count of ' + current.assignedCount + '.');
            }
            const conflict = await findConflict(offering, newSlot, slot._id, dbSession);
            if (conflict) throw new RoomAssignmentError(conflict);
            Object.assign(current, {
                day: newSlot.day,
                startTime: newSlot.startTime,
                endTime: newSlot.endTime,
                room: newSlot.room,
                roomId: newSlot.roomId,
                capacity: newSlot.capacity,
                instructor: newSlot.instructor,
            });
            await current.save({ session: dbSession });
        });
        const result =
            await Slot
                .findById(
                    slot._id
                ).populate('instructor', 'fullName email staffType courseNames majors');


        return res
            .status(200)
            .json(result);


    } catch (error) {
        if (error instanceof RoomAssignmentError) return res.status(400).json({ message: error.message });

        console.error(error);


        return res.status(500).json({

            message:
                'Server error while updating slot.',

            error:
                error.message
        });
    }
};


/* =========================================================
   REQ 26
   DELETE SLOT
   ========================================================= */

const deleteSlot = async (
    req,
    res
) => {

    try {

        const {
            id,
            slotId
        } = req.params;


        /* =====================================================
           VALIDATE OFFERING
           ===================================================== */

        if (
            !mongoose.isValidObjectId(id)
        ) {
            return res.status(400).json({
                message:
                    'Invalid course offering id.'
            });
        }


        const offering =
            await CourseOffering.findById(
                id
            );


        if (!offering) {
            return res.status(404).json({
                message:
                    'Course offering not found.'
            });
        }


        /* =====================================================
           VALIDATE SLOT
           ===================================================== */

        if (
            !mongoose.isValidObjectId(
                slotId
            )
        ) {
            return res.status(400).json({
                message:
                    'Invalid slot id.'
            });
        }


        const slot =
            await Slot.findById(
                slotId
            );


        if (!slot) {
            return res.status(404).json({
                message:
                    'Slot not found.'
            });
        }


        /* =====================================================
           CHECK OWNERSHIP
           ===================================================== */

        const belongsToOffering =
            offering.slots.some(
                (currentSlotId) =>
                    String(
                        currentSlotId
                    ) ===
                    String(
                        slot._id
                    )
            );


        if (!belongsToOffering) {
            return res.status(400).json({
                message:
                    'This slot does not belong to this course offering.'
            });
        }


        /* =====================================================
           REQUIREMENT 26:
           ASSIGNED STUDENTS BLOCK DELETION
           ===================================================== */

        if (
            slot.assignedCount > 0
        ) {
            return res.status(400).json({
                message:
                    `This slot has ${slot.assignedCount} assigned students. Move or remove them first.`
            });
        }


        /*
         Avoid leaving a published offering
         with zero slots.
        */

        if (
            offering.isPublished &&
            offering.slots.length === 1
        ) {
            return res.status(400).json({
                message:
                    'Unpublish the course offering before deleting its last slot.'
            });
        }


        /* =====================================================
           REMOVE SLOT FROM OFFERING
           ===================================================== */

        offering.slots.pull(
            slot._id
        );


        await offering.save();


        /* =====================================================
           DELETE SLOT
           ===================================================== */

        await slot.deleteOne();


        return res.status(200).json({
            message:
                'Slot deleted successfully.'
        });


    } catch (error) {

        console.error(error);


        return res.status(500).json({

            message:
                'Server error while deleting slot.',

            error:
                error.message
        });
    }
};


/* =========================================================
   REQ 26
   DELETE COURSE OFFERING
   ========================================================= */

const deleteOffering = async (
    req,
    res
) => {

    try {

        const { id } =
            req.params;


        /* =====================================================
           VALIDATE OFFERING
           ===================================================== */

        if (
            !mongoose.isValidObjectId(id)
        ) {
            return res.status(400).json({
                message:
                    'Invalid course offering id.'
            });
        }


        const offering =
            await CourseOffering.findById(
                id
            );


        if (!offering) {
            return res.status(404).json({
                message:
                    'Course offering not found.'
            });
        }


        /* =====================================================
           GET ALL OFFERING SLOTS
           ===================================================== */

        const slots =
            await Slot.find({

                _id: {
                    $in:
                        offering.slots
                }
            });


        /* =====================================================
           REQUIREMENT 26:
           CHECK ASSIGNED STUDENTS
           ===================================================== */

        const assignedStudents =
            slots.reduce(
                (total, slot) =>
                    total +
                    slot.assignedCount,
                0
            );


        if (
            assignedStudents > 0
        ) {
            return res.status(400).json({
                message:
                    'This course offering cannot be deleted because students are assigned to its slots.'
            });
        }


        /* =====================================================
           DELETE ALL SLOT DOCUMENTS
           ===================================================== */

        await Slot.deleteMany({

            _id: {
                $in:
                    offering.slots
            }
        });


        /* =====================================================
           DELETE OFFERING
           ===================================================== */

        await offering.deleteOne();


        return res.status(200).json({
            message:
                'Course offering and all its slots deleted successfully.'
        });


    } catch (error) {

        console.error(error);


        return res.status(500).json({

            message:
                'Server error while deleting course offering.',

            error:
                error.message
        });
    }
};


/* =========================================================
   REQ 27
   PUBLISH / UNPUBLISH OFFERINGS
   ========================================================= */

const setPublication = async (
    req,
    res
) => {

    try {

        const {
            offeringIds,
            isPublished
        } = req.body;


        /* =====================================================
           VALIDATE OFFERING IDS ARRAY
           ===================================================== */

        if (
            !Array.isArray(
                offeringIds
            ) ||
            offeringIds.length === 0
        ) {
            return res.status(400).json({
                message:
                    'At least one course offering id is required.'
            });
        }


        /* =====================================================
           VALIDATE BOOLEAN
           ===================================================== */

        if (
            typeof isPublished !==
            'boolean'
        ) {
            return res.status(400).json({
                message:
                    'isPublished must be true or false.'
            });
        }


        /* =====================================================
           REMOVE DUPLICATE IDS
           ===================================================== */

        const uniqueIds =
            [
                ...new Set(
                    offeringIds.map(
                        String
                    )
                )
            ];


        /* =====================================================
           VALIDATE EACH ID DIRECTLY HERE
           ===================================================== */

        for (
            const id
            of uniqueIds
        ) {

            if (
                !mongoose.isValidObjectId(
                    id
                )
            ) {
                return res.status(400).json({
                    message:
                        `Invalid course offering id: ${id}`
                });
            }
        }


        /* =====================================================
           CHECK ALL OFFERINGS EXIST
           ===================================================== */

        const offerings =
            await CourseOffering.find({

                _id: {
                    $in:
                        uniqueIds
                }
            });


        if (
            offerings.length !==
            uniqueIds.length
        ) {
            return res.status(404).json({
                message:
                    'One or more course offerings were not found.'
            });
        }


        if (isPublished) {
            const termOfferings = await CourseOffering.find({ term: { $in: offerings.map(offering => offering.term) } })
                .populate('course', 'courseCode')
                .populate({ path: 'slots', populate: { path: 'instructor', select: 'fullName' } })
                .lean();
            const conflicts = offeringConflicts(termOfferings);
            const blocking = offerings.flatMap(offering => conflicts.get(String(offering._id)) || []);
            if (blocking.length) {
                return res.status(400).json({
                    message: 'Resolve room and instructor conflicts before publishing. ' + blocking[0].message,
                    conflicts: blocking,
                });
            }
        }

        /* =====================================================
           VALIDATE EACH OFFERING BEFORE CHANGING ANYTHING
           ===================================================== */

        for (
            const offering
            of offerings
        ) {

            /* -------------------------------------------------
               PUBLISH
               ------------------------------------------------- */

            if (isPublished) {

                if (
                    offering.instructors.length ===
                    0
                ) {
                    return res.status(400).json({
                        message:
                            'A course offering cannot be published without instructors.'
                    });
                }


                if (
                    offering.eligibleGroups.length ===
                    0
                ) {
                    return res.status(400).json({
                        message:
                            'A course offering cannot be published without eligible groups.'
                    });
                }


                if (
                    offering.slots.length ===
                    0
                ) {
                    return res.status(400).json({
                        message:
                            'A course offering cannot be published without slots.'
                    });
                }
            }


            /* -------------------------------------------------
               UNPUBLISH
               ------------------------------------------------- */

            else {

                const slots =
                    await Slot.find({

                        _id: {
                            $in:
                                offering.slots
                        }
                    });


                const assignedStudents =
                    slots.reduce(
                        (total, slot) =>
                            total +
                            slot.assignedCount,
                        0
                    );


                /*
                 TEMPORARY CHECK.

                 Requirement 27 actually says:
                 block unpublishing if it would invalidate
                 an active or processed schedule.

                 Once your teammate's Schedule model is merged,
                 replace this assignedCount check with
                 a Schedule query.
                */

                if (
                    assignedStudents > 0
                ) {
                    return res.status(400).json({
                        message:
                            'This course offering cannot be unpublished because students are assigned to it.'
                    });
                }


                /*
                 LATER:

                 const usedInSchedule =
                     await Schedule.exists({
                         offering:
                             offering._id,

                         status: {
                             $in: [
                                 'active',
                                 'processed'
                             ]
                         }
                     });

                 if (usedInSchedule) {
                     return res.status(400).json({
                         message:
                             'This offering is used in an active or processed schedule.'
                     });
                 }
                */
            }
        }


        /* =====================================================
           APPLY PUBLICATION CHANGE
           ===================================================== */

        await CourseOffering.updateMany(

            {
                _id: {
                    $in:
                        uniqueIds
                }
            },

            {
                $set: {
                    isPublished
                }
            }
        );


        return res.status(200).json({

            message:
                isPublished
                    ? 'Course offering(s) published successfully.'
                    : 'Course offering(s) unpublished successfully.'
        });


    } catch (error) {

        console.error(error);


        return res.status(500).json({

            message:
                'Server error while changing publication status.',

            error:
                error.message
        });
    }
};

module.exports = {
    createOffering,
    createSlot,
    listOfferings,
    getOffering,
    duplicateOfferings,
    updateOffering,
    updateSlot,
    deleteSlot,
    deleteOffering,
    setPublication
};
