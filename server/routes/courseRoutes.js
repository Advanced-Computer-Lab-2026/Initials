import express from 'express';
import { createCourse, getAllCourses, updateCourse, deleteCourse } from '../controllers/courseController.js'; // MUST include .js

const router = express.Router();

router.post('/', createCourse);
router.get('/', getAllCourses);
router.put('/:courseCode', updateCourse);
router.delete('/:courseCode', deleteCourse);

export default router;