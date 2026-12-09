// Seeds the curated career paths, their skills, and which existing elective courses
// support which path and skills. It never creates or changes courses: mappings point
// at real courses, looked up by course code.
//
// Safe to run more than once: everything is upserted by name (skills, paths) or by course (mappings).
//
//   npm run seed:career              write skills, paths and mappings
//   npm run seed:career -- --dry-run show the elective courses in the database and what
//                                    would be mapped, and write nothing
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Course = require('../models/Course');
const Skill = require('../models/Skill');
const CareerPath = require('../models/CareerPath');
const ElectiveSkillMapping = require('../models/ElectiveSkillMapping');

// Each path and the skills that describe it. A skill may belong to more than one path.
const PATHS = [
  {
    name: 'Software Engineering',
    description: 'Designing, building and testing reliable software systems.',
    skills: ['databases', 'web development', 'software design', 'testing'],
  },
  {
    name: 'Cybersecurity',
    description: 'Protecting systems, networks and data from attacks.',
    skills: ['network security', 'cryptography', 'secure programming'],
  },
  {
    name: 'AI & Data Science',
    description: 'Building systems that learn from data and extracting insight from it.',
    skills: ['machine learning', 'data analysis', 'natural language processing'],
  },
  {
    name: 'Networking',
    description: 'Designing and running networked and distributed systems.',
    skills: ['computer networks', 'cloud computing', 'distributed systems'],
  },
  {
    name: 'Embedded Systems',
    description: 'Programming hardware-close systems such as microcontrollers.',
    skills: ['microcontrollers', 'digital design', 'real-time systems'],
  },
];

// Which elective (by course code) supports which paths, and which of those paths' skills it builds.
// Confirmed against the real catalogue on 2026-12-08. There are no security or embedded
// electives yet, so Cybersecurity and Embedded Systems have no mappings; Game Development,
// Virtual Reality and 3D Modelling fit none of the five paths and stay unmapped.
const MAPPINGS = [
  { code: 'CSEN 907', paths: ['AI & Data Science'], skills: ['machine learning', 'data analysis'] },
  { code: 'CSEN 911', paths: ['AI & Data Science', 'Software Engineering'], skills: ['data analysis', 'machine learning', 'databases'] },
  { code: 'CSEN 1005', paths: ['AI & Data Science'], skills: ['natural language processing', 'machine learning'] },
  { code: 'CSEN 909', paths: ['Networking', 'Software Engineering'], skills: ['cloud computing', 'distributed systems', 'web development'] },
  { code: 'CSEN 1007', paths: ['Networking', 'Software Engineering'], skills: ['distributed systems', 'computer networks', 'software design'] },
  { code: 'CSEN 1009', paths: ['Software Engineering'], skills: ['testing', 'software design'] },
  { code: 'DMET 907', paths: ['Software Engineering'], skills: ['web development', 'software design'] },
];

// Stops the run if the lists above contradict each other (a typo in a name, or a skill
// given to a course for a path that does not have that skill).
function checkLists() {
  const pathSkills = new Map(PATHS.map((p) => [p.name, new Set(p.skills)]));
  const problems = [];
  for (const mapping of MAPPINGS) {
    for (const name of mapping.paths) {
      if (!pathSkills.has(name)) problems.push(`${mapping.code}: unknown path "${name}"`);
    }
    for (const skill of mapping.skills) {
      if (!mapping.paths.some((name) => pathSkills.get(name)?.has(skill))) {
        problems.push(`${mapping.code}: skill "${skill}" is not in any of its paths`);
      }
    }
  }
  if (problems.length) throw new Error(`Seed lists are inconsistent:\n  ${problems.join('\n  ')}`);
}

// Finds the mapped courses in the database. Skips (with a warning) codes that do not exist
// or that are not electives, because only electives are recommended.
async function findMappedCourses() {
  const codes = MAPPINGS.map((m) => m.code);
  const courses = await Course.find({ courseCode: { $in: codes } }).select('courseCode name courseType').lean();
  const byCode = new Map(courses.map((c) => [c.courseCode, c]));

  const found = new Map();
  for (const code of codes) {
    const course = byCode.get(code);
    if (!course) console.warn(`WARNING: ${code} is not in the database. Skipped.`);
    else if (course.courseType !== 'elective') console.warn(`WARNING: ${code} is a ${course.courseType} course, not an elective. Skipped.`);
    else found.set(code, course);
  }
  return found;
}

async function printElectives() {
  const electives = await Course.find({ courseType: 'elective' })
    .select('courseCode name facultyMajor prerequisites')
    .populate('prerequisites', 'courseCode')
    .sort({ courseCode: 1 })
    .lean();
  const mapped = new Map(MAPPINGS.map((m) => [m.code, m]));

  console.log(`\nElective courses in the database (${electives.length}):`);
  console.table(electives.map((c) => ({
    code: c.courseCode,
    name: c.name,
    majors: (c.facultyMajor || []).join(', '),
    prerequisites: (c.prerequisites || []).map((p) => p.courseCode).join(', ') || '-',
    paths: mapped.get(c.courseCode)?.paths.join(', ') || '(not mapped)',
    skills: mapped.get(c.courseCode)?.skills.join(', ') || '',
  })));
}

async function writeSeed(foundCourses) {
  // 1. Skills. $setOnInsert leaves an existing skill's active flag as it is.
  const allSkills = [...new Set(PATHS.flatMap((p) => p.skills))];
  for (const name of allSkills) {
    await Skill.updateOne({ name }, { $setOnInsert: { name, active: true } }, { upsert: true });
  }
  const skillIds = new Map((await Skill.find({ name: { $in: allSkills } }).lean()).map((s) => [s.name, s._id]));

  // 2. Career paths, with their skill lists replaced by the curated ones.
  for (const p of PATHS) {
    await CareerPath.updateOne(
      { name: p.name },
      { $set: { description: p.description, skillIds: p.skills.map((s) => skillIds.get(s)) }, $setOnInsert: { active: true } },
      { upsert: true },
    );
  }
  const pathIds = new Map((await CareerPath.find({ name: { $in: PATHS.map((p) => p.name) } }).lean()).map((p) => [p.name, p._id]));

  // 3. Mappings, one per course.
  let written = 0;
  for (const m of MAPPINGS) {
    const course = foundCourses.get(m.code);
    if (!course) continue;
    await ElectiveSkillMapping.updateOne(
      { course: course._id },
      { $set: { careerPathIds: m.paths.map((n) => pathIds.get(n)), skillIds: m.skills.map((s) => skillIds.get(s)) } },
      { upsert: true },
    );
    written += 1;
  }

  console.log(`\nSeeded ${allSkills.length} skills, ${PATHS.length} career paths, ${written} elective mappings.`);
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  checkLists();
  // Same Atlas DNS workaround the server uses at startup (see index.js).
  await require('../index').pickDnsForMongo();
  await connectDB();

  await printElectives();
  const foundCourses = await findMappedCourses();

  if (dryRun) {
    console.log(`\nDry run: ${foundCourses.size} of ${MAPPINGS.length} mapped codes found as electives. Nothing was written.`);
  } else {
    await writeSeed(foundCourses);
  }
}

main()
  .catch((error) => {
    console.error(`Career seed failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
