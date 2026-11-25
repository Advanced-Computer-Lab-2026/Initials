const { test } = require('node:test');
const assert = require('node:assert/strict');
const Course = require('../models/Course');
const CourseOffering = require('../models/CourseOffering');
const { listSchedulableOfferings } = require('../controllers/scheduleLookupController');
const { validateGroupLectures, validateTutorialSessions } = require('../utils/scheduleValidation');

test('Normal group lookup excludes other curriculum semesters despite broad offering eligibility', async () => {
  const originalOfferingFind = CourseOffering.find;
  const originalCourseFind = Course.find;
  const semesters = [1, 3, 5, 7, 9];
  const offerings = semesters.map(semester => ({
    _id: `offering-${semester}`, course: { courseCode: `CSEN ${semester}01`, name: 'Course', recommendedSemester: semester },
    slots: [], eligibleGroups: [{ major: 'CS', semester: 7 }],
  }));
  let calls = 0;
  CourseOffering.find = filter => {
    const first = calls++ === 0;
    if (first) assert.deepEqual(filter.eligibleGroups, { $elemMatch: { major: 'CS', semester: 7 } });
    const chain = { populate() { return chain; }, select() { return chain; }, async lean() { return first ? offerings : []; } };
    return chain;
  };
  Course.find = filter => {
    assert.equal(filter.recommendedSemester, 7);
    const chain = { select() { return chain; }, sort() { return chain; }, async lean() { return [offerings[3].course]; } };
    return chain;
  };
  const res = { status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
  try {
    await listSchedulableOfferings({ query: { termId: '000000000000000000000001', major: 'CS', semester: '7' } }, res);
    assert.equal(res.code, 200);
    assert.deepEqual(res.body.offerings.map(offering => offering.courseCode), ['CSEN 701']);
    assert.deepEqual(res.body.unavailableCourses, []);
  } finally {
    CourseOffering.find = originalOfferingFind;
    Course.find = originalCourseFind;
  }
});

test('Group and tutorial validation reject out-of-semester courses even when the offering allows retakes', () => {
  const group = { term: 'term', major: 'CS', semester: 7, groupNumber: 1, daysOff: [] };
  const offering = { _id: 'offering', term: 'term', isPublished: true,
    eligibleGroups: [{ major: 'CS', semester: 7 }],
    course: { courseCode: 'CSEN 701', recommendedSemester: 7, lectureHours: 2, tutorialHours: 2, labHours: 0 },
    slots: [{ type: 'lecture', groupNumber: 1 }, { type: 'tutorial', groupNumber: 1 }],
  };
  const lecture = { _id: 'lecture', courseOffering: offering, type: 'lecture', groupNumber: 1, day: 'Sunday', startTime: '08:00', endTime: '10:00' };
  const tutorial = { _id: 'tutorial', courseOffering: offering, type: 'tutorial', groupNumber: 1, day: 'Monday', startTime: '08:00', endTime: '10:00' };
  assert.ok(validateGroupLectures(group, [lecture]).data);
  assert.ok(validateTutorialSessions(group, [lecture], 1, [tutorial]).data);
  for (const semester of [1, 3, 5, 9]) {
    offering.course.recommendedSemester = semester;
    assert.match(validateGroupLectures(group, [lecture]).error.body.message, /semester 7 curriculum/);
    assert.match(validateTutorialSessions(group, [lecture], 1, [tutorial]).error.body.message, /semester 7 curriculum/);
  }
  offering.course.recommendedSemester = 7;
  const earlierLab = { ...tutorial, _id: 'lab', type: 'lab', courseOffering: { ...offering,
    course: { ...offering.course, recommendedSemester: 3 } } };
  assert.match(validateTutorialSessions(group, [lecture], 1, [tutorial, earlierLab]).error.body.message, /semester 7 curriculum/);
});
