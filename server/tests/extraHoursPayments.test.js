const notifications = require('../services/notificationDispatcher');
require('node:test').beforeEach(t => { t.mock.method(notifications, 'safeEmit', async () => ({ delivered: 1 })); });
const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const gateway = require('../services/paymentGateway');
const service = require('../services/extraHoursSettlement');
const User = require('../models/User');
const Approval = require('../models/ExtraHoursApproval');
const app = require('../src/app');
const mongoose = require('mongoose');
const Charge = require('../models/ExtraHoursCharge');
const Wallet = require('../models/Wallet');
const Installment = require('../models/UniversityInstallment');
const Deferred = require('../models/DeferredCharge');
const Registration = require('../models/Registration');
const Student = require('../models/Student');
const coordinatorNotices = () => notifications.safeEmit.mock.calls
  .filter(call => call.arguments[0] === 'FINANCIAL_RECORD_UPDATED').map(call => call.arguments[1]);

test('wallet and deferral settlement preserve ownership, amounts and single activation', async t => {
  const student = '670000000000000000000003';
  const id = '670000000000000000000004';
  let deducted = 0; let registered = 0; let deferred = 0;
  let balance = 200;
  let charge;
  let approval;
  const reset = () => {
    charge = { _id: id, student, approval: 'approval', amountMinor: 12550, currency: 'EGP', status: 'unpaid', save: async () => {} };
    approval = { amountMinor: 12550, currency: 'EGP', term: 'term', courses: ['course'], save: async () => {} };
  };
  reset();
  t.mock.method(mongoose.connection, 'transaction', async fn => fn({}));
  t.mock.method(Charge, 'findOne', filter => ({ session: async () => filter.student === student ? charge : null }));
  t.mock.method(Approval, 'findOne', () => ({ session: async () => approval }));
  t.mock.method(Wallet, 'findOneAndUpdate', async (filter, update) => {
    assert.equal(filter.student, student);
    assert.equal(filter.balance.$gte, 125.5);
    if (balance < 125.5) return null;
    deducted += 1;
    balance += update.$inc.balance;
    return { balance, transactions: [], save: async function () {
      assert.equal(this.transactions[0].amount, 125.5);
      assert.equal(this.transactions[0].balanceAfter, 74.5);
    } };
  });
  t.mock.method(Registration, 'updateOne', async filter => { assert.equal(filter.student, student); registered += 1; });
  t.mock.method(Installment, 'findOne', () => ({ sort: () => ({ session: async () => ({ _id: 'installment' }) }) }));
  t.mock.method(Installment, 'updateOne', async () => {});
  t.mock.method(Deferred, 'create', async rows => { assert.equal(rows[0].amountMinor, 12550); assert.equal(rows[0].installment, 'installment'); deferred += 1; });
  await assert.rejects(service.settle('another-student', id, 'wallet'), /not found/);
  balance = 1;
  await assert.rejects(service.settle(student, id, 'wallet'), /insufficient/);
  assert.equal(approval.activatedAt, undefined);
  assert.equal(deducted, 0);
  assert.equal(notifications.safeEmit.mock.callCount(), 0, 'failed payments must not notify success');
  balance = 200;
  await service.settle(student, id, 'wallet');
  await service.settle(student, id, 'wallet');
  assert.equal(notifications.safeEmit.mock.calls[0].arguments[0], 'PAYMENT_UPDATED');
  assert.equal(notifications.safeEmit.mock.calls[0].arguments[1].studentId, student);
  assert.equal(coordinatorNotices()[0].dedupeKey, coordinatorNotices()[1].dedupeKey);
  assert.equal(coordinatorNotices()[0].studentId, student);
  assert.equal(coordinatorNotices()[0].link, `/extra-hours-financial-records/${id}`);
  assert.match(coordinatorNotices()[0].details, /Paid with wallet: 125.50 EGP/);
  assert.equal(balance, 74.5);
  assert.equal(deducted, 1);
  assert.equal(registered, 1);
  assert.equal(charge.status, 'paid');
  assert.ok(approval.activatedAt);
  reset();
  await service.settle(student, id, 'installment');
  await service.settle(student, id, 'installment');
  assert.ok(notifications.safeEmit.mock.calls.some(call => call.arguments[0] === 'CHARGE_DEFERRED'));
  assert.match(coordinatorNotices()[2].details, /Deferred to next installment: 125.50 EGP/);
  assert.equal(deferred, 1);
  assert.equal(deducted, 1);
  assert.equal(charge.status, 'deferred');
  reset();
  balance = 200;
  approval.graduationPlan = 'future-plan';
  await service.settle(student, id, 'wallet');
  assert.equal(charge.status, 'paid');
  assert.ok(approval.activatedAt);
  assert.equal(registered, 2, 'settling a future plan must not register its planned courses');
  reset(); charge.status = 'pending';
  await assert.rejects(service.settle(student, id, 'wallet'), /pending/);
  await assert.rejects(service.settle(student, id, 'installment'), /pending/);
});

