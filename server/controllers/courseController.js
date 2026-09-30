import Course from '../models/Course.js';

const createCourse = async (req, res) => {
    try {
        const { courseCode, name, creditHours, courseType, facultyMajor, recommendedSemester, prerequisites } = req.body;
        
        const existingCourse = await Course.findOne({ courseCode });
        if (existingCourse) {
            return res.status(400).json({ message: "Course code already exists." });
        }

        const newCourse = await Course.create({
            courseCode, name, creditHours, courseType, facultyMajor, recommendedSemester, prerequisites
        });
        
        res.status(201).json(newCourse);
    } catch (error) {
        res.status(500).json({ message: "Server error creating course.", error: error.message });
    }
};

const getAllCourses = async (req, res) => {
    try {
        const courses = await Course.find().populate('prerequisites', 'courseCode name');
        res.status(200).json(courses);
    } catch (error) {
        res.status(500).json({ message: "Server error fetching courses.", error: error.message });
    }
};

const updateCourse = async (req, res) => {
    try {
        const { courseCode } = req.params; 
        const updatedCourse = await Course.findOneAndUpdate(
            { courseCode }, 
            req.body, 
            { 
                new: true, // Forces MongoDB to return the newly updated data
                runValidators: true // Forces Mongoose to re-check schema rules
            }
        );

        if (!updatedCourse) {
            return res.status(404).json({ message: "Course not found." });
        }
        res.status(200).json(updatedCourse);
    } catch (error) {
        res.status(500).json({ message: "Server error updating course.", error: error.message });
    }
};

const deleteCourse = async (req, res) => {
    try {
        const { courseCode } = req.params;
        const deletedCourse = await Course.findOneAndDelete({ courseCode });
        
        if (!deletedCourse) {
            return res.status(404).json({ message: "Course not found." });
        }
        res.status(200).json({ message: "Course successfully deleted." });
    } catch (error) {
        res.status(500).json({ message: "Server error deleting course.", error: error.message });
    }
};

// CORRECTED: ES Module export to match the import at the top
export {
    createCourse,
    getAllCourses,
    updateCourse,
    deleteCourse
};