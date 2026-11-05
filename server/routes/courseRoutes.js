const express = require('express');
const { createCourse, getAllCourses, updateCourse, deleteCourse } = require('../controllers/courseController');
const { importCourses } = require('../controllers/courseImportController');

const router = express.Router();

router.post('/import', importCourses); // Req 128 (keep above the /:courseCode routes)
router.post('/', createCourse);
router.get('/', getAllCourses);
router.put('/:courseCode', updateCourse);
router.delete('/:courseCode', deleteCourse);

module.exports = router;