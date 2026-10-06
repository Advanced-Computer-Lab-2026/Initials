const express = require('express');
const router = express.Router();

const {
  addAdvisor,
  findAdvisorByEmail,
  removeAdvisor,
} = require('../controllers/advisorController');

router.get('/search', findAdvisorByEmail);
router.post('/', addAdvisor);
router.delete('/remove', removeAdvisor);
router.post('/assign', assignAdvisor);
router.get('/student/:studentId', getAssignedAdvisor);

module.exports = router;