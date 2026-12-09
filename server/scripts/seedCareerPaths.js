// npm run seed:career imports the elective catalogue and its career path mappings.
// npm run seed:career -- --dry-run previews the import without writing.
// npm run seed:career -- --paths-only updates the career paths and their skill options.
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Course = require('../models/Course');
const Skill = require('../models/Skill');
const CareerPath = require('../models/CareerPath');
const ElectiveSkillMapping = require('../models/ElectiveSkillMapping');
const { electives } = require('../config/careerElectives');
const { courseDefaults, prepareCareerCatalogue, moveDemoCourses } = require('../seed/careerCatalogue');

const PATHS = [
  {
    name: 'Software Engineering',
    description: 'Designing, building and testing reliable software systems.',
    skills: ['databases', 'web development', 'software design', 'testing', 'user interface design', 'usability evaluation',
      'mobile application design', 'constraint modeling', 'interaction design', 'user research',
      'object-oriented programming', 'functional programming', 'data structures', 'algorithms',
      'requirements engineering', 'software architecture', 'design patterns', 'API design', 'frontend development',
      'backend development', 'SQL', 'data modeling', 'version control', 'code review', 'refactoring',
      'unit testing', 'integration testing', 'test automation', 'debugging', 'performance profiling',
      'continuous integration', 'continuous delivery', 'containerization', 'observability',
      'secure programming', 'accessibility', 'technical documentation'],
  },
  {
    name: 'Cybersecurity',
    description: 'Protecting systems, networks and data from attacks.',
    skills: ['network security', 'cryptography', 'secure programming', 'sensor network security',
      'application security', 'cloud security', 'endpoint security', 'system hardening',
      'identity and access management', 'authentication', 'authorization', 'key management',
      'public key infrastructure', 'TLS', 'network segmentation', 'firewall configuration', 'security logging',
      'security monitoring', 'intrusion detection', 'security alert triage', 'incident response',
      'digital forensics', 'threat intelligence', 'threat modeling', 'vulnerability management',
      'patch management', 'security risk assessment', 'security auditing', 'data privacy',
      'data loss prevention', 'secure firmware updates', 'software supply chain security', 'security awareness'],
  },
  {
    name: 'AI & Data Science',
    description: 'Building systems that learn from data and extracting insight from it.',
    skills: ['machine learning', 'data analysis', 'natural language processing', 'constraint solving',
      'knowledge representation', 'fuzzy logic', 'pattern recognition', 'combinatorial optimization', 'formal logic',
      'automated reasoning', 'predictive modeling', 'model validation', 'clustering', 'association rules',
      'neural networks', 'classification', 'Python programming', 'SQL', 'linear algebra', 'probability',
      'statistical inference', 'experimental design', 'data collection', 'data cleaning', 'exploratory data analysis',
      'data visualization', 'data engineering', 'feature engineering', 'regression', 'dimensionality reduction',
      'time-series forecasting', 'anomaly detection', 'deep learning', 'computer vision', 'reinforcement learning',
      'generative AI', 'model deployment', 'model monitoring', 'explainable AI', 'responsible AI'],
  },
  {
    name: 'Networking',
    description: 'Designing and running networked and distributed systems.',
    skills: ['computer networks', 'cloud computing', 'distributed systems', 'video streaming', 'mobile computing',
      'network routing', 'video compression', 'error resilience', 'network architecture', 'TCP/IP',
      'IPv4 and IPv6 addressing', 'subnetting', 'Ethernet switching', 'VLANs', 'DNS', 'DHCP',
      'network address translation', 'Wi-Fi', 'wireless network planning', 'cellular networks', 'quality of service',
      'network monitoring', 'network troubleshooting', 'packet analysis', 'network automation', 'network security',
      'network segmentation', 'VPNs', 'load balancing', 'cloud networking', 'software-defined networking',
      'network virtualization', 'high availability', 'capacity planning'],
  },
  {
    name: 'Embedded Systems',
    description: 'Designing and programming systems that interact with hardware and sensors.',
    skills: ['microcontrollers', 'digital design', 'real-time systems', 'control systems', 'sensor systems',
      'sensor programming', 'hybrid systems', 'C programming', 'C++ programming', 'assembly programming',
      'computer architecture', 'firmware development', 'bare-metal programming', 'device drivers',
      'real-time operating systems', 'embedded Linux', 'interrupt handling', 'timers', 'memory management',
      'GPIO', 'I2C', 'SPI', 'UART', 'CAN bus', 'analog-to-digital conversion', 'pulse-width modulation',
      'signal processing', 'hardware debugging', 'JTAG debugging', 'hardware-in-the-loop testing',
      'power management', 'PCB design', 'FPGA development', 'secure boot', 'secure firmware updates', 'edge computing'],
  },
];

