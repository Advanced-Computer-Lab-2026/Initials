import express from 'express';
import { createCourse, getAllCourses, updateCourse, deleteCourse } from '../controllers/courseController.js';
import { importCourses } from '../controllers/courseImportController.js';

const router = express.Router();

router.post('/import', importCourses); // Req 128 (keep above the /:courseCode routes)
router.post('/', createCourse);
router.get('/', getAllCourses);
router.put('/:courseCode', updateCourse);
router.delete('/:courseCode', deleteCourse);

export default router;