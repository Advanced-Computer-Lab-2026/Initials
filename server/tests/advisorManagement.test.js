const { test } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const Student = require('../models/Student');
const AdvisorAssignment = require('../models/AdvisorAssignment');
const mail = require('../utils/sendEmail');
const app = require('../src/app');

test('advisor membership, assignment and access', async (t) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'isolated-test-secret';
  const account = (id, fields) => ({ _id: `67000000000000000000000${id}`, isActive: true, inAdvisingSystem: false, async save() {}, ...fields });
  const coordinator = account(1, { fullName: 'Test Coordinator', email: 'coordinator@guc.edu.eg', role: 'coordinator' });
  const newAdvisor = account(2, { fullName: 'New Advisor', email: 'new.advisor@guc.edu.eg', role: 'advisor' });
  const busyAdvisor = account(3, { fullName: 'Busy Advisor', email: 'busy.advisor@guc.edu.eg', role: 'advisor', inAdvisingSystem: true });
  const inactiveAdvisor = account(4, { fullName: 'Inactive Advisor', email: 'inactive.advisor@guc.edu.eg', role: 'advisor', isActive: false });
  const accounts = [coordinator, newAdvisor, busyAdvisor, inactiveAdvisor];
  const assignedCount = { [busyAdvisor._id]: 2 };
  const student = { _id: '670000000000000000000009', fullName: 'Test Student', studentId: '64-12345', advisor: null, async save() {} };
  const sent = [];
  const historyRows = [];

  const originals = [
    [User, 'findById'], [User, 'findOne'], [User, 'find'], [Student, 'findOne'], [Student, 'countDocuments'],
    [AdvisorAssignment, 'find'], [AdvisorAssignment, 'findOne'], [AdvisorAssignment, 'create'],
    [mongoose, 'startSession'], [mail, 'sendEmail'],
  ].map(([target, name]) => [target, name, target[name]]);
  User.findById = (id) => ({ select: async () => accounts.find((item) => item._id === String(id)) });
  User.findOne = (query) => {
    const found = accounts.find((item) => item.email === query.email && item.role === query.role && (query.isActive === undefined || item.isActive === query.isActive));
    return { select: async () => found, session: async () => found };
  };
  User.find = ({ role }) => ({ select: () => ({ sort: () => ({ lean: async () => accounts.filter((item) => item.role === role) }) }) });
  Student.findOne = ({ studentId }) => ({ session: async () => (studentId === student.studentId ? student : null) });
  Student.countDocuments = async ({ advisor }) => assignedCount[advisor] || 0;
  AdvisorAssignment.find = () => ({ populate: () => ({ sort: () => ({ lean: async () => [] }) }) });
  AdvisorAssignment.findOne = () => ({ session: async () => null });
  AdvisorAssignment.create = async (rows) => { historyRows.push(...rows); };
  mongoose.startSession = async () => ({ withTransaction: (work) => work(), endSession: async () => {} });
  mail.sendEmail = async (message) => { sent.push(message); };

  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const tokenFor = (user) => jwt.sign({ id: user._id }, process.env.JWT_SECRET);
  const request = async (method, path, user, body) => {
    const response = await fetch(base + path, {
      method,
      headers: { Authorization: `Bearer ${tokenFor(user)}`, 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, data: await response.json() };
  };

  try {
    await t.test('searching a valid email shows the advisor full name and membership', async () => {
      const { status, data } = await request('GET', '/api/advisors/search?email=New.Advisor@guc.edu.eg', coordinator);
      assert.equal(status, 200);
      assert.equal(data.advisor.fullName, 'New Advisor');
      assert.equal(data.advisor.inAdvisingSystem, false);
      assert.equal((await request('GET', '/api/advisors/search?email=nobody@guc.edu.eg', coordinator)).status, 404);
    });
    await t.test('a coordinator can list every advisor account with its membership', async () => {
      const { status, data } = await request('GET', '/api/advisors', coordinator);
      assert.equal(status, 200);
      assert.deepEqual(data.advisors.map((advisor) => advisor.email), [newAdvisor.email, busyAdvisor.email, inactiveAdvisor.email]);
      assert.deepEqual(Object.keys(data.advisors[0]), ['fullName', 'email', 'isActive', 'inAdvisingSystem']);
      assert.equal((await request('GET', '/api/advisors', busyAdvisor)).status, 403);
    });
    await t.test('only a coordinator can add or remove advisors', async () => {
      assert.equal((await request('POST', '/api/advisors', busyAdvisor, { email: newAdvisor.email })).status, 403);
      assert.equal(newAdvisor.inAdvisingSystem, false);
    });
    await t.test('an advisor outside the advising system cannot be assigned or open advisor pages', async () => {
      const assign = await request('POST', '/api/advisors/assign', coordinator, { studentId: student.studentId, advisorEmail: newAdvisor.email });
      assert.equal(assign.status, 400);
      assert.equal(student.advisor, null);
      const page = await request('GET', '/api/advisor/students', newAdvisor);
      assert.equal(page.status, 403);
      assert.equal(page.data.message, 'You are not in the advising system.');
    });
    await t.test('adding an advisor switches membership and emails them', async () => {
      const { status, data } = await request('POST', '/api/advisors', coordinator, { email: newAdvisor.email });
      assert.equal(status, 200);
      assert.equal(data.advisor.inAdvisingSystem, true);
      assert.equal(data.emailSent, true);
      assert.equal(newAdvisor.inAdvisingSystem, true);
      assert.equal(sent.at(-1).to, newAdvisor.email);
      assert.match(sent.at(-1).subject, /Added/);
      assert.equal((await request('POST', '/api/advisors', coordinator, { email: newAdvisor.email })).status, 409);
      assert.equal((await request('POST', '/api/advisors', coordinator, { email: inactiveAdvisor.email })).status, 400);
      assert.equal(inactiveAdvisor.inAdvisingSystem, false);
    });
    await t.test('an added advisor can be assigned and the assignment is recorded in the history', async () => {
      const { status, data } = await request('POST', '/api/advisors/assign', coordinator, { studentId: student.studentId, advisorEmail: newAdvisor.email });
      assert.equal(status, 200);
      assert.equal(data.message, 'Test Student (64-12345) is now assigned to New Advisor.');
      assert.equal(student.advisor, newAdvisor._id);
      assert.equal(historyRows.length, 1);
      assert.equal(historyRows[0].student, student._id);
      assert.equal(historyRows[0].advisor, newAdvisor._id);
      const again = await request('POST', '/api/advisors/assign', coordinator, { studentId: student.studentId, advisorEmail: newAdvisor.email });
      assert.equal(again.data.message, 'Test Student (64-12345) is already assigned to New Advisor.');
      assert.equal(again.data.changed, false);
      const missing = await request('POST', '/api/advisors/assign', coordinator, { studentId: '64-99999', advisorEmail: newAdvisor.email });
      assert.equal(missing.status, 404);
      assert.equal(missing.data.message, 'No advising student was found with ID 64-99999.');
    });
    await t.test('removal is blocked while the advisor still has students', async () => {
      const emails = sent.length;
      const { status, data } = await request('PATCH', '/api/advisors/remove', coordinator, { email: busyAdvisor.email });
      assert.equal(status, 409);
      assert.match(data.message, /2 assigned students/);
      assert.equal(busyAdvisor.inAdvisingSystem, true);
      assert.equal(sent.length, emails);
    });
    await t.test('removing an advisor keeps the account, emails them and survives an email failure', async () => {
      assignedCount[busyAdvisor._id] = 0;
      const removed = await request('PATCH', '/api/advisors/remove', coordinator, { email: busyAdvisor.email });
      assert.equal(removed.status, 200);
      assert.equal(busyAdvisor.inAdvisingSystem, false);
      assert.equal(busyAdvisor.isActive, true);
      assert.match(sent.at(-1).subject, /Removed/);
      assert.equal((await request('PATCH', '/api/advisors/remove', coordinator, { email: busyAdvisor.email })).status, 409);
      mail.sendEmail = async () => { throw new Error('SMTP down'); };
      const added = await request('POST', '/api/advisors', coordinator, { email: busyAdvisor.email });
      assert.equal(added.status, 200);
      assert.equal(added.data.emailSent, false);
      assert.equal(busyAdvisor.inAdvisingSystem, true);
    });
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    for (const [target, name, original] of originals) target[name] = original;
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});
