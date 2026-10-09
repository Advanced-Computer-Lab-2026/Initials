const router = require('express').Router();
const { protect, authorizeRoles } = require('../middleware/authMiddleware');
const { getTeachingFor } = require('../services/teachingStaff');

// The courses and sessions of the signed-in instructor or teaching assistant.
router.get('/me', protect, authorizeRoles('ta', 'dr'), async (req, res, next) => {
  try {
    res.json({ courses: await getTeachingFor(req.user) });
  } catch (error) { next(error); }
});

module.exports = router;
