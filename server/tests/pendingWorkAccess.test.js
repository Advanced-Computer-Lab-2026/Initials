const { test } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Student = require('../models/Student');
const WorkflowAction = require('../models/WorkflowAction');
const app = require('../src/app');

// Req 122: the pending-work endpoint is for coordinators only. The page hides itself from
// other roles, but this checks the server refuses them too. No real database is used.
test('only a coordinator can call GET /api/students/pending-work', async (t) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'isolated-test-secret';

  const accounts = [
    { _id: '670000000000000000000011', fullName: 'Test Coordinator', email: 'coordinator@guc.edu.eg', role: 'coordinator', isActive: true },
    { _id: '670000000000000000000012', fullName: 'Test Admin', email: 'admin@guc.edu.eg', role: 'administrator', isActive: true },
    { _id: '670000000000000000000013', fullName: 'Test Advisor', email: 'advisor@guc.edu.eg', role: 'ta', inAdvisingSystem: true, isActive: true },
    { _id: '670000000000000000000014', fullName: 'Test Student', email: 'student@student.guc.edu.eg', role: 'student', isActive: true },
  ];
  const [coordinator, administrator, advisor, student] = accounts;

  const sampleStudent = { _id: 'aaaaaaaaaaaaaaaaaaaaaaaa', fullName: 'Sample Student', email: 'sample@student.guc.edu.eg', studentId: '59-1001', studentType: 'Normal', major: 'CS', currentSemester: 3, isActive: true };
  const originals = { findById: User.findById, studentFind: Student.find, aggregate: WorkflowAction.aggregate };
  User.findById = (id) => ({ select: async () => accounts.find((account) => account._id === String(id)) });
  Student.find = () => ({ populate: () => ({ sort: () => ({ lean: async () => [sampleStudent] }) }) });
  WorkflowAction.aggregate = async () => [];

  for (const model of ['SlotChangeRequest', 'MandatoryRemovalRequest', 'ExtraHoursRequest', 'ExitExamRequest', 'GraduationPlan']) {
    t.mock.method(require('../models/' + model), 'find', () => ({ select: () => ({ lean: async () => model === 'SlotChangeRequest' ? [{ _id: 'slot1', student: sampleStudent._id, createdAt: new Date() }] : [] }) }));
  }
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const get = (path, account) => fetch(base + path, {
    headers: account ? { Authorization: `Bearer ${jwt.sign({ id: account._id }, process.env.JWT_SECRET)}` } : {},
  });

  try {
    await t.test('no token, an administrator, an advisor and a student are all refused', async () => {
      assert.equal((await get('/api/students/pending-work')).status, 401);
      assert.equal((await get('/api/students/pending-work', administrator)).status, 403);
      assert.equal((await get('/api/students/pending-work', advisor)).status, 403);
      assert.equal((await get('/api/students/pending-work', student)).status, 403);
    });

    await t.test('a coordinator gets the grouped dashboard data', async () => {
      const response = await get('/api/students/pending-work', coordinator);
      assert.equal(response.status, 200);
      const data = await response.json();
      assert.deepEqual(data.summary, { studentCount: 1, blockedCount: 1, requestCount: 1 });
      assert.deepEqual(Object.keys(data.groups).sort(), ['advisor', 'requestType', 'studentType']);
      assert.deepEqual(data.unavailableRequestTypes, []);
      assert.equal(data.groups.studentType.find((group) => group.key === 'Normal').students[0].studentId, '59-1001');
    });

    await t.test('administrators can still use the other student routes on that router', async () => {
      assert.equal((await get('/api/students/workflow-status', administrator)).status, 200);
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    User.findById = originals.findById;
    Student.find = originals.studentFind;
    WorkflowAction.aggregate = originals.aggregate;
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});
