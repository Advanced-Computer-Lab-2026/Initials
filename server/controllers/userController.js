const mongoose = require('mongoose');
const User = require('../models/User');

// A positive projection also excludes password-reset fields and any future secrets.
const USER_FIELDS = '_id fullName email role isActive createdAt';
// Administrators cannot deactivate administrators, so those accounts are never listed or changed here.
const NOT_ADMINISTRATOR = { role: { $ne: 'administrator' } };

async function listUsers(_req, res, next) {
  try {
    const users = await User.find(NOT_ADMINISTRATOR).select(USER_FIELDS).sort({ fullName: 1, email: 1 }).lean();
    return res.json({ users });
  } catch (error) {
    return next(error);
  }
}

async function setUserStatus(req, res, next) {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: 'Invalid user ID.' });
  }
  if (typeof req.body?.isActive !== 'boolean') {
    return res.status(400).json({ message: 'isActive must be true or false.' });
  }
  try {
    // An administrator's id matches nothing, so it answers 404 like a missing account.
    const user = await User.findOneAndUpdate(
      { _id: req.params.id, ...NOT_ADMINISTRATOR },
      { $set: { isActive: req.body.isActive } },
      { new: true, runValidators: true },
    ).select(USER_FIELDS).lean();
    if (!user) return res.status(404).json({ message: 'User not found.' });
    return res.json({ user });
  } catch (error) {
    return next(error);
  }
}

module.exports = { listUsers, setUserStatus };
