const express = require('express')
const { protect } = require('../middleware/authMiddleware')
const requireAdvisor = require('../middleware/requireAdvisor')
const { listAdvisingStudents, getAdvisingStudent } = require('../controllers/advisorStudents')

const router = express.Router()

router.get('/', protect, requireAdvisor, listAdvisingStudents)
router.get('/:studentId', protect, requireAdvisor, getAdvisingStudent)

module.exports = router