test('staff reversal refunds paid charges or removes only unpaid deferrals, once', async t => {
  const staff = { id: '670000000000000000000001', role: 'coordinator' };
  const id = '670000000000000000000004';
  let charge;
  let approval;
  let walletCredits = 0;
  let deferredDeletes = 0;
  let registrationDeletes = 0;
  let historyUpdates = 0;
  const reset = status => {
    charge = { _id: id, student: '670000000000000000000003', approval: 'approval', amountMinor: 12550, status, save: async () => {} };
    approval = { _id: 'approval', activatedAt: new Date(), status: 'approved', sourceRequest: '670000000000000000000006', save: async () => {} };
  };
  reset('paid');
  t.mock.method(mongoose.connection, 'transaction', async fn => fn({}));
  t.mock.method(Charge, 'findById', () => ({ session: async () => charge }));
  t.mock.method(Approval, 'findOne', () => ({ session: async () => approval }));
  t.mock.method(Wallet, 'findOneAndUpdate', async (_filter, update) => {
    assert.equal(update.$setOnInsert.balance, undefined, 'balance must only be updated by $inc');
    assert.equal(update.$inc.balance, 125.5);
    return { balance: 225.5, transactions: [], save: async function () { walletCredits += 1; } };
  });
  t.mock.method(Deferred, 'findOne', () => ({ session: async () => ({ _id: 'deferred', status: 'outstanding' }) }));
  t.mock.method(Deferred, 'deleteOne', async () => { deferredDeletes += 1; });
  t.mock.method(Registration, 'deleteMany', async filter => { assert.equal(filter.sourceExtraHoursApproval, 'approval'); registrationDeletes += 1; });
  t.mock.method(require('../models/ExtraHoursRequest'), 'updateOne', async () => { historyUpdates += 1; });

  const refunded = await service.reverse(staff, id, 'The course offering was cancelled.');
  assert.equal(notifications.safeEmit.mock.calls[0].arguments[0], 'REFUND_ISSUED');
  assert.equal(notifications.safeEmit.mock.calls[0].arguments[1].studentId, charge.student);
  assert.equal(refunded.status, 'refunded');
  assert.match(coordinatorNotices()[0].details, /Refunded to student wallet.*125.50 EGP/);
  assert.equal(coordinatorNotices()[0].dedupeKey, refunded.reference);
  assert.equal(charge.status, 'refunded');
  assert.equal(approval.status, 'revoked');
  assert.equal(walletCredits, 1);
  assert.equal(deferredDeletes, 0);
  assert.equal(registrationDeletes, 1);
  assert.equal(historyUpdates, 1);
  await assert.rejects(service.reverse(staff, id, 'The course offering was cancelled.'), /already been reversed/);

  reset('deferred');
  const cancelled = await service.reverse(staff, id, 'The student cancelled the approved request.');
  assert.equal(cancelled.status, 'cancelled');
  assert.match(coordinatorNotices()[1].details, /Deferred charge cancelled.*125.50 EGP/);
  assert.equal(charge.status, 'cancelled');
  assert.equal(walletCredits, 1);
  assert.equal(deferredDeletes, 1);
});

test('opening gateway checkout notifies coordinators as pending with a stable retry key', async t => {
  const Attempt = require('../models/PaymentAttempt');
  const charge = { _id: '670000000000000000000004', student: 'student', approval: 'approval',
    amountMinor: 12550, currency: 'EGP', status: 'unpaid', save: async () => {} };
  const attempt = { _id: 'attempt' };
  t.mock.method(mongoose.connection, 'transaction', async fn => fn({}));
  t.mock.method(Charge, 'findOne', () => ({ session: async () => charge }));
  t.mock.method(Approval, 'findOne', () => ({ session: async () => ({ amountMinor: 12550, currency: 'EGP' }) }));
  t.mock.method(Attempt, 'create', async () => [attempt]);
  t.mock.method(Attempt, 'findById', () => ({ session: async () => attempt }));
  t.mock.method(Attempt, 'updateOne', async (_filter, update) => Object.assign(attempt, update.$set));
  t.mock.method(gateway, 'configured', () => true);
  t.mock.method(gateway, 'createCheckout', async () => ({ id: 'checkout', url: 'https://checkout.example', livemode: false }));
  await service.start('student', charge._id);
  await service.start('student', charge._id);
  assert.equal(coordinatorNotices().length, 2);
  assert.equal(coordinatorNotices()[0].dedupeKey, coordinatorNotices()[1].dedupeKey);
  assert.match(coordinatorNotices()[0].details, /payment pending/);
  assert.equal(charge.status, 'pending');
  assert.equal(gateway.createCheckout.mock.callCount(), 1);
});

