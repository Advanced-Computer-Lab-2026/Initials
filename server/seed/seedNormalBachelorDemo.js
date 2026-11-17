// Development fixtures. Creates dedicated students; never resets schedules or edits existing students.
const path = require('path')
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true })
const mongoose = require('mongoose')
const Course = require('../models/Course')
const Term = require('../models/Term')
const Curriculum = require('../models/Curriculum')
const Student = require('../models/Student')
const CourseResult = require('../models/CourseResult')
const CourseOffering = require('../models/CourseOffering')
const bcrypt = require('bcrypt')
const { calculateBachelorEligibility } = require('../services/advisingEligibility')
const { getAdvisingInfo } = require('../services/advisingInfoService')
const { loadMandatorySelection } = require('../services/mandatorySelectionService')
const { eligibleOtherCourses } = require('../services/eligibleCourseService')

const CASES = [
  { studentId: '65-81001', fullName: 'Omar Hassan', semester: 8, scenario: 'Eligible, semester 8', expected: true },
  { studentId: '65-81002', fullName: 'Laila Adel', semester: 9, scenario: 'Blocked: normal project only in semester 8 or 10', expected: false },
  { studentId: '65-81003', fullName: 'Nour Samir', semester: 10, failed: ['DE 404', 'MNGT 601'], scenario: 'Eligible; Spring course/category limits', expected: true },
  { studentId: '65-81004', fullName: 'Hana Tarek', semester: 7, scenario: 'Blocked: semester 7', expected: false },
  { studentId: '65-81005', fullName: 'Karim Wael', semester: 8, incomplete: ['RPW 401'], scenario: 'Blocked: RPW incomplete', expected: false },
  { studentId: '65-81006', fullName: 'Salma Nabil', semester: 8, failed: ['CSEN 501', 'CSEN 502', 'CSEN 503'], scenario: 'Blocked: three failed courses', expected: false },
  { studentId: '65-81007', fullName: 'Youssef Omar', semester: 8, inactive: true, scenario: 'Blocked: inactive account', expected: false },
]

