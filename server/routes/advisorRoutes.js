const express = require('express');
const router = express.Router();

const {
  addAdvisor,
  findAdvisorByEmail,
} = require('../controllers/advisorController');

router.get('/search', findAdvisorByEmail);
router.post('/', addAdvisor);

module.exports = router;