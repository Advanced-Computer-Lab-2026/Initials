const router = require('express').Router();
const Instructor = require('../models/Instructor');

router.get('/', async (_req, res, next) => {
  try {
    res.json(await Instructor.find().select('fullName email staffType courseNames majors').sort({ fullName: 1 }).lean());
  } catch (error) { next(error); }
});

module.exports = router;
