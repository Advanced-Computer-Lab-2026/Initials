// Single list of notification event names (Sprint 2, Req. 117-121).
// Groups A, B, C and D call emitNotification('<EVENT_NAME>', payload) from
// services/notificationDispatcher.js when something happens. Add a new event
// here, never a string made up inside a controller, so names stay in one place.
//
// payload fields (all optional unless the event needs them):
//   studentId   _id of the student the event is about
//   advisorId   _id of the advisor; defaults to the student's assigned advisor
//   studentName shown in staff messages; defaults to the student's full name
//   details     short extra text added to the message, e.g. "Approved"
//   dedupeKey   same key for the same recipient = delivered only once
//   link        client path to open on click, e.g. '/students/123' (overrides the event's link)
//
// audience: who receives it. studentTypes: which students it applies to
// (Req. 117 says only events relevant to the student's type are sent).
// email: also send an email besides the in-app notification.
// link: client page opened when the notification is clicked. Leave it out when no
// page for that event exists yet: a click then only marks it read. A caller can
// also pass payload.link (must start with "/") to point at one exact page.

const ADVISING = ['Advising'];
const NORMAL = ['Normal'];
const BOTH = ['Normal', 'Advising'];

const withDetails = (text, p) => (p.details ? `${text} ${p.details}` : text);
const who = (p) => p.studentName || 'A student';

