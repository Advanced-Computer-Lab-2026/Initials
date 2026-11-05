// HARDCODED SAMPLE DATA, not read from the database.
// Advising students get their schedule from an advisor, and that part of the system is not built
// yet. Until it is, an advising student's "My schedule" (req 31) and "Registered courses"
// (req 32, req 33) pages show this fixed fifth-semester CS schedule instead of calling the server.
// Delete this file and the places that import it once real advising schedules exist.
//
// The stage each schedule is at (draft, ready for review, processed) is hardcoded too, because
// drafting, marking ready and processing belong to a later sprint. See SAMPLE_STAGES below.

const STUDY_GROUP = 12; // Tutorial 12, which belongs to lecture group 2.
const LECTURE_GROUP = 2;

// One row per course. `sessions` lists [type, day, start, end, room].
const COURSES = [
  {
    courseOfferingId: 'sample-csen501', courseCode: 'CSEN 501', courseName: 'Data Base I', creditHours: 6,
    sessions: [
      ['lecture', 'Saturday', '08:15', '09:45', 'H14'],
      ['tutorial', 'Monday', '10:00', '11:30', 'C7.203'],
      ['lab', 'Wednesday', '11:45', '13:15', 'C7.Lab 4'],
    ],
  },
  {
    courseOfferingId: 'sample-csen502', courseCode: 'CSEN 502', courseName: 'Theory of Computation', creditHours: 6,
    sessions: [
      ['lecture', 'Saturday', '10:00', '11:30', 'H14'],
      ['lecture', 'Tuesday', '08:15', '09:45', 'H12'],
      ['tutorial', 'Wednesday', '08:15', '09:45', 'C7.203'],
    ],
  },
  {
    courseOfferingId: 'sample-csen503', courseCode: 'CSEN 503', courseName: 'Introduction to Communication Networks', creditHours: 4,
    sessions: [
      ['lecture', 'Monday', '08:15', '09:45', 'H13'],
      ['tutorial', 'Tuesday', '11:45', '13:15', 'C7.209'],
    ],
  },
  {
    courseOfferingId: 'sample-math501', courseCode: 'MATH 501', courseName: 'Mathematics V (Discrete Math)', creditHours: 4,
    sessions: [
      ['lecture', 'Monday', '11:45', '13:15', 'H14'],
      ['tutorial', 'Thursday', '08:15', '09:45', 'C7.203'],
    ],
  },
  {
    courseOfferingId: 'sample-dmet501', courseCode: 'DMET 501', courseName: 'Introduction to Media Engineering', creditHours: 4,
    sessions: [
      ['lecture', 'Tuesday', '10:00', '11:30', 'H12'],
      ['tutorial', 'Thursday', '10:00', '11:30', 'C7.209'],
    ],
  },
];

// Req 31: who may see an advising student's schedule depends on the stage it is at.
//   - An incomplete draft and a completed draft are visible to staff only.
//   - Once an advisor or coordinator marks a completed draft Ready for Student Review, the
//     student can see it too, and keeps seeing it after it is processed (final).
// The stage is picked from the last digit of the student ID so every case can be shown:
//   ...0, 4, 8 Processed | ...1, 5, 9 Ready for Student Review | ...2, 6 incomplete draft | ...3, 7 completed draft
const SAMPLE_STAGES = [
  { status: 'Processed', complete: true, visibleToStudent: true },
  { status: 'Ready for Student Review', complete: true, visibleToStudent: true },
  { status: 'Draft', complete: false, visibleToStudent: false },
  { status: 'Draft', complete: true, visibleToStudent: false },
];

// What an incomplete draft still lacks: [course code, session type].
const MISSING_IN_INCOMPLETE_DRAFT = [['CSEN 501', 'lab'], ['MATH 501', 'tutorial']];

export function sampleStageFor(studentId) {
  const lastDigit = Number(String(studentId ?? '').replace(/\D/g, '').slice(-1) || 0);
  return SAMPLE_STAGES[lastDigit % SAMPLE_STAGES.length];
}

const STUDY_DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

function sessionsOf(course) {
  return course.sessions.map(([type, day, startTime, endTime, room], index) => ({
    id: `${course.courseOfferingId}-${index}`,
    courseCode: course.courseCode,
    courseName: course.courseName,
    type,
    groupNumber: type === 'lecture' ? LECTURE_GROUP : STUDY_GROUP,
    day,
    startTime,
    endTime,
    room,
  }));
}

export function isAdvisingStudent(user) {
  return user?.role === 'student' && user.studentType === 'Advising';
}

// Same shape as GET /students/:id/schedule.
// `missing` lists what an incomplete draft still needs, as readable text.
export function sampleSchedule(user, term) {
  const stage = sampleStageFor(user.studentId);
  const isMissing = (session) => !stage.complete && MISSING_IN_INCOMPLETE_DRAFT.some(([code, type]) => session.courseCode === code && session.type === type);
  const sessions = COURSES.flatMap(sessionsOf).filter((session) => !isMissing(session));
  const busyDays = new Set(sessions.map((session) => session.day));
  return {
    schedule: {
      student: { fullName: user.fullName, studentId: user.studentId ?? '' },
      term: { name: term?.name ?? '' },
      studyGroup: STUDY_GROUP,
      status: stage.status,
      complete: stage.complete,
      visibleToStudent: stage.visibleToStudent,
      missing: stage.complete ? [] : MISSING_IN_INCOMPLETE_DRAFT.map(([code, type]) => `${code} ${type}`),
      daysOff: STUDY_DAYS.filter((day) => !busyDays.has(day)),
      sessions,
    },
  };
}

// Same shape as GET /students/:id/registered-courses.
export function sampleRegisteredCourses(term) {
  return {
    registeredCourses: {
      term: { name: term?.name ?? '' },
      studyGroup: STUDY_GROUP,
      courses: COURSES.map(({ courseOfferingId, courseCode, courseName, creditHours }) => ({ courseOfferingId, courseCode, courseName, creditHours })),
      totalCreditHours: COURSES.reduce((total, course) => total + course.creditHours, 0),
    },
  };
}

// Same shape as GET /students/:id/registered-courses/:offeringId. Null for an unknown course.
export function sampleCourseDetails(offeringId) {
  const course = COURSES.find((item) => item.courseOfferingId === offeringId);
  if (!course) return null;
  const all = sessionsOf(course);
  return {
    courseDetails: {
      courseCode: course.courseCode,
      courseName: course.courseName,
      creditHours: course.creditHours,
      studyGroup: STUDY_GROUP,
      sessions: {
        lecture: all.filter((session) => session.type === 'lecture'),
        tutorial: all.filter((session) => session.type === 'tutorial'),
        lab: all.filter((session) => session.type === 'lab'),
      },
    },
  };
}
