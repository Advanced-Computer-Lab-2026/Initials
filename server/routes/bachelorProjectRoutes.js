const express = require('express')
const { protect } = require('../middleware/authMiddleware')
const { isAdvisor } = require('../utils/roles')
const { loadStudent, getBachelorProject, saveBachelorProject, saveNormalBachelorPlan } = require('../controllers/bachelorProjectController')
const router = express.Router()

router.use(protect, (req, res, next) => {
  if (req.user.role !== 'coordinator' && !isAdvisor(req.user)) {
    return res.status(403).json({ message: 'Only Advisors and Coordinators may manage bachelor projects.' })
  }
  next()
})
router.get('/:studentId', loadStudent, getBachelorProject)
router.put('/:studentId', loadStudent, saveBachelorProject)
router.put('/:studentId/semester-plan', loadStudent, saveNormalBachelorPlan)

module.exports = router