const EVENTS = {
  PLAN_EXTRA_HOURS_PENDING: {
    audience: 'coordinator', title: 'Graduation-plan extra hours',
    message: p => withDetails(`${who(p)}'s plan needs your approval.`, p),
  },
  PLAN_EXTRA_HOURS_DECIDED: {
    audience: 'advisor', title: 'Graduation-plan extra-hours decision',
    message: p => withDetails(`${who(p)}'s graduation-plan extra hours were reviewed.`, p),
  },
  // ---- Student notifications (Req. 117) ----
  SWAP_OPENED: {
    audience: 'student',
    studentTypes: NORMAL,
    title: 'Schedule swap request opened',
    message: (p) => withDetails('Your group-based schedule swap request is open.', p),
    link: '/student/swap-request',
  },
  SWAP_COMPLETED: {
    audience: 'student',
    studentTypes: NORMAL,
    title: 'Schedule swap completed',
    message: (p) => withDetails('Your group-based schedule swap was completed.', p),
    link: '/student/schedule',
  },
  ADVISING_REVIEW_READY: {
    audience: 'student',
    studentTypes: ADVISING,
    title: 'Schedule ready for your review',
    message: (p) => withDetails('Your schedule is ready for review.', p),
    link: '/student/schedule',
  },
  SLOT_CHANGE_DECIDED: {
    audience: 'student',
    studentTypes: ADVISING,
    title: 'Slot-change request decided',
    message: (p) => withDetails('Your slot-change request has a decision.', p),
    link: '/student/slot-change-requests',
  },
  SCHEDULE_PROCESSED: {
    audience: 'student',
    studentTypes: BOTH,
    title: 'Schedule processed',
    message: (p) => withDetails('Your schedule has been processed.', p),
    link: '/student/schedule',
  },
  SCHEDULE_REOPENED: {
    audience: 'student',
    studentTypes: ADVISING,
    title: 'Schedule reopened',
    message: (p) => withDetails('Your schedule was reopened for changes.', p),
    link: '/student/schedule',
  },
  EXTRA_HOURS_DECIDED: {
    audience: 'student',
    studentTypes: ADVISING,
    title: 'Extra-hours request decided',
    message: (p) => withDetails('Your extra-hours request has a decision.', p),
    link: '/student/extra-hours',
  },
  PAYMENT_UPDATED: {
    audience: 'student',
    studentTypes: ADVISING,
    title: 'Payment update',
    message: (p) => withDetails('There is an update on your payment.', p),
    link: '/payments?view=history',
  },
  FINANCIAL_RECORD_UPDATED: {
    audience: 'coordinator',
    title: 'Financial record updated',
    message: (p) => withDetails(`${who(p)}: extra-hours financial update.`, p),
    link: '/extra-hours-financial-records',
  },
  CHARGE_DEFERRED: {
    audience: 'student',
    studentTypes: ADVISING,
    title: 'Charge deferred',
    message: (p) => withDetails('A charge was deferred to the next installment.', p),
    link: '/payments?view=history',
  },
  REFUND_ISSUED: {
    audience: 'student',
    studentTypes: ADVISING,
    title: 'Refund issued',
    message: (p) => withDetails('A refund was issued for your account.', p),
    link: '/wallet',
  },
  GRADUATION_PLAN_DECIDED: {
    audience: 'student',
    studentTypes: ADVISING,
    title: 'Graduation plan decision',
    message: (p) => withDetails('Your graduation plan has a decision.', p),
    link: '/graduation-plan',
  },
  EXIT_EXAM_DECIDED: {
    audience: 'student',
    studentTypes: ADVISING,
    title: 'Exit-exam decision',
    message: (p) => withDetails('Your exit-exam request has a decision.', p),
    link: '/graduation-plan',
  },

  // ---- Probation warning (Req. 118): in-app and email ----
  PROBATION_WARNING: {
    audience: 'student',
    studentTypes: ADVISING,
    email: true,
    title: 'Academic probation warning',
    message: () =>
      'You have remained on probation for two consecutive semesters. If you do not leave ' +
      'probation in the following semester, you may be exposed to termination from the university.',
  },

  // ---- Advisor notifications (Req. 119) ----
  ADVISOR_ASSIGNED: {
    audience: 'advisor',
    title: 'New advising student assigned',
    message: (p) => `${who(p)} was assigned to you.`,
    link: '/advisor/students',
  },
  SLOT_CHANGE_SUBMITTED: {
    audience: 'advisor',
    title: 'Slot-change request submitted',
    message: (p) => `${who(p)} submitted a slot-change request.`,
    link: '/advisor/slot-change-requests',
  },
  SLOT_CHANGE_WITHDRAWN: {
    audience: 'advisor',
    title: 'Slot-change request withdrawn',
    message: (p) => `${who(p)} withdrew a slot-change request.`,
    link: '/advisor/slot-change-requests',
  },

  // ---- Coordinator notifications (Req. 120) ----
  GRADUATION_PLAN_SUBMITTED: {
    audience: 'coordinator',
    title: 'Graduation plan submitted',
    message: (p) => withDetails(`${who(p)}'s graduation plan was submitted.`, p),
    link: '/coordinator/graduation-plans',
  },
  EXIT_EXAM_REQUESTED: {
    audience: 'coordinator',
    title: 'Exit-exam request needs action',
    message: (p) => withDetails(`${who(p)}'s exit-exam request needs your action.`, p),
    link: '/coordinator/exit-exams',
  },
  MANDATORY_REMOVAL_REQUESTED: {
    audience: 'coordinator',
    title: 'Mandatory-course removal needs action',
    message: (p) => withDetails(`${who(p)}'s mandatory-course removal request needs your action.`, p),
    link: '/coordinator/mandatory-removals',
  },
  EXTRA_HOURS_REQUESTED: {
    audience: 'coordinator',
    title: 'Extra-hours request needs action',
    message: (p) => withDetails(`${who(p)}'s extra-hours request needs your action.`, p),
    link: '/coordinator/extra-hours',
  },
  FINANCIAL_REVERSAL_REQUESTED: {
    audience: 'coordinator',
    title: 'Financial-reversal request needs action',
    message: (p) => withDetails(`${who(p)}'s financial-reversal request needs your action.`, p),
    link: '/students',
  },

  // ---- Advisor / Coordinator reminder (Req. 121): in-app and email ----
  // Summaries target one advisor or all coordinators, with a key per deadline window.
  ADVISING_DEADLINE_REMINDER: {
    audience: 'advisor',
    alsoNotify: 'coordinator',
    email: true,
    title: 'Advising deadline approaching',
    message: (p) => withDetails(Number.isInteger(p.openCount)
      ? `${p.openCount} advising schedule${p.openCount === 1 ? '' : 's'} remain${p.openCount === 1 ? 's' : ''} open.`
      : `${who(p)}'s schedule is still open before the advising deadline.`, p),
    link: '/advisor/students',
  },
};

module.exports = { EVENTS, EVENT_NAMES: Object.keys(EVENTS) };
