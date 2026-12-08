const express = require('express');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');
const c = require('../controllers/evaluationController');

const router = express.Router();
const staff = authorizeRoles('dr', 'ta');
const student = authorizeRoles('student');

router.use(protect);

router.get('/', c.listEvaluations);                                       // staff + students
router.post('/', staff, c.createEvaluation);                              // create + generate slots
router.get('/:id', c.getEvaluation);                                      // staff + enrolled students
router.post('/:id/slots', staff, c.addSlots);                             // add more slots
router.get('/:id/dashboard', staff, c.getDashboard);                      // bookings, teams, students without team
router.post('/:id/reminders', staff, c.sendReminders);                    // remind unbooked teams
router.get('/:id/teams/:teamId/alternatives', staff, c.getTeamAlternatives); // free slots for every member of a team
router.delete('/:id/teams/:teamId/booking', staff, c.staffCancelBooking); // staff cancel with reason + offered slots
router.post('/:id/teams', student, c.saveTeam);                           // leader saves the roster
router.get('/:id/common-slots', student, c.getCommonSlots);               // free / busy / taken / yours
router.post('/:id/booking', student, c.bookOrMove);                       // book or move
router.delete('/:id/booking', student, c.cancelMyBooking);                // leader cancels

module.exports = router;