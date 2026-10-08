const Course = require('../models/Course');
const { majors: COURSE_MAJORS } = require('../../shared/academicOptions.json');

// Turns any error into a response the frontend form can show
const sendError = (res, error, action) => {
    if (
        error.name === 'ValidationError' ||
        error.name === 'CastError'
    ) {
        return res.status(400).json({
            message: error.message
        });
    }

    if (error.code === 11000) {
        const field =
            Object.keys(
                error.keyPattern || {}
            )[0];

        if (field === 'courseCode') {
            return res.status(400).json({
                message:
                    'Course code already exists.'
            });
        }

        return res.status(400).json({
            message:
                `Duplicate value for "${field}". Check the courses collection for a leftover index.`
        });
    }

    return res.status(500).json({
        message:
            `Server error ${action} course.`,
        error:
            error.message
    });
};


// Every prerequisite id must belong to an existing course
const prerequisitesExist = async (
    ids = []
) => {
    if (!ids.length) {
        return true;
    }

    const found =
        await Course.countDocuments({
            _id: {
                $in: ids
            }
        });

    return (
        found ===
        new Set(
            ids.map(String)
        ).size
    );
};


// Validate multiple majors
const validateMajors = (
    facultyMajor
) => {
    if (
        !Array.isArray(
            facultyMajor
        ) ||
        facultyMajor.length === 0
    ) {
        return {
            valid: false,
            message:
                'At least one major is required.'
        };
    }

    const cleanedMajors = [
        ...new Set(
            facultyMajor
                .map((major) =>
                    String(
                        major || ''
                    ).trim()
                )
                .filter(Boolean)
        )
    ];

    if (
        cleanedMajors.length === 0
    ) {
        return {
            valid: false,
            message:
                'At least one valid major is required.'
        };
    }

    if (cleanedMajors.some((major) => !COURSE_MAJORS.includes(major))) {
        return { valid: false, message: 'Course majors must be CS or DMET.' };
    }

    return {
        valid: true,
        majors: cleanedMajors
    };
};


// Validate multiple offering seasons
const validateSeasons = (
    offeringSeason
) => {
    if (
        !Array.isArray(
            offeringSeason
        ) ||
        offeringSeason.length === 0
    ) {
        return {
            valid: false,
            message:
                'At least one offering season is required.'
        };
    }

    const allowedSeasons = [
        'Winter',
        'Spring',
        'Summer'
    ];

    const cleanedSeasons = [
        ...new Set(
            offeringSeason.map(
                (season) =>
                    String(
                        season || ''
                    ).trim()
            )
        )
    ];

    const invalidSeason =
        cleanedSeasons.find(
            (season) =>
                !allowedSeasons.includes(
                    season
                )
        );

    if (invalidSeason) {
        return {
            valid: false,
            message:
                `Invalid offering season: ${invalidSeason}.`
        };
    }

    return {
        valid: true,
        seasons: cleanedSeasons
    };
};


const createCourse = async (
    req,
    res
) => {
    try {
        const {
            courseCode,
            name,
            creditHours,
            lectureHours = 0,
            tutorialHours = 0,
            labHours = 0,
            courseType,
            facultyMajor,
            recommendedSemester,
            offeringSeason,
            prerequisites = []
        } = req.body;


        const existingCourse =
            await Course.findOne({
                courseCode
            });

        if (existingCourse) {
            return res.status(400).json({
                message:
                    'Course code already exists.'
            });
        }


        const majorValidation =
            validateMajors(
                facultyMajor
            );

        if (
            !majorValidation.valid
        ) {
            return res.status(400).json({
                message:
                    majorValidation.message
            });
        }


        const seasonValidation =
            validateSeasons(
                offeringSeason
            );

        if (
            !seasonValidation.valid
        ) {
            return res.status(400).json({
                message:
                    seasonValidation.message
            });
        }


        if (
            !Array.isArray(
                prerequisites
            )
        ) {
            return res.status(400).json({
                message:
                    'Prerequisites must be an array.'
            });
        }


        if (
            !(
                await prerequisitesExist(
                    prerequisites
                )
            )
        ) {
            return res.status(400).json({
                message:
                    'One or more prerequisites do not exist.'
            });
        }


        const newCourse =
            await Course.create({
                courseCode,
                name,
                creditHours,
                lectureHours,
                tutorialHours,
                labHours,
                courseType,

                facultyMajor:
                    majorValidation.majors,

                recommendedSemester,

                offeringSeason:
                    seasonValidation.seasons,

                prerequisites
            });


        res.status(201).json(
            newCourse
        );

    } catch (error) {
        sendError(
            res,
            error,
            'creating'
        );
    }
};


