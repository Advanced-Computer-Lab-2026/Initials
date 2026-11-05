const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');
const Notification = require('../models/Notification');

// Sample notifications so the inbox has something to mark as read.
// Usage: node seed/seedNotifications.js            (every user)
//        node seed/seedNotifications.js <email>    (one user)
// Safe to run again: it replaces the samples and leaves real notifications alone.
const SAMPLE_TYPE = 'sample';

const FOR_EVERYONE = [
  { title: 'Welcome to the schedule portal', message: 'Your account is ready. Open your profile to check your details.' },
  { title: 'Winter 2026 term is open', message: 'Schedules for the Winter 2026 term are now being prepared.' },
];

const BY_ROLE = {
  student: [
    { title: 'Your schedule was updated', message: 'A change was made to your weekly schedule. Please review it.' },
    { title: 'Registration reminder', message: 'Check your registered courses before the end of the week.' },
  ],
  advisor: [
    { title: 'A student was assigned to you', message: 'You have a new advising student waiting for a schedule.' },
    { title: 'Schedule awaiting your review', message: 'One of your students has a schedule that needs your attention.' },
  ],
  coordinator: [
    { title: 'New course offerings published', message: 'The administrator published offerings you can now schedule.' },
    { title: 'Advisor list changed', message: 'An advisor was added to the advising system.' },
  ],
  administrator: [
    { title: 'Course catalogue imported', message: 'The study plan courses were added to the catalogue.' },
    { title: 'A user account was deactivated', message: 'Review the user list to confirm the change.' },
  ],
};

async function run() {
  const email = (process.argv[2] || '').trim().toLowerCase();

  await connectDB();

  const users = await User.find(email ? { email } : {}).select('_id role email');
  if (users.length === 0) {
    console.error(email ? `No user found with email: ${email}` : 'No users found.');
    await mongoose.disconnect();
    process.exit(1);
  }

  const removed = await Notification.deleteMany({
    type: SAMPLE_TYPE,
    recipient: { $in: users.map((user) => user._id) },
  });

  // Spread the dates out so the list is not all "just now".
  const now = Date.now();
  const hour = 60 * 60 * 1000;
  const rows = users.flatMap((user) =>
    [...FOR_EVERYONE, ...(BY_ROLE[user.role] || [])].map((sample, index) => ({
      recipient: user._id,
      type: SAMPLE_TYPE,
      title: sample.title,
      message: sample.message,
      isRead: false,
      createdAt: new Date(now - index * 5 * hour),
      updatedAt: new Date(now - index * 5 * hour),
    }))
  );
  await Notification.insertMany(rows);

  console.log(`Removed ${removed.deletedCount} old sample notifications.`);
  console.log(`Added ${rows.length} unread sample notifications for ${users.length} users.`);

  await mongoose.disconnect();
}

run().catch(async (error) => {
  console.error(`Seeding notifications failed: ${error.message}`);
  await mongoose.disconnect();
  process.exit(1);
});
