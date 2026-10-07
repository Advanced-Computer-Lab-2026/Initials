const express = require('express');
const { createTerm, updateTerm, getAllTerms} = require('../controllers/termController');

const router = express.Router();

router.post('/', createTerm);      
router.put('/:id', updateTerm);
router.get('/', getAllTerms);

module.exports = router;