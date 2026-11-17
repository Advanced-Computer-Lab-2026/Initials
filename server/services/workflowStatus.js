// Workflow status is derived from the latest completed workflow action.
// It is never stored on the student, so nobody can overwrite it manually.

const { STUDENT_TYPES } = require('../utils/enums');

const WORKFLOWS = {
  Normal: {
    initial: { status: null, blockingStep: 'Schedule assignment' },
    actions: {
      DRAFT_SAVED: { status: 'Draft', blockingStep: 'Staff completes bachelor schedule' },
      SCHEDULE_ASSIGNED: { status: 'Schedule Assigned', blockingStep: null },
      SWAP_REQUESTED: { status: 'Swap Request Open', blockingStep: 'Swap request completion' },
      SWAP_COMPLETED: { status: 'Swap Completed', blockingStep: null },
      SWAP_WITHDRAWN: { status: 'Swap Withdrawn', blockingStep: null },
      SWAP_EXPIRED: { status: 'Swap Expired', blockingStep: null },
    },
  },
  Advising: {
    initial: { status: 'Not Started', blockingStep: 'Advisor drafts schedule' },
    actions: {
      DRAFT_SAVED: { status: 'Draft', blockingStep: 'Advisor sends schedule for student review' },
      SENT_FOR_REVIEW: { status: 'Ready for Student Review', blockingStep: 'Student reviews schedule' },
      REVIEW_WITHDRAWN: { status: 'Draft', blockingStep: 'Advisor revises schedule' },
      CHANGE_REQUESTED: { status: 'Change Request Pending', blockingStep: 'Advisor handles change request' },
      SLOT_CHANGE_APPROVED: { status: 'Ready for Student Review', blockingStep: 'Student reviews updated schedule' },
      SLOT_CHANGE_REJECTED: { status: 'Ready for Student Review', blockingStep: 'Student reviews schedule' },
      SLOT_CHANGES_PENDING: { status: 'Change Request Pending', blockingStep: 'Advisor handles remaining change requests' },
      STUDENT_ACCEPTED: { status: 'Pending Approval', blockingStep: 'Schedule approval' },
      APPROVED: { status: 'Awaiting Payment Choice', blockingStep: 'Student chooses payment option' },
      PAYMENT_DEFERRED: { status: 'Deferred to Next Installment', blockingStep: 'Next installment payment' },
      PAYMENT_CHOSEN: { status: 'Ready to Process', blockingStep: 'Administration processes schedule' },
      PROCESSED: { status: 'Processed', blockingStep: null },
      REOPENED: { status: 'Reopened', blockingStep: 'Advisor revises schedule' },
    },
  },
};

const ALL_ACTIONS = STUDENT_TYPES.flatMap((type) => Object.keys(WORKFLOWS[type].actions));

function isValidAction(studentType, action) {
  return Boolean(WORKFLOWS[studentType]?.actions[action]);
}

// latestAction is the most recent completed action for the student, or undefined.
function getWorkflowState(studentType, latestAction) {
  const workflow = WORKFLOWS[studentType];
  return workflow.actions[latestAction] || workflow.initial;
}

function getStatuses(studentType) {
  const { initial, actions } = WORKFLOWS[studentType];
  const statuses = [initial.status, ...Object.values(actions).map((a) => a.status)];
  return [...new Set(statuses.filter(Boolean))];
}

function getBlockingSteps() {
  return [...new Set(Object.values(WORKFLOWS).flatMap(({ initial, actions }) =>
    [initial, ...Object.values(actions)].map((state) => state.blockingStep || 'None')
  ))];
}

module.exports = { STUDENT_TYPES, ALL_ACTIONS, isValidAction, getWorkflowState, getStatuses, getBlockingSteps };
