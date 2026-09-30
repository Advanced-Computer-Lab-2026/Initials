import express from 'express';
import { createTerm, updateTerm, getAllTerms} from '../controllers/termController.js';

const router = express.Router();

router.post('/', createTerm);      
router.put('/:termName', updateTerm);
router.get('/', getAllTerms);

export default router;