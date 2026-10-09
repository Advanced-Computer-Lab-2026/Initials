const express = require('express');
const { createTerm, updateTerm, getAllTerms, setCurrentTerm } = require('../controllers/termController');

const router = express.Router();

router.post('/', createTerm);      
router.put('/:id', updateTerm);
router.patch('/:id/current', setCurrentTerm);
router.get('/', getAllTerms);

module.exports = router;