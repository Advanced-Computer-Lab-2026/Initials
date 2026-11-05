const express = require('express')
const { protect } = require('../middleware/authMiddleware')
const { isAdvisor } = require('../utils/roles')
const { loadDraftStudent, getAdvisingDraft, createAdvisingDraft, saveAdvisingDraft } = require('../controllers/advisingDraftController')
const { loadSelection, getMandatorySelection, saveMandatorySelection, getEligibleCourses } = require('../controllers/mandatorySelectionController')
const { changeOptionalCourse } = require('../controllers/optionalCourseController')
const router = express.Router()

router.use(protect, (req, res, next) => {
  if (req.user.role !== 'coordinator' && !isAdvisor(req.user)) return res.status(403).json({ message: 'Only Advisors and Coordinators may manage advising drafts.' })
  next()
})
router.get('/:studentId', loadDraftStudent, getAdvisingDraft)
router.post('/:studentId', loadDraftStudent, createAdvisingDraft)
router.put('/:studentId', loadDraftStudent, saveAdvisingDraft)
router.get('/:studentId/mandatory-courses', loadDraftStudent, loadSelection, getMandatorySelection)
router.put('/:studentId/mandatory-courses', loadDraftStudent, loadSelection, saveMandatorySelection)
router.get('/:studentId/eligible-courses', loadDraftStudent, loadSelection, getEligibleCourses)
router.post('/:studentId/courses', loadDraftStudent, loadSelection, changeOptionalCourse)
router.delete('/:studentId/courses/:offeringId', loadDraftStudent, loadSelection, changeOptionalCourse)

module.exports = router
