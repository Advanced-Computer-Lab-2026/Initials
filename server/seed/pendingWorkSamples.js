// Sample data for the pending-work and schedule-history seed (reqs 122 and 123).
// Pure data, so tests can check it without a database.
// Each entry is [first name, last name, workflow actions completed so far, advisor email or null].
// The last action decides the status (see services/workflowStatus.js); no actions means the initial state.

const advisors = [
  { fullName: 'Dr. Sara Adel', email: 'sara.adel@guc.edu.eg' },
  { fullName: 'Dr. Ahmed Fathy', email: 'ahmed.fathy@guc.edu.eg' },
];

const NORMAL = [
  ['Hana', 'Zaki', []],
  ['Tarek', 'Nabil', ['SCHEDULE_ASSIGNED']],
  ['Dina', 'Fouad', ['SCHEDULE_ASSIGNED', 'SWAP_REQUESTED']],
  ['Amr', 'Lotfy', ['SCHEDULE_ASSIGNED', 'SWAP_REQUESTED', 'SWAP_COMPLETED']],
  ['Salma', 'Reda', ['SCHEDULE_ASSIGNED', 'SWAP_REQUESTED', 'SWAP_WITHDRAWN']],
  ['Ziad', 'Hegazy', ['SCHEDULE_ASSIGNED', 'SWAP_REQUESTED', 'SWAP_EXPIRED']],
  ['Dalia', 'Nour', ['DRAFT_SAVED']],
];

const ADVISING = [
  ['Rana', 'Essam', [], null],
  ['Fares', 'Wahba', ['DRAFT_SAVED'], 'sara.adel@guc.edu.eg'],
  ['Jana', 'Shokry', ['DRAFT_SAVED', 'SENT_FOR_REVIEW'], 'sara.adel@guc.edu.eg'],
  ['Adam', 'Mourad', ['DRAFT_SAVED', 'SENT_FOR_REVIEW', 'CHANGE_REQUESTED'], 'ahmed.fathy@guc.edu.eg'],
  ['Malak', 'Tawfik', ['DRAFT_SAVED', 'SENT_FOR_REVIEW', 'STUDENT_ACCEPTED'], 'ahmed.fathy@guc.edu.eg'],
  ['Seif', 'Barakat', ['DRAFT_SAVED', 'SENT_FOR_REVIEW', 'STUDENT_ACCEPTED', 'APPROVED'], 'sara.adel@guc.edu.eg'],
  ['Habiba', 'Sedky', ['DRAFT_SAVED', 'SENT_FOR_REVIEW', 'STUDENT_ACCEPTED', 'APPROVED', 'PAYMENT_DEFERRED'], null],
  ['Yara', 'Gamal', ['DRAFT_SAVED', 'SENT_FOR_REVIEW', 'STUDENT_ACCEPTED', 'APPROVED', 'PAYMENT_CHOSEN'], 'ahmed.fathy@guc.edu.eg'],
  ['Mazen', 'Anwar', ['DRAFT_SAVED', 'SENT_FOR_REVIEW', 'STUDENT_ACCEPTED', 'APPROVED', 'PAYMENT_CHOSEN', 'PROCESSED'], 'sara.adel@guc.edu.eg'],
  ['Lina', 'Ragab', ['DRAFT_SAVED', 'SENT_FOR_REVIEW', 'STUDENT_ACCEPTED', 'APPROVED', 'PAYMENT_CHOSEN', 'PROCESSED', 'REOPENED'], 'ahmed.fathy@guc.edu.eg'],
  // These two go through several versions, so the schedule history shows Version 1 and Version 2.
  // Processed, reopened, then processed again (now Version 2).
  ['Basma', 'Kamel', ['DRAFT_SAVED', 'SENT_FOR_REVIEW', 'STUDENT_ACCEPTED', 'APPROVED', 'PAYMENT_CHOSEN', 'PROCESSED', 'REOPENED', 'DRAFT_SAVED', 'SENT_FOR_REVIEW', 'STUDENT_ACCEPTED', 'APPROVED', 'PAYMENT_CHOSEN', 'PROCESSED'], 'sara.adel@guc.edu.eg'],
  // Reopened twice, so it is waiting to be reprocessed as Version 3.
  // An Arabic name, to check that the schedule history CSV export keeps it intact in Excel. The fifth entry is the
  // email name, because an email address cannot hold Arabic letters.
  ['منى', 'حسن', ['DRAFT_SAVED', 'SENT_FOR_REVIEW', 'STUDENT_ACCEPTED', 'APPROVED', 'PAYMENT_CHOSEN', 'PROCESSED'], 'sara.adel@guc.edu.eg', 'mona.hassan'],
  ['Wael', 'Darwish', ['DRAFT_SAVED', 'SENT_FOR_REVIEW', 'STUDENT_ACCEPTED', 'APPROVED', 'PAYMENT_CHOSEN', 'PROCESSED', 'REOPENED', 'DRAFT_SAVED', 'SENT_FOR_REVIEW', 'STUDENT_ACCEPTED', 'APPROVED', 'PAYMENT_CHOSEN', 'PROCESSED', 'REOPENED'], 'ahmed.fathy@guc.edu.eg'],
];

const MAJORS = ['CS', 'DMET'];

function buildSamples() {
  const normal = NORMAL.map(([first, last, actions], i) => ({
    student: {
      fullName: `${first} ${last}`,
      email: `${first}.${last}@student.guc.edu.eg`.toLowerCase(),
      studentId: `59-${1001 + i}`,
      studentType: 'Normal',
      major: MAJORS[i % 2],
      currentSemester: 2 + (i % 4),
      academicStanding: 'Good Academic Standing',
    },
    actions,
    advisor: null,
  }));

  const advising = ADVISING.map(([first, last, actions, advisor, emailName], i) => ({
    student: {
      fullName: `${first} ${last}`,
      email: `${emailName ?? `${first}.${last}`}@student.guc.edu.eg`.toLowerCase(),
      studentId: `59-${2001 + i}`,
      studentType: 'Advising',
      major: MAJORS[i % 2],
      currentSemester: 3 + (i % 6),
      academicStanding: i % 4 === 0 ? 'Probation' : 'Good Academic Standing',
      advisingReason: i % 4 === 0 ? 'Probation' : 'Unattended Courses',
    },
    actions,
    advisor,
  }));

  return [...normal, ...advising];
}

module.exports = { advisors, buildSamples, NORMAL, ADVISING };
