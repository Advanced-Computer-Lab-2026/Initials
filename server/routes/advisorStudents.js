const express = require('express')
const requireAdvisor = require('../middleware/requireAdvisor')
const { listAdvisingStudents } = require('../controllers/advisorStudents')

const router = express.Router()

router.get('/', requireAdvisor, listAdvisingStudents)

module.exports = router
