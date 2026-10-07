const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');
const { createNotification } = require('../services/notificationService');

// Usage: node seed/testNotification.js <user-email>
async function run() {
  const email = (process.argv[2] || '').trim().toLowerCase();
  if (!email) {
    console.error('Usage: node seed/testNotification.js <user-email>');
    process.exit(1);
  }

  await connectDB();

  const user = await User.findOne({ email });
  if (!user) {
    console.error(`No user found with email: ${email}`);
    await mongoose.disconnect();
    process.exit(1);
  }

  const notification = await createNotification({
    recipient: user._id,
    type: 'test',
    title: 'Test notification',
    message: `Created by testNotification.js at ${new Date().toISOString()}`,
    link: '/dashboard',
  });

  console.log('Created notification:');
  console.log({
    id: String(notification._id),
    recipient: user.email,
    type: notification.type,
    title: notification.title,
    message: notification.message,
    link: notification.link,
    isRead: notification.isRead,
  });

  await mongoose.disconnect();
}

run().catch(async (error) => {
  console.error(`Test notification failed: ${error.message}`);
  await mongoose.disconnect();
  process.exit(1);
});
