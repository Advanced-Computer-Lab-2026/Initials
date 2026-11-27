const mongoose = require('mongoose');
const Notification = require('../models/Notification');

async function getNotifications(req, res) {
  try {
    const filter = { recipient: req.user._id };
    if (req.query.unread === 'true') {
      filter.isRead = false;
    }

    const rows = await Notification.find(filter).sort({ createdAt: -1 });
    const notifications = await require('../services/planHoursNotifications').addReviewStatus(rows);
    return res.status(200).json({ notifications });
  } catch (error) {
    console.error(`Get notifications error: ${error.message}`);
    return res.status(500).json({ message: 'Server error' });
  }
}

async function getUnreadCount(req, res) {
  try {
    const count = await Notification.countDocuments({
      recipient: req.user._id,
      isRead: false,
    });
    return res.status(200).json({ count });
  } catch (error) {
    console.error(`Unread count error: ${error.message}`);
    return res.status(500).json({ message: 'Server error' });
  }
}

async function markAsRead(req, res) {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid notification id' });
    }

    // Filtering by recipient means another user's notification looks
    // exactly like a missing one (404), so ids cannot be probed.
    const notification = await Notification.findOneAndUpdate(
      { _id: id, recipient: req.user._id },
      { isRead: true },
      { new: true }
    );

    if (!notification) {
      return res.status(404).json({ message: 'Notification not found' });
    }

    return res.status(200).json({ notification });
  } catch (error) {
    console.error(`Mark as read error: ${error.message}`);
    return res.status(500).json({ message: 'Server error' });
  }
}

async function markAllAsRead(req, res) {
  try {
    const result = await Notification.updateMany(
      { recipient: req.user._id, isRead: false },
      { isRead: true }
    );
    return res.status(200).json({ updated: result.modifiedCount });
  } catch (error) {
    console.error(`Mark all as read error: ${error.message}`);
    return res.status(500).json({ message: 'Server error' });
  }
}

module.exports = { getNotifications, getUnreadCount, markAsRead, markAllAsRead };