async function main() {
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI, { serverSelectionTimeoutMS: 10000 })
  const courses = await Course.find({}).sort({ recommendedSemester: 1, courseCode: 1 }).lean()
  const terms = await Term.find({}).sort({ termStart: -1 }).lean()
  if (process.argv.includes('--inspect')) {
    const codes = ['CSEN 1001', 'CSEN 1002', 'CSEN 1003', 'DE 404', 'MNGT 601', 'HUMA 1001', 'CSEN 701', 'CSEN 702', 'CSEN 703', 'RPW 401']
    const target = courses.filter(course => codes.includes(course.courseCode))
    const offerings = await CourseOffering.find({ course: { $in: target.map(course => course._id) }, term: { $in: terms.filter(term => term.academicYear === '2026-2027').map(term => term._id) } }).lean()
    console.log(JSON.stringify(target.map(course => ({ code: course.courseCode, name: course.name, seasons: course.offeringSeason, prerequisites: course.prerequisites.map(id => courses.find(row => String(row._id) === String(id))?.courseCode), offerings: offerings.filter(row => String(row.course) === String(course._id)).map(row => ({ season: terms.find(term => String(term._id) === String(row.term))?.season, published: row.isPublished, slots: row.slots.length, groups: row.eligibleGroups.filter(group => group.major === 'CS').map(group => group.semester) })) })), null, 2))
    return
  }
  const spring = terms.find(term => term.academicYear === '2026-2027' && term.season === 'Spring')
  const winter = terms.find(term => term.academicYear === '2026-2027' && term.season === 'Winter')
  const historyTerm = terms.find(term => term.academicYear === '2025-2026' && term.season === 'Spring')
  if (!spring || !winter || !historyTerm) throw new Error('The 2026-2027 Winter/Spring and 2025-2026 Spring terms must exist.')
  // Use the real CS catalogue, including every early required course and English course.
  const curriculumCourses = courses.filter(course => course.facultyMajor.some(major => major === 'CS' || /computer science|university-wide/i.test(major)) && !/test/i.test(course.name))
  const early = curriculumCourses.filter(course => course.recommendedSemester <= 6 || ['AS102', 'SM101', 'CPS402', 'RPW401'].includes(course.courseCode.replace(/\s/g, '')))
  const requiredCodes = ['AS 102', 'SM 101', 'CPS 402', 'RPW 401', 'DE 404', 'MNGT 601', 'CSEN 501', 'CSEN 502', 'CSEN 503']
  for (const code of requiredCodes) if (!early.some(course => course.courseCode === code)) throw new Error(`Missing required catalogue course: ${code}`)
  const curriculumValues = {
    name: 'CS catalogue curriculum - 2026', major: 'CS',
    requirements: curriculumCourses.map(course => ({ key: course.courseCode, label: course.name, courseIds: [course._id], requiredCount: 1 })),
  }
  const proposed = CASES.map(item => {
    const results = early.map(course => ({
      course: course._id, term: historyTerm._id, attemptNumber: 1, examType: 'regular',
      outcome: item.failed?.includes(course.courseCode) ? 'failed' : item.incomplete?.includes(course.courseCode) ? 'incomplete' : 'passed',
      countsTowardCompletion: !item.failed?.includes(course.courseCode) && !item.incomplete?.includes(course.courseCode),
      finalGrade: item.failed?.includes(course.courseCode) ? 5 : item.incomplete?.includes(course.courseCode) ? null : 2,
    }))
    const academic = calculateBachelorEligibility(curriculumValues, curriculumCourses, results)
    const eligible = !item.inactive && [8, 10].includes(item.semester) && academic.eligible === true
    if (eligible !== item.expected) throw new Error(`Fixture does not match the real eligibility rules: ${item.studentId}`)
    return { ...item, results }
  })
  const password = await bcrypt.hash('1234', 10)
  const summary = []
  const session = await mongoose.startSession()
  try {
    await session.withTransaction(async () => {
      summary.length = 0
      let curriculum = await Curriculum.findOne({ name: { $in: [curriculumValues.name, 'Bachelor Demo - CS catalogue curriculum'] } }).session(session)
      if (!curriculum) [curriculum] = await Curriculum.create([curriculumValues], { session })
      if (curriculum.name !== curriculumValues.name) {
        curriculum.name = curriculumValues.name
        await curriculum.save({ session })
      }
      for (const item of proposed) {
        let student = await Student.findOne({ studentId: item.studentId }).session(session)
        const email = `${item.fullName.toLowerCase().replace(/\s+/g, '.')}.${item.studentId.replace('-', '')}@student.guc.edu.eg`
        const previousEmail = `bachelor.demo.${item.studentId.replace('-', '')}@student.guc.edu.eg`
        if (student && student.email === previousEmail && student.fullName === `${item.fullName} Bachelor Demo`) {
          student.fullName = item.fullName
          student.email = email
          await student.save({ session })
        }
        if (student && (student.email !== email || student.fullName !== item.fullName)) throw new Error(`Student ID ${item.studentId} is already used by a different account.`)
        const created = !student
        if (created) {
          ;[student] = await Student.create([{
            studentId: item.studentId, fullName: item.fullName, email, password,
            studentType: 'Normal', major: 'CS', faculty: 'MET', currentSemester: item.semester,
            gpa: 2, academicStanding: 'Good Academic Standing', isActive: !item.inactive,
            curriculum: curriculum._id,
            completedHours: item.results.filter(result => result.countsTowardCompletion).reduce((hours, result) => hours + courses.find(course => String(course._id) === String(result.course)).creditHours, 0),
          }], { session })
          await CourseResult.insertMany(item.results.map(result => ({ ...result, student: student._id })), { session, ordered: true })
        }
        summary.push({ studentId: student.studentId, name: student.fullName, semester: student.currentSemester, scenario: item.scenario, created })
      }
    })
  } finally { await session.endSession() }
  console.table(summary)
  console.log('New student passwords: 1234. Existing student data and schedules were preserved.')
  // Read back through application services; never set an eligibility flag on the student.
  const models = { Course, Curriculum, CourseResult }
  for (const item of CASES) {
    const student = await Student.findOne({ studentId: item.studentId }).lean()
    const info = await getAdvisingInfo(student, models)
    const eligible = student.isActive && info.bachelorEligibility.eligible === true
    console.log(`${student.studentId}: ${eligible ? 'Eligible' : 'Blocked'} - ${!student.isActive ? 'Inactive account' : info.bachelorEligibility.reason}`)
    if (eligible !== item.expected) throw new Error(`Stored student eligibility differs from the fixture: ${item.studentId}`)
    if (item.studentId === '65-81003') {
      const selection = await loadMandatorySelection(student, spring._id)
      const available = eligibleOtherCourses(student, spring, selection, null)
      const expected = ['CSEN 1001', 'CSEN 1002', 'CSEN 1003', 'DE 404', 'MNGT 601', 'HUMA 1001']
      for (const code of expected) if (!available.some(course => course.code === code)) throw new Error(`Spring test course is unavailable: ${code}`)
      console.log('Spring 2026-2027 test courses: ' + available.filter(course => expected.includes(course.code)).map(course => `${course.code} (${course.creditHours}h)`).join(', '))
    }
  }
}

main().catch(error => { console.error(`Bachelor demo seed failed (${error.name}). ${error.name === 'MongooseServerSelectionError' ? 'Database connection unavailable.' : error.message.replace(/mongodb(?:\+srv)?:\/\/\S+/g, '[database]')}`); process.exitCode = 1 }).finally(() => mongoose.disconnect())
