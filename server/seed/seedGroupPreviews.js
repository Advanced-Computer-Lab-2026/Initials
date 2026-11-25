// Add missing Winter groups using existing offerings and slots. Run with --apply to save.
require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');
const Term = require('../models/Term');
const CourseOffering = require('../models/CourseOffering');
const LectureGroup = require('../models/LectureGroup');
const ScheduleTemplate = require('../models/ScheduleTemplate');
const { requiredSessionsOf, tutorialRange, STUDY_DAYS } = require('../utils/groupRules');
const { loadSlots, validateGroupLectures, validateTutorialSessions } = require('../utils/scheduleValidation');
const { createLectureGroup } = require('../controllers/lectureGroupController');
const { createScheduleTemplate } = require('../controllers/scheduleTemplateController');

async function createWithValidation(controller, body) {
  let status = 200;
  let result;
  await controller({ body }, {
    status(code) { status = code; return this; },
    json(value) { result = value; return this; },
  });
  if (status !== 201) throw new Error(result?.message || 'Could not create preview data');
  return result;
}

async function run() {
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI, {
    autoIndex: false, serverSelectionTimeoutMS: 10000,
  });
  const term = await Term.findOne({ academicYear: '2026-2027', season: 'Winter' });
  if (!term) throw new Error('Winter 2026-2027 must already exist');
  const offerings = await CourseOffering.find({ term: term._id, isPublished: true })
    .populate('course').populate('slots');
  const plans = [];

  for (const major of ['CS', 'DMET']) {
    for (const semester of [7, 9]) {
      const identity = { term: term._id, major, semester, groupNumber: 2 };
      const existing = await LectureGroup.findOne(identity);
      if (existing) continue;
      let plan;
      for (const offering of offerings) {
        if (offering.course?.recommendedSemester !== semester ||
            !offering.eligibleGroups.some(item => item.major === major && item.semester === semester)) continue;
        const required = requiredSessionsOf(offering.slots, offering.course);
        if (!required.lecture) continue;
        const lectures = offering.slots.filter(slot => slot.type === 'lecture' && slot.groupNumber === 2)
          .slice(0, required.lecture);
        if (lectures.length !== required.lecture) continue;
        const loadedLectures = await loadSlots(lectures.map(slot => String(slot._id)));
        if (loadedLectures.error) continue;
        const range = tutorialRange(2);
        for (let number = range.from; number <= range.to; number++) {
          if (await ScheduleTemplate.exists({ term: term._id, major, semester, studyGroup: String(number) })) continue;
          const own = ['tutorial', 'lab'].flatMap(type => offering.slots
            .filter(slot => slot.type === type && slot.groupNumber === number).slice(0, required[type]));
          const usedDays = new Set([...lectures, ...own].map(slot => slot.day));
          const daysOff = STUDY_DAYS.filter(day => !usedDays.has(day)).slice(0, 1);
          const group = { ...identity, daysOff };
          const loadedOwn = await loadSlots(own.map(slot => String(slot._id)));
          if (loadedOwn.error || validateGroupLectures(group, loadedLectures.data).error ||
              validateTutorialSessions(group, loadedLectures.data, number, loadedOwn.data).error) continue;
          plan = { group, lectures, own, number, courseCode: offering.course.courseCode };
          break;
        }
        if (plan) break;
      }
      if (!plan) throw new Error(`No valid existing sessions for ${major} semester ${semester}, group 2`);
      plans.push(plan);
    }
  }

  console.log(JSON.stringify({ mode: process.argv.includes('--apply') ? 'apply' : 'preview',
    term: 'Winter 2026-2027', groups: plans.map(plan => ({ major: plan.group.major,
      semester: plan.group.semester, group: 2, tutorial: plan.number, course: plan.courseCode,
      sessions: plan.lectures.length + plan.own.length })) }, null, 2));
  if (!process.argv.includes('--apply')) return;

  for (const plan of plans) {
    const { group } = await createWithValidation(createLectureGroup, {
      ...plan.group, term: String(term._id), lectureSlots: plan.lectures.map(slot => String(slot._id)),
    });
    await createWithValidation(createScheduleTemplate, {
      lectureGroup: String(group._id), studyGroup: String(plan.number),
      slots: plan.own.map(slot => String(slot._id)),
    });
  }
  console.log(`Added ${plans.length} groups and ${plans.length} draft tutorials.`);
}

run().catch(error => { console.error(error.message); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());