for (const outcome of ['paid', 'expired', 'cancelled', 'open']) {
  test(`gateway ${outcome} produces only the matching coordinator financial notification`, async t => {
    const Attempt = require('../models/PaymentAttempt');
    const charge = { _id: '670000000000000000000004', student: 'student', amountMinor: 12550,
      currency: 'EGP', status: 'pending', activeAttempt: 'attempt', save: async () => {} };
    const checkout = { livemode: false, client_reference_id: 'attempt', amount_total: 12550,
      currency: 'egp', status: outcome === 'expired' ? 'expired' : 'open',
      payment_status: outcome === 'paid' ? 'paid' : 'unpaid', payment_intent: 'verified-payment' };
    t.mock.method(mongoose.connection, 'transaction', async fn => fn({}));
    t.mock.method(Charge, 'findOne', () => ({ session: async () => charge }));
    t.mock.method(Approval, 'findOne', () => ({ session: async () => ({ amountMinor: 12550,
      currency: 'EGP', courses: [], save: async () => {} }) }));
    t.mock.method(Attempt, 'findById', async () => ({ _id: 'attempt', sessionId: 'checkout' }));
    t.mock.method(Attempt, 'updateOne', async () => {});
    t.mock.method(gateway, 'retrieve', async () => checkout);
    t.mock.method(gateway, 'expire', async () => ({ ...checkout, status: 'expired' }));
    await service.sync('student', charge._id, outcome === 'cancelled');
    if (outcome === 'open') {
      assert.equal(coordinatorNotices().length, 0);
      assert.equal(charge.status, 'pending');
    } else {
      assert.equal(coordinatorNotices().length, 1);
      const expected = { paid: /Paid through sandbox gateway/, expired: /expired; no payment taken/,
        cancelled: /cancelled; no payment taken/ };
      assert.match(coordinatorNotices()[0].details, expected[outcome]);
      assert.equal(charge.status, outcome === 'paid' ? 'paid' : 'unpaid');
      await service.sync('student', charge._id);
      assert.equal(coordinatorNotices().length, 1, 'rechecking the completed attempt sends no additional notification');
    }
  });
}

