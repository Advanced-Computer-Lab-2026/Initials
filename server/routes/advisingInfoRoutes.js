const express = require('express')
const mongoose = require('mongoose')
const { protect } = require('../middleware/authMiddleware')
const { isAdvisor } = require('../utils/roles')
const { getLatestActions } = require('../services/studentWorkflow')
const { getAdvisingInfo } = require('../services/advisingInfoService')
const Student = require('../models/Student')
const models = { Curriculum: require('../models/Curriculum'), Course: require('../models/Course'), CourseResult: require('../models/CourseResult') }
const router = express.Router()
router.get('/:studentId', protect, async (req, res, next) => {
  try {
    // Req. 59 also permits administrators; do not broaden access to other academic records.
    if (!isAdvisor(req.user) && !['coordinator', 'administrator'].includes(req.user.role)) return res.status(403).json({ message: 'Staff access is required.' })
    res.set('Cache-Control', 'private, no-store')
    if (!mongoose.isValidObjectId(req.params.studentId)) return res.status(400).json({ message: 'A valid student record ID is required.' })
    const student = await Student.findOne({ _id: req.params.studentId, studentType: 'Advising' }).lean()
    if (!student) return res.status(404).json({ message: 'Advising student not found.' })
    const termId = req.query.termId
    if (termId && !mongoose.isValidObjectId(termId)) return res.status(400).json({ message: 'Invalid term ID.' })
    const latest = (await getLatestActions([student._id], termId)).get(String(student._id))
    return res.json(await getAdvisingInfo(student, models, latest))
  } catch (error) { next(error) }
})
module.exports = router
