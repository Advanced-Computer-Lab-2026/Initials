const { EVENTS } = require('../utils/notificationEvents');

// Models and helpers are loaded lazily so tests can pass fakes through `overrides`.
function loadDefaults() {
  return {
    User: require('../models/User'),
    Student: require('../models/Student'),
    Notification: require('../models/Notification'),
    notifyMany: require('./notificationService').notifyMany,
    sendEmail: require('../utils/sendEmail').sendEmail,
  };
}

// Works out who receives the event. Returns { recipients, student, skipped }.
async function resolveRecipients(event, payload, d) {
  const student = payload.studentId
    ? await d.Student.findById(payload.studentId).select('fullName email studentType isActive advisor').lean()
    : null;

  const recipients = [];
  let audiences = [event.audience, event.alsoNotify].filter(Boolean);
  if (event === EVENTS.ADVISING_DEADLINE_REMINDER && payload.reminderAudience) {
    if (!['advisor', 'coordinator'].includes(payload.reminderAudience)) throw new Error('Invalid deadline reminder audience');
    audiences = [payload.reminderAudience];
  }

  for (const audience of audiences) {
    if (audience === 'student') {
      if (!student || !student.isActive) return { recipients: [], student, skipped: 'student not found or inactive' };
      // Req. 117: only events relevant to the student's type are sent.
      if (event.studentTypes && !event.studentTypes.includes(student.studentType)) {
        return { recipients: [], student, skipped: `not relevant to ${student.studentType} students` };
      }
      recipients.push(student);
    } else if (audience === 'advisor') {
      const advisorId = payload.advisorId || student?.advisor;
      if (advisorId) {
        // There is no 'advisor' role: an advisor is a teaching assistant ('ta')
        // a coordinator added to the advising system (see utils/roles.js).
        const advisor = await d.User.findOne({ _id: advisorId, role: 'ta', inAdvisingSystem: true, isActive: true })
          .select('fullName email role')
          .lean();
        if (advisor) recipients.push(advisor);
      }
    } else if (audience === 'coordinator') {
      const coordinators = await d.User.find({ role: 'coordinator', isActive: true }).select('fullName email role').lean();
      recipients.push(...coordinators);
    }
  }

  // The same person could be reached through two audiences; keep one.
  const seen = new Set();
  const unique = recipients.filter((r) => !seen.has(String(r._id)) && seen.add(String(r._id)));
  return { recipients: unique, student, skipped: unique.length ? null : 'no recipients found' };
}

// A caller may pass payload.link to open one exact page. Only paths inside the app
// are accepted ("/x", never "//host" or "https://..."), the same rule the client applies.
function pickLink(event, payload, recipient) {
  const custom = payload.link;
  if (typeof custom === 'string' && custom.startsWith('/') && !custom.startsWith('//')) return custom;
  if (event === EVENTS.ADVISING_DEADLINE_REMINDER && recipient?.role === 'coordinator') return '/students';
  return event.link;
}

async function sendNotificationEmail(recipient, content, dedupeKey, d) {
  if (!recipient.email) return;
  const filter = { recipient: recipient._id, dedupeKey };
  if (dedupeKey) {
    // Claim unsent mail so repeated scheduler runs can retry SMTP failures safely.
    const claimed = await d.Notification.updateOne({ ...filter, emailSentAt: null,
      $or: [{ emailClaimedAt: null }, { emailClaimedAt: { $lt: new Date(Date.now() - 5 * 60 * 1000) } }],
    }, { $set: { emailClaimedAt: new Date() } });
    if (!claimed.modifiedCount) return;
  }
  try {
    await d.sendEmail({ to: recipient.email, subject: content.title, text: content.message });
    if (dedupeKey) await d.Notification.updateOne(filter, { $set: { emailSentAt: new Date() }, $unset: { emailClaimedAt: 1 } });
  } catch (error) {
    if (dedupeKey) await d.Notification.updateOne(filter, { $unset: { emailClaimedAt: 1 } });
    throw error;
  }
}

// Creates the in-app notification (and email when the event asks for it).
// Returns { eventType, delivered, skipped }. Throws on an unknown event name.
async function emitNotification(eventType, payload = {}, overrides = {}) {
  const event = EVENTS[eventType];
  if (!event) throw new Error(`Unknown notification event: ${eventType}`);

  const d = { ...loadDefaults(), ...overrides };
  const { recipients, student, skipped } = await resolveRecipients(event, payload, d);
  if (!recipients.length) return { eventType, delivered: 0, skipped };

  const context = { ...payload, studentName: payload.studentName || student?.fullName };
  const content = {
    type: eventType,
    title: event.title,
    message: event.message(context),
    link: pickLink(event, payload),
  };

  let created = recipients;
  if (payload.dedupeKey) {
    // One atomic upsert per recipient: a repeated key inserts nothing, so a
    // reminder or warning can never reach the same person twice.
    const dedupeKey = `${eventType}:${payload.dedupeKey}`;
    created = [];
    for (const recipient of recipients) {
      try {
        const result = await d.Notification.updateOne(
          { recipient: recipient._id, dedupeKey },
          { $setOnInsert: { ...content, link: pickLink(event, payload, recipient), isRead: false } },
          { upsert: true }
        );
        if (result.upsertedCount) created.push(recipient);
      } catch (error) {
        if (error.code !== 11000) throw error;
      }
    }
  } else {
    const groups = new Map();
    for (const recipient of recipients) {
      const link = pickLink(event, payload, recipient);
      if (!groups.has(link)) groups.set(link, []);
      groups.get(link).push(recipient._id);
    }
    for (const [link, ids] of groups) await d.notifyMany(ids, { ...content, link });
  }

  if (event.email) {
    // Email problems are logged but never stop the request that caused the event.
    const results = await Promise.allSettled(
      recipients
        .filter((r) => r.email)
        .map((r) => sendNotificationEmail(r, content, payload.dedupeKey ? `${eventType}:${payload.dedupeKey}` : null, d))
    );
    results.filter((r) => r.status === 'rejected').forEach((r) => console.error(`Notification email failed: ${r.reason?.message}`));
  }

  return { eventType, delivered: created.length, skipped: created.length ? null : 'already delivered' };
}

// Use this from other groups' controllers: a notification problem is logged
// and never breaks the schedule, payment or request action that triggered it.
async function safeEmit(eventType, payload, overrides) {
  try {
    return await emitNotification(eventType, payload, overrides);
  } catch (error) {
    console.error(`Notification ${eventType} failed: ${error.message}`);
    return { eventType, delivered: 0, skipped: 'error' };
  }
}

module.exports = { emitNotification, safeEmit };