test('gateway signatures reject tampering, stale events and absent signatures', () => {
  const now = Date.now();
  const timestamp = Math.floor(now / 1000);
  const raw = Buffer.from(JSON.stringify({ livemode: false, type: 'checkout.session.completed' }));
  const secret = 'test-webhook-secret';
  const sig = crypto.createHmac('sha256', secret).update(`${timestamp}.`).update(raw).digest('hex');
  assert.equal(gateway.verifyWebhook(raw, `t=${timestamp},v1=${sig}`, secret, now).livemode, false);
  assert.throws(() => gateway.verifyWebhook(Buffer.from('{}'), `t=${timestamp},v1=${sig}`, secret, now));
  assert.throws(() => gateway.verifyWebhook(raw, `t=${timestamp},v1=${sig}`, secret, now + 600000));
  assert.throws(() => gateway.verifyWebhook(raw, '', secret, now));
});
test('checkout verification rejects wrong amount, currency, attempt and live payments', () => {
  const charge = { amountMinor: 12000, currency: 'EGP' };
  const attempt = { _id: 'attempt-1' };
  const checkout = { amount_total: 12000, currency: 'egp', client_reference_id: 'attempt-1', livemode: false };
  service.verifyCheckout(charge, attempt, checkout);
  for (const change of [{ amount_total: 1 }, { currency: 'usd' }, { client_reference_id: 'other' }, { livemode: true }]) {
    assert.throws(() => service.verifyCheckout(charge, attempt, { ...checkout, ...change }));
  }
});
test('approval amounts must be positive integer minor units', async () => {
  const approval = new Approval({ student: '670000000000000000000003', term: '670000000000000000000004', approvedBy: '670000000000000000000005', approvedAt: new Date(), hours: 3, courses: ['670000000000000000000006'], amountMinor: 10.5 });
  await assert.rejects(approval.validate());
  approval.amountMinor = 100;
  await approval.validate();
});
test('payment routes enforce role and identity and ignore client prices', async t => {
  const oldSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'payment-tests';
  let role = 'student'; let studentType = 'Advising';
  const id = '670000000000000000000003';
  t.mock.method(User, 'findById', () => ({ select: async () => ({ _id: id, role, studentType, isActive: true }) }));
  t.mock.method(service, 'settle', async (...args) => {
    assert.deepEqual(args, [id, '670000000000000000000004', 'wallet']);
    return { status: 'paid' };
  });
  t.mock.method(service, 'history', async student => {
    assert.equal(String(student), id);
    return [{ status: 'paid' }];
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); if (oldSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = oldSecret; });
  const url = `http://127.0.0.1:${server.address().port}/api/extra-hours/payments/670000000000000000000004/wallet`;
  const headers = { Authorization: `Bearer ${jwt.sign({ id }, process.env.JWT_SECRET)}`, 'Content-Type': 'application/json' };
  assert.equal((await fetch(url, { method: 'POST' })).status, 401);
  assert.equal((await fetch(url, { method: 'POST', headers, body: JSON.stringify({ amountMinor: 1, student: 'other' }) })).status, 200);
  const historyUrl = `http://127.0.0.1:${server.address().port}/api/extra-hours/payments/history`;
  const history = await fetch(historyUrl, { headers });
  assert.equal(history.status, 200);
  assert.deepEqual(await history.json(), [{ status: 'paid' }]);
  studentType = 'Normal';
  assert.equal((await fetch(url, { method: 'POST', headers })).status, 403);
  role = 'administrator'; studentType = 'Advising';
  assert.equal((await fetch(url, { method: 'POST', headers })).status, 403);
});

test('financial records are available only to staff for the selected student', async t => {
  const oldSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'financial-record-tests';
  let role = 'coordinator';
  const staffId = '670000000000000000000003';
  const studentId = '670000000000000000000004';
  t.mock.method(User, 'findById', () => ({ select: async () => ({ _id: staffId, role, isActive: true }) }));
  t.mock.method(Student, 'findById', id => ({ select: () => ({ lean: async () => String(id) === studentId ? { _id: studentId, studentType: 'Advising' } : null }) }));
  t.mock.method(service, 'history', async id => {
    assert.equal(String(id), studentId);
    return [{ charge: { _id: 'charge' }, status: 'deferred' }];
  });
  let receivedFilters = null;
  t.mock.method(service, 'financialRecords', async filters => { receivedFilters = filters; return [{ charge: { _id: 'all-charge' }, status: 'paid' }]; });
  t.mock.method(service, 'financialRecord', async id => {
    assert.equal(id, '670000000000000000000005');
    return { charge: { _id: id }, status: 'paid' };
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); if (oldSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = oldSecret; });
  const url = `http://127.0.0.1:${server.address().port}/api/extra-hours/financial-records/student/${studentId}`;
  const headers = { Authorization: `Bearer ${jwt.sign({ id: staffId }, process.env.JWT_SECRET)}` };
  const result = await fetch(url, { headers });
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), [{ charge: { _id: 'charge' }, status: 'deferred' }]);
  const allUrl = `http://127.0.0.1:${server.address().port}/api/extra-hours/financial-records`;
  const allRecords = await fetch(`${allUrl}?q=61-1006&date=2026-11-07&option=wallet&status=paid`, { headers });
  assert.equal(allRecords.status, 200);
  assert.deepEqual(await allRecords.json(), [{ charge: { _id: 'all-charge' }, status: 'paid' }]);
  assert.deepEqual(receivedFilters, { q: '61-1006', date: '2026-11-07', option: 'wallet', status: 'paid' });
  assert.equal((await fetch(`${allUrl}?status=not-a-status`, { headers })).status, 400);
  const details = await fetch(`${allUrl}/charge/670000000000000000000005`, { headers });
  assert.equal(details.status, 200);
  assert.deepEqual(await details.json(), { charge: { _id: '670000000000000000000005' }, status: 'paid' });
  role = 'student';
  assert.equal((await fetch(url, { headers })).status, 403);
  role = 'administrator';
  assert.equal((await fetch(`${url}-missing`, { headers })).status, 404);
});
