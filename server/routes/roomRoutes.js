const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { getRooms, getSlotOptions, getRoomAvailability } = require('../controllers/roomAvailabilityController');

// Feature 02: Room Availability. Open to every signed-in portal user (students and staff).
// Read-only: there is no booking, approval or cancellation.
const router = express.Router();

router.use(protect);

router.get('/', getRooms);
router.get('/slot-options', getSlotOptions);
router.get('/availability', getRoomAvailability);

module.exports = router;
