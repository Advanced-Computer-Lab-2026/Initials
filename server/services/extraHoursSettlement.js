const mongoose = require('mongoose');
const crypto = require('node:crypto');
const Approval = require('../models/ExtraHoursApproval');
const Charge = require('../models/ExtraHoursCharge');
const Attempt = require('../models/PaymentAttempt');
const Deferred = require('../models/DeferredCharge');
const Installment = require('../models/UniversityInstallment');
const Wallet = require('../models/Wallet');
const Registration = require('../models/Registration');
const ExtraHoursRequest = require('../models/ExtraHoursRequest');
const gateway = require('./paymentGateway');
const notifications = require('./notificationDispatcher');
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };

async function owned(student, id, session) {
  if (!mongoose.isObjectIdOrHexString(id)) fail(400, 'Invalid charge reference.');
  const charge = await Charge.findOne({ _id: id, student }).session(session || null);
  if (!charge) fail(404, 'Payment charge not found.');
  return charge;
}
async function approved(charge, session) {
  const approval = await Approval.findOne({ _id: charge.approval, student: charge.student, status: 'approved' }).session(session || null);
  if (!approval || approval.amountMinor !== charge.amountMinor || approval.currency !== charge.currency) fail(409, 'The approved request has changed. Contact your coordinator.');
  return approval;
}
async function transaction(work) {
  return mongoose.connection.transaction(work);
}
async function list(student) {
  // Upstream approvals are trusted server records; students cannot supply prices or approvals.
  const approvals = await Approval.find({ student, status: 'approved' });
  for (const approval of approvals) {
    try {
      await Charge.updateOne({ approval: approval._id }, { $setOnInsert: { student, amountMinor: approval.amountMinor, currency: approval.currency } }, { upsert: true, runValidators: true });
    } catch (error) { if (error.code !== 11000) throw error; }
  }
  const charges = await Charge.find({ student }).populate({ path: 'approval', populate: [{ path: 'courses', select: 'courseCode name' }, { path: 'term', select: 'academicYear season' }] }).sort({ createdAt: -1 }).lean();
  const wallet = await Wallet.findOne({ student }).select('balance').lean();
  const installment = await Installment.findOne({ student, status: 'outstanding', dueAt: { $gt: new Date() } }).sort({ dueAt: 1 }).lean();
  return { charges, walletBalance: wallet?.balance || 0, installment, gatewayAvailable: Boolean(gateway.configured()) };
}
async function records(query, includeStudent = false) {
  const charges = await Charge.find(query)
    .populate({ path: 'approval', populate: [{ path: 'courses', select: 'courseCode name' }, { path: 'term', select: 'academicYear season' }] })
    .populate(includeStudent ? { path: 'student', select: 'fullName studentId email' } : [])
    .sort({ settledAt: -1, createdAt: -1 })
    .lean();
  const ids = charges.map(charge => charge._id);
  const [deferred, attempts] = await Promise.all([
    Deferred.find({ charge: { $in: ids } }).populate('installment').lean(),
    Attempt.find({ charge: { $in: ids } }).sort({ createdAt: -1 }).lean(),
  ]);
  const deferredByCharge = new Map(deferred.map(entry => [String(entry.charge), entry]));
  const latestAttemptByCharge = new Map();
  for (const attempt of attempts) if (!latestAttemptByCharge.has(String(attempt.charge))) latestAttemptByCharge.set(String(attempt.charge), attempt);
  return charges.map(charge => {
    const deferredCharge = deferredByCharge.get(String(charge._id)) || null;
    const latestAttempt = latestAttemptByCharge.get(String(charge._id)) || null;
    const status = charge.status === 'unpaid' && ['failed', 'cancelled'].includes(latestAttempt?.status) ? latestAttempt.status : charge.status;
    return {
      charge,
      status,
      settlementOption: charge.method || (latestAttempt ? 'gateway' : 'not selected'),
      reference: charge.reversal?.reference || (deferredCharge ? String(deferredCharge._id) : charge.reference || latestAttempt?.sessionId || null),
      date: charge.reversal?.at || charge.settledAt || latestAttempt?.updatedAt || charge.createdAt,
      deferredCharge,
    };
  });
}
async function history(student) {
  return records({ student });
}
async function financialRecords(filters = {}) {
  const all = await records({}, true);
  const search = String(filters.q || '').trim().toLowerCase();
  const dayStart = filters.date ? new Date(`${filters.date}T00:00:00.000Z`) : null;
  const dayEnd = filters.date ? new Date(`${filters.date}T23:59:59.999Z`) : null;
  return all.filter(record => {
    const date = new Date(record.date);
    if (dayStart && (date < dayStart || date > dayEnd)) return false;
    if (filters.option && record.settlementOption !== filters.option) return false;
    if (filters.status && record.status !== filters.status) return false;
    if (!search) return true;
    return [record.charge.student?.studentId, record.charge.approval?.sourceRequest, record.charge._id, record.reference]
      .filter(Boolean)
      .some(value => String(value).toLowerCase().includes(search));
  });
}
async function financialRecord(id) {
  if (!mongoose.isObjectIdOrHexString(id)) fail(404, 'Financial record not found.');
  const [record] = await records({ _id: id }, true);
  if (!record) fail(404, 'Financial record not found.');
  return record;
}
function notifyCoordinators(charge, action, key) {
  return notifications.safeEmit('FINANCIAL_RECORD_UPDATED', {
    studentId: charge.student,
    dedupeKey: key,
    details: `${action}: ${(charge.amountMinor / 100).toFixed(2)} ${charge.currency || 'EGP'}.`,
    link: `/extra-hours-financial-records/${charge._id}`,
  });
}
async function settle(student, id, method, verified) {
  const settled = await transaction(async session => {
    const charge = await owned(student, id, session);
    if (['paid', 'deferred'].includes(charge.status)) return charge;
    const approval = await approved(charge, session);
    if (method === 'gateway') {
      if (charge.status !== 'pending' || String(charge.activeAttempt) !== String(verified?.attempt)) fail(409, 'This payment attempt is no longer active.');
    } else if (charge.status !== 'unpaid') fail(409, 'A gateway payment is pending. Check or cancel it before choosing another method.');
    const now = new Date();
    const reference = method === 'gateway' ? verified.reference : crypto.randomUUID();
    if (method === 'wallet') {
      const amount = charge.amountMinor / 100;
      const wallet = await Wallet.findOneAndUpdate({ student, balance: { $gte: amount } }, { $inc: { balance: -amount } }, { session, returnDocument: 'after' });
      if (!wallet) fail(409, 'Your wallet balance is insufficient. Choose the gateway or defer the full amount.');
      wallet.balance = Math.round(wallet.balance * 100) / 100;
      wallet.transactions.push({ type: 'debit', amount, relatedRef: `Extra hours ${charge._id} / ${reference}`, balanceAfter: wallet.balance, createdAt: now });
      await wallet.save({ session });
    } else if (method === 'installment') {
      const installment = await Installment.findOne({ student, status: 'outstanding', dueAt: { $gt: now } }).sort({ dueAt: 1 }).session(session);
      if (!installment) fail(409, 'No upcoming university installment is available. Contact your coordinator.');
      // Touch the installment so simultaneous installment settlement conflicts safely.
      await Installment.updateOne({ _id: installment._id }, { $set: { updatedAt: now } }, { session });
      await Deferred.create([{ charge: charge._id, installment: installment._id, amountMinor: charge.amountMinor, confirmedAt: now }], { session });
    }
    charge.status = method === 'installment' ? 'deferred' : 'paid';
    charge.method = method;
    charge.reference = reference;
    charge.settledAt = now;
    await charge.save({ session });
    approval.activatedAt = now;
    await approval.save({ session });
    if (approval.sourceRequest) {
      const settlementOption = method === 'installment' ? 'Defer' : 'PayNow';
      const settlementStatus = method === 'installment' ? 'DeferredToNextInstallment' : 'Paid';
      await ExtraHoursRequest.updateOne(
        { _id: approval.sourceRequest, decision: 'Approved' },
        {
          $set: { settlementOption, settlementStatus, settledAt: now },
          $push: { history: { at: now, event: 'SettlementStatusChanged', decision: 'Approved', settlementOption, settlementStatus, by: { role: 'system' } } },
        },
        { session }
      );
    }
    for (const course of approval.graduationPlan ? [] : approval.courses) {
      await Registration.updateOne(
        { student, course, term: approval.term },
        { $setOnInsert: { status: 'current', sourceExtraHoursApproval: approval._id } },
        { upsert: true, session }
      );
    }
    if (method === 'gateway') await Attempt.updateOne({ _id: verified.attempt }, { $set: { status: 'paid' } }, { session });
    return charge;
  });
  await notifications.safeEmit(settled.status === 'deferred' ? 'CHARGE_DEFERRED' : 'PAYMENT_UPDATED', {
    studentId: student, dedupeKey: `${settled._id}:${settled.status}`,
    details: `${(settled.amountMinor / 100).toFixed(2)} EGP ${settled.status === 'deferred' ? 'deferred to the next installment' : 'paid successfully'}.`,
  });
  const action = settled.status === 'deferred' ? 'Deferred to next installment'
    : settled.method === 'wallet' ? 'Paid with wallet' : 'Paid through sandbox gateway';
  await notifyCoordinators(settled, action, `${settled._id}:${settled.status}`);
  return settled;
}
async function start(student, id) {
  if (!gateway.configured()) fail(503, 'Sandbox payments are not configured. Use your wallet or defer payment.');
  const { charge, attempt } = await transaction(async session => {
    const charge = await owned(student, id, session);
    await approved(charge, session);
    if (['paid', 'deferred'].includes(charge.status)) fail(409, 'This charge has already been settled.');
    if (charge.status === 'pending') return { charge, attempt: await Attempt.findById(charge.activeAttempt).session(session) };
    const [attempt] = await Attempt.create([{ charge: charge._id }], { session });
    charge.activeAttempt = attempt._id;
    charge.status = 'pending';
    await charge.save({ session });
    return { charge, attempt };
  });
  // Retain a pending attempt after network errors. The same idempotency key recovers it.
  if (!attempt) fail(409, 'Payment attempt is missing. Contact support.');
  if (attempt.checkoutUrl) {
    await notifyCoordinators(charge, 'Gateway checkout opened; payment pending', `${attempt._id}:pending`);
    return { url: attempt.checkoutUrl };
  }
  const checkout = await gateway.createCheckout(charge, attempt);
  if (checkout.livemode !== false) fail(502, 'Only sandbox checkout is supported.');
  await Attempt.updateOne({ _id: attempt._id, status: 'pending' }, { $set: { sessionId: checkout.id, checkoutUrl: checkout.url } });
  await notifyCoordinators(charge, 'Gateway checkout opened; payment pending', `${attempt._id}:pending`);
  return { url: checkout.url };
}
function verifyCheckout(charge, attempt, checkout) {
  if (checkout.livemode !== false || checkout.client_reference_id !== String(attempt._id) || checkout.amount_total !== charge.amountMinor || checkout.currency !== charge.currency.toLowerCase()) fail(409, 'Payment verification failed. Contact support.');
}
async function sync(student, id, cancel = false) {
  const charge = await owned(student, id);
  if (charge.status !== 'pending') return charge;
  let attempt = await Attempt.findById(charge.activeAttempt);
  if (!attempt.sessionId) { await start(student, id); attempt = await Attempt.findById(charge.activeAttempt); }
  let checkout = await gateway.retrieve(attempt.sessionId);
  verifyCheckout(charge, attempt, checkout);
  if (cancel && checkout.status === 'open') {
    try { checkout = await gateway.expire(attempt.sessionId); }
    catch { checkout = await gateway.retrieve(attempt.sessionId); }
  }
  if (checkout.payment_status === 'paid') return settle(student, id, 'gateway', { attempt: attempt._id, reference: checkout.payment_intent || checkout.id });
  if (checkout.status === 'expired') {
    const changed = await transaction(async session => {
      const current = await owned(student, id, session);
      if (current.status !== 'pending' || String(current.activeAttempt) !== String(attempt._id)) return;
      await Attempt.updateOne({ _id: attempt._id }, { $set: { status: cancel ? 'cancelled' : 'failed' } }, { session });
      current.status = 'unpaid';
      await current.save({ session });
      return true;
    });
    if (changed) {
      await notifications.safeEmit('PAYMENT_UPDATED', { studentId: student, dedupeKey: `${attempt._id}:expired`, details: cancel ? 'Checkout cancelled. No payment was taken.' : 'Checkout expired without payment. Choose a payment option to try again.' });
      await notifyCoordinators(charge, cancel ? 'Gateway checkout cancelled; no payment taken'
        : 'Gateway checkout expired; no payment taken', `${attempt._id}:expired`);
    }
  }
  return owned(student, id);
}
async function receipt(student, id) {
  const charge = await owned(student, id);
  if (!['paid', 'deferred'].includes(charge.status)) fail(409, 'A receipt is available only after payment or confirmed deferral.');
  const deferred = await Deferred.findOne({ charge: charge._id }).populate('installment').lean();
  return { title: charge.status === 'paid' ? 'Payment receipt' : 'Deferred-payment confirmation — NOT PAID', charge, deferred };
}

