const { test } = require('node:test')
const assert = require('node:assert/strict')
const { createApp } = require('../app')
const { inflateSync } = require('node:zlib')
const { buildTranscriptPdf } = require('../services/transcriptPdfService')
const { createAcademicRouter } = require('../routes/academicRoutes')
const { createAcademicService } = require('../services/academicService')

const oid = number => number.toString(16).padStart(24, '0')
const studentId = oid(1)
const otherStudentId = oid(2)

function fixture() {
  const rows = {
    Student: [{ _id: studentId, studentId: '64-12345', fullName: 'Test Student', studentType: 'advising',
      major: 'CS', currentSemester: 5, advisor: oid(3), gpa: 2.1, completedHours: 6, curriculum: oid(4) },
    { _id: otherStudentId, studentId: '64-54321', fullName: 'Other Student', studentType: 'advising',
      major: 'CS', currentSemester: 5, advisor: null, gpa: null, completedHours: 0, curriculum: oid(4) }],
    User: [{ _id: oid(3), fullName: 'Test Advisor', email: 'advisor@example.invalid', passwordHash: 'must-not-be-returned' }],
    Course: [10, 11, 12, 13, 14, 15].map(number => ({ _id: oid(number), code: `TEST ${number}`, name: `Test course ${number}`,
      creditHours: 6, recommendedSemester: ({ 10: 1, 11: 4, 12: 2, 13: 5, 14: 5, 15: 3 })[number],
      courseType: 'core', prerequisites: number === 12 ? [oid(10)] : [], offeringSeasons: ['Winter'] })),
    Term: [{ _id: oid(20), academicYear: '2024-2025', season: 'Winter' },
      { _id: oid(21), academicYear: '2024-2025', season: 'Spring' },
      { _id: oid(22), academicYear: '2024-2025', season: 'Summer Round 1' },
      { _id: oid(23), academicYear: '2025-2026', season: 'Winter' }],
    Curriculum: [{ _id: oid(4), requirements: [
      ...[10, 11, 12].map(number => ({ key: `core-${number}`, label: `Core ${number}`, requiredCount: 1, courseIds: [oid(number)] })),
      { key: 'core-15', label: 'Core 15', requiredCount: 1, courseIds: [oid(15)] },
      { key: 'elective', label: 'Elective choice', requiredCount: 1, courseIds: [oid(13), oid(14)] },
    ] }],
    Registration: [{ _id: oid(30), student: studentId, course: oid(11), term: oid(23), status: 'current' },
      { _id: oid(31), student: studentId, course: oid(12), term: oid(20), status: 'cancelled' }],
    CourseResult: [
      { _id: oid(40), student: studentId, course: oid(10), term: oid(20), attemptNumber: 1, examType: 'regular', finalGrade: 'F', outcome: 'failed', countsTowardCompletion: false },
      { _id: oid(41), student: studentId, course: oid(10), term: oid(20), attemptNumber: 1, examType: 'first-makeup', finalGrade: 'F', outcome: 'failed', countsTowardCompletion: false },
      { _id: oid(42), student: studentId, course: oid(10), term: oid(20), attemptNumber: 1, examType: 'second-makeup', finalGrade: 'D', outcome: 'passed', countsTowardCompletion: true },
      { _id: oid(43), student: studentId, course: oid(12), term: oid(21), attemptNumber: 1, examType: 'regular', finalGrade: 'F', outcome: 'failed', countsTowardCompletion: false },
      { _id: oid(44), student: studentId, course: oid(12), term: oid(22), attemptNumber: 2, examType: 'regular', finalGrade: 'F', outcome: 'failed', countsTowardCompletion: false },
      { _id: oid(45), student: otherStudentId, course: oid(14), term: oid(20), attemptNumber: 1, examType: 'regular', finalGrade: 'A', outcome: 'passed', countsTowardCompletion: true },
    ],
  }
  const queries = []
  const models = Object.fromEntries(Object.keys(rows).map(name => {
    function query(filter, single) {
      queries.push({ name, filter })
      let fields
      return { select(selection) { fields = selection.split(' '); return this }, async lean() {
        const matches = rows[name].filter(row => Object.entries(filter).every(([key, value]) =>
          value?.$in ? value.$in.includes(row[key]) : row[key] === value))
          .map(row => Object.fromEntries(fields.filter(field => field in row).map(field => [field, structuredClone(row[field])])))
        return single ? matches[0] || null : matches
      } }
    }
    return [name, { find: filter => query(filter, false), findOne: filter => query(filter, true) }]
  }))
  return { rows, models, queries, approvedMandatoryCourseIds: [] }
}

