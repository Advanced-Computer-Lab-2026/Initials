const express = require('express');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');
const c = require('../controllers/evaluationController');

const router = express.Router();
const staff = authorizeRoles('dr', 'ta');
const ta = authorizeRoles('ta');
const student = authorizeRoles('student');

router.use(protect);

router.get('/', c.listEvaluations);                                       // staff + students
router.post('/', ta, c.createEvaluation);                                 // legacy evaluation creation
router.get('/:id', c.getEvaluation);                                      // staff + enrolled students
router.post('/:id/slots', ta, c.addSlots);                                // add more slots
router.get('/:id/dashboard', staff, c.getDashboard);                      // bookings, teams, students without team
router.post('/:id/reminders', ta, c.sendReminders);                       // remind booked teams
router.get('/:id/teams/:teamId/alternatives', staff, c.getTeamAlternatives); // free slots for every member of a team
router.get('/:id/teams/:teamId/suggestions', staff, c.getTeamSuggestions);   // new times to add where the whole team is free
router.delete('/:id/teams/:teamId/booking', ta, c.staffCancelBooking);    // TA cancel with reason + offered slots
router.post('/:id/teams', student, c.saveTeam);                           // leader saves the roster
router.get('/:id/common-slots', student, c.getCommonSlots);               // free / busy / taken / yours
router.post('/:id/booking', student, c.bookOrMove);                       // book or move
router.delete('/:id/booking', student, c.cancelMyBooking);                // leader cancels
router.post('/:id/slot-request', student, c.requestMoreSlots);           // team with no common time asks staff for more slots

module.exports = router;