const getAllCourses = async (
    req,
    res
) => {
    try {
        const courses =
            await Course.find()
                .populate(
                    'prerequisites',
                    'courseCode name'
                )
                .sort({
                    recommendedSemester: 1,
                    courseCode: 1
                });

        res.status(200).json(
            courses
        );

    } catch (error) {
        sendError(
            res,
            error,
            'fetching'
        );
    }
};


const updateCourse = async (
    req,
    res
) => {
    try {
        const {
            courseCode
        } = req.params;


        // The course code identifies the course,
        // so it cannot be changed here
        const {
            courseCode: _ignored,
            _id,
            ...updates
        } = req.body;


        const course =
            await Course.findOne({
                courseCode
            });


        if (!course) {
            return res.status(404).json({
                message:
                    'Course not found.'
            });
        }


        if (
            updates.facultyMajor !==
            undefined
        ) {
            const majorValidation =
                validateMajors(
                    updates.facultyMajor
                );

            if (
                !majorValidation.valid
            ) {
                return res.status(400).json({
                    message:
                        majorValidation.message
                });
            }

            updates.facultyMajor =
                majorValidation.majors;
        }


        if (
            updates.offeringSeason !==
            undefined
        ) {
            const seasonValidation =
                validateSeasons(
                    updates.offeringSeason
                );

            if (
                !seasonValidation.valid
            ) {
                return res.status(400).json({
                    message:
                        seasonValidation.message
                });
            }

            updates.offeringSeason =
                seasonValidation.seasons;
        }


        if (
            updates.prerequisites !==
            undefined
        ) {
            if (
                !Array.isArray(
                    updates.prerequisites
                )
            ) {
                return res.status(400).json({
                    message:
                        'Prerequisites must be an array.'
                });
            }


            if (
                updates.prerequisites
                    .map(String)
                    .includes(
                        String(
                            course._id
                        )
                    )
            ) {
                return res.status(400).json({
                    message:
                        'A course cannot be its own prerequisite.'
                });
            }


            if (
                !(
                    await prerequisitesExist(
                        updates.prerequisites
                    )
                )
            ) {
                return res.status(400).json({
                    message:
                        'One or more prerequisites do not exist.'
                });
            }
        }


        course.set(
            updates
        );


        const updatedCourse =
            await course.save();


        res.status(200).json(
            updatedCourse
        );

    } catch (error) {
        sendError(
            res,
            error,
            'updating'
        );
    }
};


const deleteCourse = async (
    req,
    res
) => {
    try {
        const {
            courseCode
        } = req.params;


        const course =
            await Course.findOne({
                courseCode
            });


        if (!course) {
            return res.status(404).json({
                message:
                    'Course not found.'
            });
        }


        // Don't leave other courses pointing
        // at a deleted prerequisite
        const dependent =
            await Course.findOne({
                prerequisites:
                    course._id
            });


        if (dependent) {
            return res.status(400).json({
                message:
                    `Cannot delete ${courseCode}: it is a prerequisite of ${dependent.courseCode}.`
            });
        }


        await course.deleteOne();


        res.status(200).json({
            message:
                'Course successfully deleted.'
        });

    } catch (error) {
        sendError(
            res,
            error,
            'deleting'
        );
    }
};


module.exports = {
    createCourse,
    getAllCourses,
    updateCourse,
    deleteCourse
};