import Course from '../models/Course.js';

// Turns any error into a response the frontend form can show
const sendError = (res, error, action) => {
    if (error.name === 'ValidationError' || error.name === 'CastError') {
        return res.status(400).json({ message: error.message });
    }
    if (error.code === 11000) {
        const field = Object.keys(error.keyPattern || {})[0];
        if (field === 'courseCode') {
            return res.status(400).json({ message: 'Course code already exists.' });
        }
        return res.status(400).json({
            message: `Duplicate value for "${field}". Check the courses collection for a leftover index.`
        });
    }
    return res.status(500).json({ message: `Server error ${action} course.`, error: error.message });
};

// Every prerequisite id must belong to an existing course
const prerequisitesExist = async (ids = []) => {
    if (!ids.length) return true;
    const found = await Course.countDocuments({ _id: { $in: ids } });
    return found === new Set(ids.map(String)).size;
};

const createCourse = async (req, res) => {
    try {
        const {
            courseCode, name, creditHours, courseType, facultyMajor,
            recommendedSemester, offeringSeason, prerequisites
        } = req.body;

        const existingCourse = await Course.findOne({ courseCode });
        if (existingCourse) {
            return res.status(400).json({ message: 'Course code already exists.' });
        }
        if (!(await prerequisitesExist(prerequisites))) {
            return res.status(400).json({ message: 'One or more prerequisites do not exist.' });
        }

        const newCourse = await Course.create({
            courseCode, name, creditHours, courseType, facultyMajor,
            recommendedSemester, offeringSeason, prerequisites
        });

        res.status(201).json(newCourse);
    } catch (error) {
        sendError(res, error, 'creating');
    }
};

const getAllCourses = async (req, res) => {
    try {
        const courses = await Course.find()
            .populate('prerequisites', 'courseCode name')
            .sort({ recommendedSemester: 1, courseCode: 1 });
        res.status(200).json(courses);
    } catch (error) {
        sendError(res, error, 'fetching');
    }
};

const updateCourse = async (req, res) => {
    try {
        const { courseCode } = req.params;
        // The code identifies the course, so it can't be changed through the body
        const { courseCode: _ignored, _id, ...updates } = req.body;

        const course = await Course.findOne({ courseCode });
        if (!course) {
            return res.status(404).json({ message: 'Course not found.' });
        }

        if (updates.prerequisites) {
            if (updates.prerequisites.map(String).includes(String(course._id))) {
                return res.status(400).json({ message: 'A course cannot be its own prerequisite.' });
            }
            if (!(await prerequisitesExist(updates.prerequisites))) {
                return res.status(400).json({ message: 'One or more prerequisites do not exist.' });
            }
        }

        course.set(updates);
        const updatedCourse = await course.save(); // runs the schema validators
        res.status(200).json(updatedCourse);
    } catch (error) {
        sendError(res, error, 'updating');
    }
};

const deleteCourse = async (req, res) => {
    try {
        const { courseCode } = req.params;

        const course = await Course.findOne({ courseCode });
        if (!course) {
            return res.status(404).json({ message: 'Course not found.' });
        }

        // Don't leave other courses pointing at a deleted prerequisite
        const dependent = await Course.findOne({ prerequisites: course._id });
        if (dependent) {
            return res.status(400).json({
                message: `Cannot delete ${courseCode}: it is a prerequisite of ${dependent.courseCode}.`
            });
        }

        await course.deleteOne();
        res.status(200).json({ message: 'Course successfully deleted.' });
    } catch (error) {
        sendError(res, error, 'deleting');
    }
};

export { createCourse, getAllCourses, updateCourse, deleteCourse };