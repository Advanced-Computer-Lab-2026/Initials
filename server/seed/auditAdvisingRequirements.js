// Read-only Req 58/59 coverage report. Never creates fixtures or builds indexes.
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true })
const mongoose = require('mongoose')
const Student = require('../models/Student')
const Curriculum = require('../models/Curriculum')
const Course = require('../models/Course')
const CourseResult = require('../models/CourseResult')
const Preference = require('../models/SchedulingPreference')
const Schedule = require('../models/StudentSchedule')
const Term = require('../models/Term')
const { pickCurrentTerm } = require('../utils/termRules')
const { getLatestActions } = require('../services/studentWorkflow')
const { getAdvisingInfo } = require('../services/advisingInfoService')

async function main() {
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI, { autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 10000 })
  const students = await Student.find({ studentType: 'Advising', isActive: true }).select('fullName studentId currentSemester gpa advisingReason curriculum studentType').sort({ studentId: 1 }).lean()
  const ids = students.map(student => student._id)
  const [curricula, courses, results, preferences, schedules, terms] = await Promise.all([
    Curriculum.find({}).lean(), Course.find({}).lean(), CourseResult.find({ student: { $in: ids } }).lean(),
    Preference.find({ student: { $in: ids } }).lean(), Schedule.find({ student: { $in: ids } }).lean(), Term.find({}).lean(),
  ])
  const term = pickCurrentTerm(terms)
  const latest = await getLatestActions(ids, term?._id)
  const rows = []
  for (const student of students) {
    // Reuse the production service against this read-only snapshot.
    const models = {
      Curriculum: { findById: id => ({ lean: async () => curricula.find(row => String(row._id) === String(id)) }) },
      Course: { find: filter => ({ lean: async () => courses.filter(row => filter._id.$in.includes(String(row._id))) }) },
      CourseResult: { find: () => ({ lean: async () => results.filter(row => String(row.student) === String(student._id)) }) },
    }
    const info = await getAdvisingInfo(student, models, latest.get(String(student._id)))
    const pref = preferences.find(row => String(row.student) === String(student._id))
    const schedule = schedules.find(row => String(row.student) === String(student._id) && String(row.term) === String(term?._id))
    rows.push({ name: student.fullName, id: student.studentId, semester: student.currentSemester, gpa: student.gpa,
      reason: info.advisingReason, hours: info.creditHourAllowance.allowedHours, probation: info.creditHourAllowance.probation,
      increaseAllowed: info.creditHourAllowance.increaseAllowed, status: info.scheduleStatus, schedule: schedule?.status || 'None',
      bachelor: info.bachelorEligibility, preferences: pref ? { priority: pref.priorityOrder, updatedAt: pref.updatedAt } : null,
    })
  }
  console.log(JSON.stringify({ currentTerm: term ? `${term.season} ${term.academicYear}` : null, students: rows }, null, 2))
}
main().catch(error => { console.error('Read-only audit failed:', error.name); process.exitCode = 1 }).finally(() => mongoose.disconnect())
