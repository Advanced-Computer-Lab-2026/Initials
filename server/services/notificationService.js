const Notification = require('../models/Notification');

async function createNotification({ recipient, type, title, message, link }) {
  return Notification.create({ recipient, type, title, message, link });
}

// Sends the same notification to every recipient in one insert.
// Duplicate recipients are removed so nobody gets it twice.
async function notifyMany(recipients, { type, title, message, link } = {}, options = {}) {
  const uniqueRecipients = [...new Set((recipients || []).map(String))];
  if (uniqueRecipients.length === 0) {
    return [];
  }

  return Notification.insertMany(
    uniqueRecipients.map((recipient) => ({ recipient, type, title, message, link })),
    options
  );
}

module.exports = { createNotification, notifyMany };