function checkLists() {
  const pathSkills = new Map(PATHS.map(({ name, skills }) => [name, new Set(skills)]));
  for (const { code, paths, skills } of electives) {
    if (!paths.length || paths.some((name) => !pathSkills.has(name))) {
      throw new Error(`${code} has missing or unknown career paths.`);
    }
    if (skills.some((skill) => !paths.some((name) => pathSkills.get(name).has(skill)))) {
      throw new Error(`${code} has a skill outside its career paths.`);
    }
    if (paths.some((name) => !skills.some((skill) => pathSkills.get(name).has(skill)))) {
      throw new Error(`${code} has a career path without tagged skills.`);
    }
  }
}

async function writeCatalogue({ byCode, moves }) {
  await moveDemoCourses(moves);
  const courseIds = new Map();
  for (const { code, name, majors, semester, prerequisites } of electives) {
    const course = await Course.findOneAndUpdate(
      { courseCode: code, name, courseType: 'elective' },
      {
        $set: { facultyMajor: majors, prerequisites: prerequisites.map((prerequisite) => byCode.get(prerequisite)._id) },
        $setOnInsert: courseDefaults(semester),
      },
      { upsert: true, returnDocument: 'after', runValidators: true },
    ).select('_id').lean();
    courseIds.set(code, course._id);
  }
  return courseIds;
}

async function writePaths() {
  const allSkills = [...new Set(PATHS.flatMap((p) => p.skills))];
  await Skill.bulkWrite(allSkills.map((name) => ({
    updateOne: { filter: { name }, update: { $setOnInsert: { name, active: true } }, upsert: true },
  })));
  const skillIds = new Map((await Skill.find({ name: { $in: allSkills } }).lean()).map((s) => [s.name, s._id]));

  for (const { name, description, skills } of PATHS) {
    await CareerPath.updateOne(
      { name },
      {
        $set: { description },
        $addToSet: { skillIds: { $each: skills.map((skill) => skillIds.get(skill)) } },
        $setOnInsert: { active: true },
      },
      { upsert: true },
    );
  }
  const paths = await CareerPath.find({ name: { $in: PATHS.map((p) => p.name) } }).lean();
  const pathIds = new Map(paths.map((p) => [p.name, p._id]));
  console.log(`Seeded ${allSkills.length} skills across ${PATHS.length} career paths.`);
  return { pathIds, skillIds };
}

async function writeMappings(courseIds, { pathIds, skillIds }) {
  for (const { code, paths, skills } of electives) {
    await ElectiveSkillMapping.updateOne(
      { course: courseIds.get(code) },
      // The seed supplies defaults for new courses. Admin edits are stored in the same collection.
      { $setOnInsert: { careerPathIds: paths.map((name) => pathIds.get(name)), skillIds: skills.map((skill) => skillIds.get(skill)) } },
      { upsert: true },
    );
  }
  console.log(`Seeded ${electives.length} catalogue electives and mappings across ${PATHS.length} career paths.`);
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const pathsOnly = process.argv.includes('--paths-only');
  checkLists();
  if (pathsOnly && dryRun) {
    console.table(PATHS.map(({ name, skills }) => ({ path: name, skills: skills.length })));
    return;
  }

  await require('../index').pickDnsForMongo();
  await connectDB();
  if (pathsOnly) {
    await writePaths();
    return;
  }

  const catalogue = await prepareCareerCatalogue();
  const prerequisiteCodes = new Set(electives.flatMap((course) => course.prerequisites));
  const missing = [...prerequisiteCodes].filter((code) => !catalogue.byCode.has(code));
  if (missing.length) throw new Error(`Missing prerequisite courses: ${missing.join(', ')}. Load the study plan first.`);

  if (dryRun) {
    console.table(electives.map(({ code, name, majors, paths }) => ({
      code, name, majors: majors.join(', '), paths: paths.join(', '),
    })));
    for (const { demo } of catalogue.moves) console.log(`Move ${demo.name} to ${demo.demoCode}.`);
    return;
  }
  await writeMappings(await writeCatalogue(catalogue), await writePaths());
}

main()
  .catch((error) => {
    console.error(`Career seed failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