// Req 102: reverse a settled request atomically. This is intentionally separate from cancelling
// a still-open gateway checkout, which never activates an entitlement in the first place.
async function reverse(staff, id, reason) {
  if (!mongoose.isObjectIdOrHexString(id)) fail(404, 'Financial record not found.');
  const trimmedReason = typeof reason === 'string' ? reason.trim() : '';
  if (trimmedReason.length < 3 || trimmedReason.length > 500) {
    fail(400, 'Provide a cancellation reason between 3 and 500 characters.');
  }

  let studentId;
  let reversedCharge;
  const result = await transaction(async session => {
    const charge = await Charge.findById(id).session(session);
    if (!charge) fail(404, 'Financial record not found.');
    if (['refunded', 'cancelled'].includes(charge.status) || charge.reversal?.at) {
      fail(409, 'This charge has already been reversed.');
    }
    if (!['paid', 'deferred'].includes(charge.status)) {
      fail(409, 'Only a paid charge or an unpaid deferred charge can be cancelled.');
    }

    const approval = await Approval.findOne({ _id: charge.approval, student: charge.student, status: 'approved' }).session(session);
    if (!approval?.activatedAt) fail(409, 'The related extra-hours entitlement is not active and cannot be reversed.');

    studentId = charge.student;
    const now = new Date();
    const reference = `REV-${crypto.randomUUID()}`;
    const isPaid = charge.status === 'paid';
    let deferredCharge = null;

    if (isPaid) {
      const value = charge.amountMinor / 100;
      const wallet = await Wallet.findOneAndUpdate(
        { student: charge.student },
        { $setOnInsert: { student: charge.student }, $inc: { balance: value } },
        { session, upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
      );
      wallet.balance = Math.round(wallet.balance * 100) / 100;
      wallet.transactions.push({
        type: 'credit', amount: value,
        relatedRef: `Extra-hours refund ${charge._id} / ${reference}`,
        balanceAfter: wallet.balance, createdAt: now,
      });
      await wallet.save({ session });
    } else {
      deferredCharge = await Deferred.findOne({ charge: charge._id }).session(session);
      if (!deferredCharge || deferredCharge.status !== 'outstanding') {
        fail(409, 'Only an unpaid deferred charge can be cancelled.');
      }
      await Deferred.deleteOne({ _id: deferredCharge._id, status: 'outstanding' }, { session });
    }

    // Existing registrations never receive this marker, so ordinary curriculum enrollment is safe.
    await Registration.deleteMany({ sourceExtraHoursApproval: approval._id }, { session });
    approval.status = 'revoked';
    approval.activatedAt = undefined;
    await approval.save({ session });

    charge.status = isPaid ? 'refunded' : 'cancelled';
    charge.reversal = {
      kind: isPaid ? 'refund' : 'deferred-cancellation',
      reason: trimmedReason,
      by: staff.id,
      at: now,
      reference,
      ...(deferredCharge ? { deferredCharge: deferredCharge._id } : {}),
    };
    await charge.save({ session });

    if (approval.sourceRequest) {
      const settlementStatus = isPaid ? 'Refunded' : 'Cancelled';
      await ExtraHoursRequest.updateOne(
        { _id: approval.sourceRequest, decision: 'Approved' },
        {
          $set: { settlementStatus, settledAt: now },
          $push: { history: { at: now, event: 'Reversed', decision: 'Approved', settlementOption: isPaid ? 'PayNow' : 'Defer', settlementStatus, note: trimmedReason, by: { user: staff.id, role: staff.role } } },
        },
        { session, runValidators: true }
      );
    }

    reversedCharge = charge;
    return {
      message: isPaid
        ? 'The payment was refunded to the student wallet and the extra-hours entitlement was revoked.'
        : 'The unpaid deferred charge was removed from the next installment and the extra-hours entitlement was revoked.',
      reference,
      status: charge.status,
    };
  });
  await notifications.safeEmit(result.status === 'refunded' ? 'REFUND_ISSUED' : 'PAYMENT_UPDATED', { studentId, dedupeKey: result.reference, details: result.message });
  await notifyCoordinators(reversedCharge, result.status === 'refunded'
    ? 'Refunded to student wallet; extra hours revoked'
    : 'Deferred charge cancelled; extra hours revoked', result.reference);
  return result;
}
// The draft scheduler can consume these paid/deferred entitlements when enforcing hour limits.
async function activeEntitlements(student, term) {
  return Approval.find({ student, term, status: 'approved', activatedAt: { $ne: null } }).select('hours courses activatedAt').lean();
}
module.exports = { list, history, financialRecords, financialRecord, owned, settle, start, sync, receipt, reverse, verifyCheckout, activeEntitlements };
