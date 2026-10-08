const { test } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const CourseOffering = require('../models/CourseOffering');
const { Slot } = require('../models/Slot');
const { instructors, seedInstructors } = require('../seed/seedInstructors');
const Instructor = require('../models/Instructor');
const app = require('../src/app');

test('account access and instructor identities', async (t) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'isolated-test-secret';
  const password = await bcrypt.hash('1234', 4);
  const accounts = [
    { _id: '670000000000000000000001', fullName: 'Test Admin', email: 'admin@guc.edu.eg', role: 'administrator', isActive: true, password },
    { _id: '670000000000000000000002', fullName: 'Test Advisor', email: 'advisor@guc.edu.eg', role: 'advisor', isActive: true, password },
    { _id: '670000000000000000000003', fullName: 'Test Student', email: 'student@student.guc.edu.eg', role: 'student', isActive: true, password, studentId: '64-12345', resetOtpHash: 'private-reset-hash' },
  ];
  const originals = Object.fromEntries(['find', 'findOne', 'findById', 'findOneAndUpdate'].map((name) => [name, User[name]]));
  const notAdministrator = (filter) => (account) => { assert.deepEqual(filter.role, { $ne: 'administrator' }); return account.role !== 'administrator'; };
  const publicAccount = (account) => account && Object.fromEntries(Object.entries(account).filter(([key]) => ['_id', 'fullName', 'email', 'role', 'isActive'].includes(key)));
  User.findById = (id) => ({ select: async () => accounts.find((account) => account._id === String(id)) });
  User.findOne = async ({ email }) => accounts.find((account) => account.email === email);
  User.find = (filter) => ({ select(fields) {
    assert(!fields.includes('password')); assert(!fields.includes('resetOtp'));
    // Other features also list users; only the user-management list must leave administrators out.
    const listed = filter?.role?.$ne === 'administrator' ? accounts.filter(notAdministrator(filter)) : accounts;
    return { sort: () => ({ lean: async () => listed.map(publicAccount) }) };
  } });
  User.findOneAndUpdate = (filter, update) => {
    assert.deepEqual(Object.keys(update.$set), ['isActive']);
    const account = accounts.filter(notAdministrator(filter)).find((item) => item._id === filter._id);
    if (account) account.isActive = update.$set.isActive;
    return { select: () => ({ lean: async () => publicAccount(account) }) };
  };
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const tokenFor = (account) => jwt.sign({ id: account._id }, process.env.JWT_SECRET);
  const adminToken = tokenFor(accounts[0]);
  const studentToken = tokenFor(accounts[2]);
  const request = (path, token, body, method = body ? 'PATCH' : 'GET') => fetch(base + path, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  try {
    await t.test('only an active administrator can list or change users', async () => {
      assert.equal((await request('/api/users')).status, 401);
      assert.equal((await request('/api/users', tokenFor(accounts[1]))).status, 403);
      assert.equal((await request(`/api/users/${accounts[2]._id}/status`, studentToken, { isActive: false })).status, 403);
      assert.equal(accounts[2].isActive, true);
      const response = await request('/api/users', adminToken);
      assert.equal(response.status, 200);
      const data = await response.json();
      assert.equal(data.users.length, 2);
      assert(data.users.every((user) => user.role !== 'administrator'));
      assert(!JSON.stringify(data).includes('password'));
      assert(!JSON.stringify(data).includes('resetOtp'));
    });
    await t.test('deactivation blocks correct-password login and an existing token', async () => {
      const response = await request(`/api/users/${accounts[2]._id}/status`, adminToken, { isActive: false });
      assert.equal(response.status, 200);
      assert.equal((await response.json()).user.isActive, false);
      const login = await request('/api/auth/login', null, { email: accounts[2].email, password: '1234' }, 'POST');
      assert.equal(login.status, 403);
      assert.equal((await login.json()).message, 'Your account has been deactivated.');
      const session = await request('/api/notifications', studentToken);
      assert.equal(session.status, 401);
      assert.equal((await session.json()).message, 'Your account has been deactivated.');
      assert.equal(accounts[2].password, password);
      assert.equal(accounts[2].studentId, '64-12345');
    });
    await t.test('reactivation restores login and wrong passwords stay rejected', async () => {
      assert.equal((await request(`/api/users/${accounts[2]._id}/status`, adminToken, { isActive: true })).status, 200);
      const login = await request('/api/auth/login', null, { email: accounts[2].email, password: '1234' }, 'POST');
      assert.equal(login.status, 200);
      assert((await login.json()).token);
      assert.equal((await request('/api/auth/login', null, { email: accounts[2].email, password: 'wrong' }, 'POST')).status, 401);
    });
    await t.test('malformed and missing account updates are rejected', async () => {
      assert.equal((await request(`/api/users/${accounts[2]._id}/status`, adminToken, { isActive: 'false' })).status, 400);
      assert.equal((await request('/api/users/not-an-id/status', adminToken, { isActive: false })).status, 400);
      assert.equal((await request('/api/users/670000000000000000000099/status', adminToken, { isActive: false })).status, 404);
      assert.equal(accounts[2].isActive, true);
    });
    await t.test('instructors are separate records with multiple courses and majors', async () => {
      const instructor = new Instructor(instructors[0]);
      await instructor.validate();
      assert.equal(Instructor.collection.name, 'instructors');
      assert(instructor.courseNames.length > 1);
      assert(instructor.majors.length > 1);
      assert.equal(CourseOffering.schema.path('instructors').embeddedSchemaType.options.ref, 'Instructor');
      assert.equal(Slot.schema.path('instructor').options.ref, 'Instructor');
      assert.equal(new Slot({ capacity: 20, assignedCount: 5 }).toJSON().remainingCapacity, 15);
      const originalFind = Instructor.find;
      const originalBulk = Instructor.bulkWrite;
      try {
        Instructor.find = () => ({ select: () => ({ sort: () => ({ lean: async () => instructors }) }) });
        assert.equal((await request('/api/instructors', studentToken)).status, 403);
        const result = await request('/api/instructors', adminToken);
        assert.equal(result.status, 200);
        assert.deepEqual(await result.json(), instructors);
        Instructor.bulkWrite = async (operations) => {
          assert.equal(operations.length, 5);
          for (const { updateOne } of operations) {
            assert.deepEqual(Object.keys(updateOne.update), ['$setOnInsert']);
            assert.equal(updateOne.upsert, true);
          }
        };
        await seedInstructors();
      } finally { Instructor.find = originalFind; Instructor.bulkWrite = originalBulk; }
    });
    await t.test('filter options include absent workflow states and unassigned advisors', async () => {
      const response = await request('/api/students/filter-options', adminToken);
      assert.equal(response.status, 200);
      const options = await response.json();
      assert(options.status.includes('Processed'));
      assert(options.status.includes('Swap Expired'));
      assert(options.advisor.includes('No advisor'));
      assert(options.major.includes('CS'));
      assert(options.account.includes('inactive'));
      assert.equal(options.semester.length, 10);
    });
    await t.test('an existing login account cannot be assigned as an instructor', async () => {
      const Course = require('../models/Course');
      const Term = require('../models/Term');
      const originals = [Course.findById, Term.findById, CourseOffering.findOne, Instructor.countDocuments];
      try {
        Course.findById = async () => ({ offeringSeason: ['Winter'] });
        Term.findById = async () => ({ season: 'Winter' });
        CourseOffering.findOne = async () => null;
        Instructor.countDocuments = async ({ _id }) => {
          assert.deepEqual(_id.$in, [accounts[1]._id]);
          return 0;
        };
        const response = await request('/api/offerings', adminToken, {
          course: '670000000000000000000010', term: '670000000000000000000011',
          instructors: [accounts[1]._id], eligibleGroups: [{ major: 'CS', semester: 1 }],
        }, 'POST');
        assert.equal(response.status, 400);
        assert.equal((await response.json()).message, 'Choose instructors from the instructor directory.');
      } finally {
        [Course.findById, Term.findById, CourseOffering.findOne, Instructor.countDocuments] = originals;
      }
    });
    await t.test('administrators cannot deactivate an administrator, including themselves', async () => {
      const otherAdmin = { ...accounts[0], _id: '670000000000000000000004', email: 'second.admin@guc.edu.eg' };
      accounts.push(otherAdmin);
      try {
        for (const admin of [otherAdmin, accounts[0]]) {
          const response = await request(`/api/users/${admin._id}/status`, adminToken, { isActive: false });
          assert.equal(response.status, 404);
          assert.equal(admin.isActive, true);
        }
        const login = await request('/api/auth/login', null, { email: otherAdmin.email, password: '1234' }, 'POST');
        assert.equal(login.status, 200);
      } finally { accounts.pop(); }
    });
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    Object.assign(User, originals);
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});