async function startApi(t, data, user = { role: 'advising-student', active: true, studentId }) {
  // Test-only identity. Production router always requires real authentication supplied at mount time.
  const app = createApp({ academicDependencies: { models: data.models,
    getApprovedMandatoryCourseIds: async (_student, candidateIds) =>
      data.approvedMandatoryCourseIds.filter(courseId => candidateIds.includes(courseId)),
    authenticate(req, res, next) { req.user = user; next() } } })
  const server = app.listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections() }))
  return async path => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/academic/students/${path}`)
    const contentType = response.headers.get('content-type')
    return { status: response.status,
      body: contentType?.includes('application/pdf') ? Buffer.from(await response.arrayBuffer()) : await response.json(),
      contentType, disposition: response.headers.get('content-disposition'), cache: response.headers.get('cache-control') }
  }
}

test('history uses stored totals, preserves makeup attempts, and separates current/remaining courses', async () => {
  const data = fixture()
  const service = createAcademicService(data.models)
  const history = await service.history(await service.findStudent(studentId))
  assert.equal(history.student.gpa, 2.1)
  assert.equal(history.student.completedHours, 6)
  assert.equal(history.completedCourses.length, 1)
  assert.deepEqual(history.completedCourses[0].attempts.map(row => row.finalGrade), ['F', 'F', 'D'])
  assert.deepEqual(history.currentCourses.map(row => row.id), [oid(11)])
  assert.deepEqual(history.remainingRequirements.map(row => row.key), ['core-12', 'core-15', 'elective'])
  assert.equal(history.remainingRequirements[0].courses[0].prerequisites[0].code, 'TEST 10')
  assert.equal(history.remainingRequirements[2].remainingCount, 1)
  assert.equal(history.remainingRequirements[2].courses.length, 2)
  assert.deepEqual(history.otherAttempts.map(row => row.attemptNumber), [1, 2])
  assert.equal(JSON.stringify(history).includes('must-not-be-returned'), false)
})

test('transcript filters year/student and includes every season and makeup result', async t => {
  const get = await startApi(t, fixture())
  const response = await get('me/transcripts/2024-2025')
  assert.equal(response.status, 200)
  assert.equal(response.cache, 'private, no-store')
  assert.deepEqual(response.body.data.terms.map(term => term.season), ['Winter', 'Spring', 'Summer Round 1'])
  const results = response.body.data.terms.flatMap(term => term.results)
  assert.equal(results.length, 5)
  assert.deepEqual(results.slice(0, 3).map(row => row.examType), ['regular', 'first-makeup', 'second-makeup'])
  assert.ok(results.every(row => row.course.id !== oid(14)))
})

test('attended years are unique, newest first, and include a current year without final results', async t => {
  const get = await startApi(t, fixture())
  assert.deepEqual((await get('me/academic-years')).body.data.academicYears, ['2025-2026', '2024-2025'])
  assert.deepEqual((await get('me/transcripts/2025-2026')).body.data.terms, [])
  assert.equal((await get('me/transcripts/2023-2024')).status, 404)
})

test('mandatory candidates include failed and earlier unattended required courses only', async t => {
  const data = fixture()
  const get = await startApi(t, data, { role: 'ta', inAdvisingSystem: true, active: true })
  const response = await get(`${studentId}/mandatory-courses`)
  assert.equal(response.status, 200)
  assert.deepEqual(response.body.data.candidates.map(course => [course.id, course.reasons]), [
    [oid(12), ['failed']], [oid(15), ['unattended']],
  ])
  data.approvedMandatoryCourseIds = [oid(12)]
  const afterRemoval = await get(`${studentId}/mandatory-courses`)
  assert.deepEqual(afterRemoval.body.data.candidates.map(course => course.id), [oid(15)])
  data.approvedMandatoryCourseIds = [oid(12), oid(15)]
  const allRemoved = await get(`${studentId}/mandatory-courses`)
  assert.deepEqual(allRemoved.body.data.candidates, [])
})

test('mandatory candidates require staff access and fail safely when required data is missing', async t => {
  const studentGet = await startApi(t, fixture(), { role: 'advising-student', active: true, studentId })
  assert.equal((await studentGet(`${studentId}/mandatory-courses`)).status, 403)

  const data = fixture()
  delete data.rows.Course[5].recommendedSemester
  const get = await startApi(t, data, { role: 'coordinator', active: true })
  const response = await get(`${studentId}/mandatory-courses`)
  assert.equal(response.status, 409)
  assert.equal(response.body.error.code, 'ACADEMIC_DATA_INCOMPLETE')

  const withoutRemovalSource = createAcademicService(data.models)
  await assert.rejects(withoutRemovalSource.mandatoryCourses(await withoutRemovalSource.findStudent(studentId)),
    error => error.status === 409 && error.code === 'ACADEMIC_DATA_INCOMPLETE')
})

test('student academic endpoints reject another student before querying records', async t => {
  const data = fixture()
  const get = await startApi(t, data)
  for (const suffix of ['history', 'academic-years', 'transcripts/2024-2025', 'transcripts/2024-2025/pdf']) {
    assert.equal((await get(`${otherStudentId}/${suffix}`)).status, 403)
  }
  assert.equal(data.queries.length, 0)
})

test('missing identity, inactive accounts and unrelated roles cannot access records', async t => {
  for (const [user, status] of [[null, 401], [{ role: 'ta', inAdvisingSystem: true, active: false }, 401],
    [{ role: 'normal-student', active: true }, 403], [{ role: 'administrator', active: true }, 403]]) {
    const data = fixture()
    const get = await startApi(t, data, user)
    assert.equal((await get(`${studentId}/history`)).status, status)
    assert.equal(data.queries.length, 0)
  }
})

test('advisors and coordinators can access any advising student, including unassigned students', async t => {
  for (const staffUser of [{ role: 'ta', inAdvisingSystem: true }, { role: 'coordinator' }]) {
    const get = await startApi(t, fixture(), { ...staffUser, active: true })
    for (const suffix of ['history', 'academic-years', 'transcripts/2024-2025', 'mandatory-courses']) {
      assert.equal((await get(`${otherStudentId}/${suffix}`)).status, 200)
    }
  }
})

test('validates IDs and academic years, missing students, and advising student type', async t => {
  const data = fixture()
  const get = await startApi(t, data, { role: 'ta', inAdvisingSystem: true, active: true })
  for (const path of ['invalid/history', `${studentId}/transcripts/2025-2025`, `${studentId}/transcripts/2025`, `${studentId}/transcripts/2025-2027`]) {
    assert.equal((await get(path)).status, 400)
  }
  assert.equal((await get(`${oid(99)}/history`)).status, 404)
  data.rows.Student[0].studentType = 'normal'
  assert.equal((await get(`${studentId}/history`)).status, 403)
})

test('missing academic fields and overlapping curriculum choices fail explicitly', async t => {
  const mutations = [
    data => { delete data.rows.CourseResult[0].countsTowardCompletion },
    data => { delete data.rows.Course[2].offeringSeasons },
    data => { data.rows.Curriculum[0].requirements[3].courseIds.push(oid(12)) },
    data => { data.rows.Term = [] },
    data => { delete data.rows.Student[0].gpa },
    data => { data.rows.User = [] },
  ]
  for (const mutate of mutations) {
    const data = fixture()
    mutate(data)
    const get = await startApi(t, data)
    const response = await get('me/history')
    assert.equal(response.status, 409)
    assert.equal(response.body.error.code, 'ACADEMIC_DATA_INCOMPLETE')
  }
})

test('new student has empty history/transcript years; outstanding curriculum remains', async t => {
  const data = fixture()
  data.rows.CourseResult = []
  data.rows.Registration = []
  data.rows.Student[0].gpa = null
  data.rows.Student[0].completedHours = 0
  const get = await startApi(t, data)
  const history = (await get('me/history')).body.data
  assert.deepEqual(history.completedCourses, [])
  assert.deepEqual(history.currentCourses, [])
  assert.equal(history.remainingRequirements.length, 5)
  assert.equal(history.student.gpa, null)
  assert.deepEqual((await get('me/academic-years')).body.data.academicYears, [])
})

test('current and completed elective choices satisfy a slot without counting every catalogue option', async () => {
  const data = fixture()
  data.rows.Registration.push({ student: studentId, course: oid(13), term: oid(23), status: 'current' })
  const service = createAcademicService(data.models)
  const history = await service.history(await service.findStudent(studentId))
  assert.equal(history.remainingRequirements.some(row => row.key === 'elective'), false)
  assert.equal(history.currentCourses.some(row => row.id === oid(13)), true)
})

test('unexpected database failures are sanitized and no fallback authentication is provided', async t => {
  const data = fixture()
  assert.throws(() => createAcademicRouter({ models: data.models }), /authentication/)
  const get = await startApi(t, data)
  data.models.Student.findOne = () => { throw new Error('private database connection details') }
  const response = await get('me/history')
  assert.equal(response.status, 500)
  assert.equal(JSON.stringify(response.body).includes('private database'), false)
})

test('later repeat grades never replace the selected historical year or remove earlier attempts', async () => {
  const data = fixture()
  data.rows.CourseResult.push({ _id: oid(46), student: studentId, course: oid(12), term: oid(23),
    attemptNumber: 3, examType: 'regular', finalGrade: 'B', outcome: 'passed', countsTowardCompletion: true })
  // MongoDB natural order must not determine the order shown to students.
  data.rows.CourseResult.reverse()
  const service = createAcademicService(data.models)
  const student = await service.findStudent(studentId)
  const oldTranscript = await service.transcript(student, '2024-2025')
  assert.equal(oldTranscript.terms.flatMap(term => term.results).length, 5)
  assert.ok(oldTranscript.terms.flatMap(term => term.results).every(row => row.finalGrade !== 'B'))
  const newTranscript = await service.transcript(student, '2025-2026')
  assert.deepEqual(newTranscript.terms[0].results.map(row => row.finalGrade), ['B'])
  const history = await service.history(student)
  assert.deepEqual(history.completedCourses.find(course => course.id === oid(12)).attempts.map(row => row.finalGrade), ['F', 'F', 'B'])
  assert.equal(history.remainingRequirements.some(group => group.key === 'core-12'), false)
})

test('a failed course remains mandatory when re-registered until an approved removal applies', async t => {
  const data = fixture()
  data.rows.Registration.push({ _id: oid(90), student: studentId, course: oid(12), term: oid(23), status: 'current' })
  const get = await startApi(t, data, { role: 'ta', inAdvisingSystem: true, active: true })
  assert.ok((await get(`${studentId}/mandatory-courses`)).body.data.candidates.some(course => course.id === oid(12)))
  data.approvedMandatoryCourseIds = [oid(12)]
  assert.equal((await get(`${studentId}/mandatory-courses`)).body.data.candidates.some(course => course.id === oid(12)), false)
})

test('all courses in an all-required group can be unattended; optional choices remain excluded', async t => {
  const data = fixture()
  const elective = data.rows.Curriculum[0].requirements.find(group => group.key === 'elective')
  for (const course of data.rows.Course) if ([oid(13), oid(14)].includes(course._id)) course.recommendedSemester = 2
  const get = await startApi(t, data, { role: 'coordinator', active: true })
  assert.equal((await get(`${studentId}/mandatory-courses`)).body.data.candidates.some(course => course.id === oid(13)), false)
  elective.requiredCount = 2
  const ids = (await get(`${studentId}/mandatory-courses`)).body.data.candidates.map(course => course.id)
  assert.ok(ids.includes(oid(13)) && ids.includes(oid(14)))
})

test('history returns verified staff permission independently of URL alias', async t => {
  const own = await startApi(t, fixture())
  for (const target of ['me', studentId]) {
    assert.equal((await own(`${target}/history`)).body.data.permissions.canViewMandatoryCourses, false)
  }
  for (const staffUser of [{ role: 'ta', inAdvisingSystem: true }, { role: 'coordinator' }]) {
    const staff = await startApi(t, fixture(), { ...staffUser, active: true, studentId })
    for (const target of ['me', studentId, otherStudentId]) {
      assert.equal((await staff(`${target}/history`)).body.data.permissions.canViewMandatoryCourses, true)
    }
  }
})

// Decode PDFKit's standard-font text runs to check the actual PDF output, not input fixtures.
function pdfText(buffer) {
  const raw = buffer.toString('latin1')
  let text = ''
  for (const match of raw.matchAll(/stream\r?\n/g)) {
    const end = raw.indexOf('endstream', match.index)
    let stream
    try { stream = inflateSync(buffer.subarray(match.index + match[0].length, end)).toString('latin1') } catch { continue }
    for (const run of stream.matchAll(/<([0-9a-f]+)>/gi)) text += Buffer.from(run[1], 'hex').toString('latin1')
  }
  return text
}

test('PDF endpoint downloads the authorized year with every makeup/repeated result', async t => {
  const get = await startApi(t, fixture())
  const response = await get('me/transcripts/2024-2025/pdf')
  assert.equal(response.status, 200)
  assert.match(response.contentType, /application\/pdf/)
  assert.match(response.disposition, /^attachment; filename="transcript-[a-f0-9]+-2024-2025\.pdf"$/)
  assert.equal(response.cache, 'private, no-store')
  assert.equal(response.body.subarray(0, 5).toString(), '%PDF-')
  const text = pdfText(response.body)
  for (const expected of ['64-12345', '2024-2025', 'Winter', 'Spring', 'Summer Round 1', 'First makeup', 'Second makeup', 'Attempt: 2']) assert.ok(text.includes(expected), expected)
  assert.equal(text.includes('TEST 14'), false)
  assert.equal(text.includes('2025-2026'), false)
  assert.equal((await get('me/transcripts/2023-2024/pdf')).status, 404)
  assert.equal((await get('me/transcripts/2025/pdf')).status, 400)
  const empty = await get('me/transcripts/2025-2026/pdf')
  assert.equal(empty.status, 200)
  assert.ok(pdfText(empty.body).includes('No results are available'))
})

test('PDF endpoint enforces active identity and roles, including staff access', async t => {
  for (const [user, status] of [[null, 401], [{ active: false, role: 'ta', inAdvisingSystem: true }, 401],
    [{ active: true, role: 'normal-student', studentId }, 403],
    [{ active: true, role: 'ta', inAdvisingSystem: true }, 200], [{ active: true, role: 'coordinator' }, 200]]) {
    const get = await startApi(t, fixture(), user)
    assert.equal((await get(`${studentId}/transcripts/2024-2025/pdf`)).status, status)
  }
})

test('long transcripts paginate and preserve the final attempt', async () => {
  const pdf = await buildTranscriptPdf({ student: { fullName: 'Long Transcript', studentId: '64-12345' }, academicYear: '2024-2025',
    terms: [{ season: 'Winter', results: Array.from({ length: 100 }, (_, index) => ({
      course: { code: `COURSE ${index}`, name: 'A course title that wraps '.repeat(6), creditHours: 6 },
      attemptNumber: index + 1, examType: 'regular', finalGrade: 'B', outcome: 'passed',
    })) }] })
  assert.ok((pdf.toString('latin1').match(/\/Type \/Page\b/g) || []).length > 1)
  assert.ok(pdfText(pdf).includes('COURSE 99'))
  assert.ok(pdfText(pdf).includes('Attempt: 100'))
})

test('unconfigured app reports its state without pretending academic routes are ready', async t => {
  const app = createApp()
  const server = app.listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections() }))
  const base = `http://127.0.0.1:${server.address().port}`
  assert.deepEqual(await (await fetch(`${base}/api/health`)).json(), { status: 'ok', academic: 'not-configured' })
  assert.equal((await fetch(`${base}/api/academic/students/me/history`)).status, 503)
  assert.throws(() => createApp({ academicDependencies: { models: fixture().models } }), /approved-removal/)
})
