const mongoose = require('mongoose');
const JTAOffer = require('../models/JTAOffer');
const Notification = require('../models/Notification');

function assertJTA(condition, status, message) {
  if (!condition) throw Object.assign(new Error(message), { jtaStatus: status });
}

const sameId = (left, right) => String(left) === String(right);
const labsOverlap = (left, right) => left.day === right.day
  && left.startTime < right.endTime && right.startTime < left.endTime;

function rejectedSlots(application) {
  if (application.status === 'pending' || application.rejectedLabSlotIds?.length) {
    return application.rejectedLabSlotIds || [];
  }
  return application.selectedLabSlotIds.filter(slot =>
    !application.acceptedLabSlotIds.some(accepted => sameId(accepted, slot)));
}

function pendingSlots(application) {
  if (application.status !== 'pending') return [];
  const decided = new Set([...application.acceptedLabSlotIds, ...rejectedSlots(application)].map(String));
  return application.selectedLabSlotIds.filter(id => !decided.has(String(id)));
}

function labAvailability(offer) {
  const filled = new Map();
  for (const application of offer.applications) {
    for (const slot of application.acceptedLabSlotIds) {
      const id = String(slot);
      filled.set(id, (filled.get(id) || 0) + 1);
    }
  }
  return new Map(offer.labs.map(lab => {
    const id = String(lab.slot?._id ?? lab.slot);
    const filledCount = filled.get(id) || 0;
    const vacancies = Math.min(lab.vacancies ?? 2, 2);
    return [id, {
      filled: filledCount,
      vacancies,
      remaining: lab.filledAcrossOffers ? 0 : Math.max(0, vacancies - filledCount),
    }];
  }));
}

async function deliverNotifications(offer) {
  for (const event of offer.pendingNotifications) {
    const key = { recipient: event.recipient, dedupeKey: 'jta:' + event._id };
    try {
      await Notification.updateOne(key, {
        $setOnInsert: {
          ...key, type: 'jta-recruitment', title: event.title, message: event.message, link: event.link, isRead: false,
        },
      }, { upsert: true });
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
    await JTAOffer.updateOne({ _id: offer._id }, { $pull: { pendingNotifications: { _id: event._id } } });
  }
}

async function editOffer(id, edit, { applying = false, deciding = false, session } = {}) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const query = JTAOffer.findById(id);
    const offer = await (session ? query.session(session) : query);
    assertJTA(offer, 404, 'JTA offer not found.');
    if (applying) {
      assertJTA(offer.reviewDeadline && offer.deadline && offer.deadline > new Date(),
        409, 'This offer is closed to applications.');
      offer.$where = { $expr: { $gt: ['$deadline', '$$NOW'] } };
    }
    if (deciding) {
      const now = new Date();
      assertJTA(offer.deadline && offer.deadline <= now, 409, 'Decisions open after the application deadline.');
      assertJTA(offer.reviewDeadline && offer.reviewDeadline > now && !offer.reviewFinalizedAt, 409,
        'The TA decision deadline has passed.');
      offer.$where = {
        reviewFinalizedAt: null,
        $expr: { $and: [{ $lte: ['$deadline', '$$NOW'] }, { $gt: ['$reviewDeadline', '$$NOW'] }] },
      };
    }
    for (const lab of offer.labs) {
      if (lab.vacancies > 2) lab.vacancies = 2;
    }
    const result = await edit(offer);
    if (!offer.isModified()) return result;
    try {
      await offer.save(session ? { session } : undefined);
    } catch (error) {
      if (deciding && ['VersionError', 'DocumentNotFoundError'].includes(error.name)) {
        assertJTA(false, 409, 'The offer changed or the TA decision deadline passed. Refresh and try again.');
      }
      if (session || !['VersionError', 'DocumentNotFoundError'].includes(error.name)) throw error;
      continue;
    }
    if (!session) await deliverNotifications(offer).catch(error => console.error('JTA notification delivery failed', error));
    return result;
  }
  assertJTA(false, 409, 'The offer changed. Refresh and try again.');
}

async function decideOffer(id, edit) {
  const session = await mongoose.startSession();
  let result;
  try {
    result = await session.withTransaction(() => editOffer(id, offer => edit(offer, session), { session, deciding: true }));
  } finally {
    await session.endSession();
  }
  try {
    const offer = await JTAOffer.findById(id).select('pendingNotifications').lean();
    if (offer) await deliverNotifications(offer);
  } catch (error) {
    console.error('JTA notification delivery failed', error);
  }
  return result;
}

async function finalizeExpiredOffer(id) {
  return editOffer(id, offer => {
    const now = new Date();
    if (!offer.reviewDeadline || offer.reviewDeadline > now || offer.reviewFinalizedAt) return;
    for (const application of offer.applications) {
      const pending = pendingSlots(application);
      if (!pending.length) continue;
      application.rejectedLabSlotIds.push(...pending);
      application.status = application.acceptedLabSlotIds.length ? 'accepted' : 'rejected';
      application.decidedAt = now;
      offer.pendingNotifications.push({
        recipient: application.student,
        title: 'Pending JTA lab requests rejected',
        message: 'The TA decision deadline passed before your remaining lab requests were accepted.',
        link: '/student/jta?view=applications',
      });
    }
    offer.reviewFinalizedAt = now;
  });
}

function startJTANotificationScheduler() {
  let running = false;
  async function run() {
    if (running) return;
    running = true;
    try {
      const expired = JTAOffer.find({ reviewFinalizedAt: null, reviewDeadline: { $lte: new Date() } })
        .select('_id').lean().cursor();
      for await (const offer of expired) {
        await finalizeExpiredOffer(offer._id).catch(error => console.error('JTA deadline finalization failed', error));
      }
      const offers = JTAOffer.find({ 'pendingNotifications.0': { $exists: true } })
        .select('pendingNotifications').lean().cursor();
      for await (const offer of offers) {
        await deliverNotifications(offer).catch(error => console.error('JTA notification retry failed', error));
      }
    } catch (error) {
      console.error('JTA notification scheduler failed', error);
    } finally {
      running = false;
    }
  }
  void run();
  setInterval(run, 30_000).unref();
}

module.exports = {
  assertJTA, sameId, labsOverlap, rejectedSlots, pendingSlots, labAvailability,
  editOffer, decideOffer, finalizeExpiredOffer, startJTANotificationScheduler,
};
