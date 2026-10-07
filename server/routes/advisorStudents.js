const express = require('express')
const requireAdvisor = require('../middleware/requireAdvisor')
const { listAdvisingStudents, getAdvisingStudent } = require('../controllers/advisorStudents')

const router = express.Router()

router.get('/', requireAdvisor, listAdvisingStudents)
router.get('/:studentId', requireAdvisor, getAdvisingStudent)

module.exports = router
