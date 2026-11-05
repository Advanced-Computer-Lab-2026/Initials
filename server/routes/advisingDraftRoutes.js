const express = require('express')
const { protect } = require('../middleware/authMiddleware')
const { isAdvisor } = require('../utils/roles')
const { loadDraftStudent, getAdvisingDraft, createAdvisingDraft } = require('../controllers/advisingDraftController')
const { loadSelection, getMandatorySelection, saveMandatorySelection } = require('../controllers/mandatorySelectionController')
const router = express.Router()

router.use(protect, (req, res, next) => {
  if (req.user.role !== 'coordinator' && !isAdvisor(req.user)) return res.status(403).json({ message: 'Only Advisors and Coordinators may create advising drafts.' })
  next()
})
router.get('/:studentId', loadDraftStudent, getAdvisingDraft)
router.post('/:studentId', loadDraftStudent, createAdvisingDraft)
router.get('/:studentId/mandatory-courses', loadDraftStudent, loadSelection, getMandatorySelection)
router.put('/:studentId/mandatory-courses', loadDraftStudent, loadSelection, saveMandatorySelection)

module.exports = router
