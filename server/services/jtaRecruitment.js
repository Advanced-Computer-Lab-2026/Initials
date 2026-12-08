const JTAOffer = require('../models/JTAOffer');
const Notification = require('../models/Notification');

function assertJTA(condition, status, message) {
  if (!condition) throw Object.assign(new Error(message), { jtaStatus: status });
}

const sameId = (left, right) => String(left) === String(right);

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
    return [id, {
      filled: filledCount,
      vacancies: lab.vacancies ?? null,
      remaining: lab.vacancies == null ? null : Math.max(0, lab.vacancies - filledCount),
    }];
  }));
}

async function deliverNotifications(offer) {
  for (const event of offer.pendingNotifications) {
    const key = { recipient: event.recipient, dedupeKey: 'jta:' + event._id };
    try {
      await Notification.updateOne(key, {
        $setOnInsert: {
          ...key, type: 'jta-recruitment', title: event.title, message: event.message,
        },
      }, { upsert: true });
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
    await JTAOffer.updateOne({ _id: offer._id }, { $pull: { pendingNotifications: { _id: event._id } } });
  }
}

async function editOffer(id, edit, { applying = false } = {}) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const offer = await JTAOffer.findById(id);
    assertJTA(offer, 404, 'JTA offer not found.');
    if (applying) {
      assertJTA(!offer.deadline || offer.deadline > new Date(), 409, 'The application deadline has passed.');
      offer.$where = { $expr: { $gt: [{ $ifNull: ['$deadline', new Date('9999-12-31')] }, '$$NOW'] } };
    }
    const result = await edit(offer);
    if (!offer.isModified()) return result;
    try {
      await offer.save();
    } catch (error) {
      if (!['VersionError', 'DocumentNotFoundError'].includes(error.name)) throw error;
      continue;
    }
    await deliverNotifications(offer).catch(error => console.error('JTA notification delivery failed', error));
    return result;
  }
  assertJTA(false, 409, 'The offer changed. Refresh and try again.');
}

function startJTANotificationScheduler() {
  let running = false;
  async function run() {
    if (running) return;
    running = true;
    try {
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

module.exports = { assertJTA, sameId, labAvailability, editOffer, startJTANotificationScheduler };
