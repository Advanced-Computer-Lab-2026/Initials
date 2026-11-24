const CalendarConnection = require('../models/CalendarConnection');
const calendar = require('../services/googleCalendarService');
const { syncStudentCalendar, SyncError } = require('../services/calendarSync');

const clientUrl = () => process.env.CLIENT_URL || 'http://localhost:3000';
const backToApp = (res, result) => res.redirect(`${clientUrl()}/profile?calendar=${result}`);

// Returns the Google consent URL. The client sends the browser there.
async function getAuthUrl(req, res) {
  try {
    if (!calendar.isConfigured()) {
      return res.status(503).json({ message: 'Calendar connection is not configured' });
    }
    return res.status(200).json({ url: calendar.getAuthUrl(req.user._id) });
  } catch (error) {
    console.error(`Calendar auth url error: ${error.message}`);
    return res.status(500).json({ message: 'Server error' });
  }
}

// Google sends the browser here after the user accepts or declines. There is no
// Authorization header on this request, so the signed `state` identifies the user.
async function handleCallback(req, res) {
  try {
    const { code, state, error } = req.query;
    const userId = calendar.verifyState(state);
    if (!userId) {
      return backToApp(res, 'invalid');
    }
    if (error || !code) {
      return backToApp(res, 'denied');
    }

    const tokens = await calendar.exchangeCode(code);
    if (!tokens.refresh_token) {
      return backToApp(res, 'error');
    }

    await CalendarConnection.findOneAndUpdate(
      { user: userId },
      { refreshToken: calendar.encryptToken(tokens.refresh_token), provider: 'google', connectedAt: new Date(), eventIds: [] },
      { upsert: true, setDefaultsOnInsert: true }
    );
    return backToApp(res, 'connected');
  } catch (error) {
    console.error(`Calendar callback error: ${error.message}`);
    return backToApp(res, 'error');
  }
}

async function getStatus(req, res) {
  try {
    const connection = await CalendarConnection.findOne({ user: req.user._id });
    return res.status(200).json({
      connected: Boolean(connection),
      provider: connection?.provider || null,
      connectedAt: connection?.connectedAt || null,
      lastSyncedAt: connection?.lastSyncedAt || null,
    });
  } catch (error) {
    console.error(`Calendar status error: ${error.message}`);
    return res.status(500).json({ message: 'Server error' });
  }
}

// CP1 proof only: creates one event tomorrow. Replaced by the schedule sync.
async function createTestEvent(req, res) {
  try {
    const connection = await CalendarConnection.findOne({ user: req.user._id }).select('+refreshToken');
    if (!connection) {
      return res.status(404).json({ message: 'No calendar connected' });
    }

    try {
      const event = await calendar.createTestEvent(calendar.decryptToken(connection.refreshToken));
      return res.status(201).json({ eventId: event.id, link: event.htmlLink });
    } catch (googleError) {
      // The user revoked access in their Google account: the stored token is dead.
      if (calendar.isAccessRevoked(googleError)) {
        await CalendarConnection.deleteOne({ _id: connection._id });
        return res.status(409).json({ message: 'Calendar access was revoked. Please connect again.' });
      }
      throw googleError;
    }
  } catch (error) {
    console.error(`Calendar test event error: ${error.message}`);
    return res.status(500).json({ message: 'Server error' });
  }
}

// Req. 116: puts the student's processed weekly schedule into their calendar.
async function syncSchedule(req, res) {
  try {
    return res.status(200).json(await syncStudentCalendar(req.user._id));
  } catch (error) {
    if (error instanceof SyncError) {
      return res.status(error.status).json({ message: error.message });
    }
    console.error(`Calendar sync error: ${error.message}`);
    return res.status(500).json({ message: 'Server error' });
  }
}

async function disconnect(req, res) {
  try {
    const connection = await CalendarConnection.findOne({ user: req.user._id }).select('+refreshToken');
    if (!connection) {
      return res.status(404).json({ message: 'No calendar connected' });
    }
        await calendar.deleteTaggedEvents(calendar.decryptToken(connection.refreshToken)).catch((e) => console.error(`Event cleanup failed: ${e.message}`));
    await calendar.revokeToken(calendar.decryptToken(connection.refreshToken));
    await CalendarConnection.deleteOne({ _id: connection._id });
    return res.status(200).json({ message: 'Calendar disconnected' });
  } catch (error) {
    console.error(`Calendar disconnect error: ${error.message}`);
    return res.status(500).json({ message: 'Server error' });
  }
}

module.exports = { getAuthUrl, handleCallback, getStatus, createTestEvent, syncSchedule, disconnect };