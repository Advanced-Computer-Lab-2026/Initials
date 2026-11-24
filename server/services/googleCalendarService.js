const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { google } = require('googleapis');

// Ask only for permission to manage calendar events, not the whole calendar account.
const SCOPES = ['https://www.googleapis.com/auth/calendar.events'];
const UNIVERSITY_TIMEZONE = 'Africa/Cairo';

function isConfigured() {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_REDIRECT_URI
  );
}

function createOAuthClient() {
  return new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI
  );
}

// ---- "state": proves the Google redirect belongs to the user who started it ----

function createState(userId) {
  return jwt.sign({ id: String(userId), purpose: 'calendar-oauth' }, process.env.JWT_SECRET, { expiresIn: '10m' });
}

// Returns the user id, or null when the state is missing, expired or tampered with.
function verifyState(state) {
  try {
    const decoded = jwt.verify(state, process.env.JWT_SECRET);
    return decoded.purpose === 'calendar-oauth' ? decoded.id : null;
  } catch {
    return null;
  }
}

// ---- refresh token encryption (AES-256-GCM, key derived from JWT_SECRET) ----

function encryptionKey() {
  return crypto.createHash('sha256').update(`calendar-token:${process.env.JWT_SECRET}`).digest();
}

function encryptToken(plain) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString('base64')).join('.');
}

function decryptToken(stored) {
  const [iv, tag, data] = stored.split('.').map((p) => Buffer.from(p, 'base64'));
  const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

// ---- Google calls ----

function getAuthUrl(userId) {
  return createOAuthClient().generateAuthUrl({
    access_type: 'offline', // gives us a refresh token
    prompt: 'consent', // makes Google return it even on a repeat connect
    scope: SCOPES,
    state: createState(userId),
  });
}

async function exchangeCode(code) {
  const { tokens } = await createOAuthClient().getToken(code);
  return tokens; // tokens.refresh_token is missing if Google did not grant offline access
}

function calendarFor(refreshToken) {
  const auth = createOAuthClient();
  auth.setCredentials({ refresh_token: refreshToken });
  return google.calendar({ version: 'v3', auth });
}

// A single event tomorrow at 10:00-10:30 in the university timezone.
// Only used to prove the connection works (CP1); the real schedule sync replaces it.
function buildTestEvent(now = new Date()) {
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: UNIVERSITY_TIMEZONE }).format(tomorrow); // YYYY-MM-DD
  return {
    summary: 'Test event from GUC Schedule System',
    description: 'If you can see this, your calendar is connected. You can delete this event.',
    start: { dateTime: `${date}T10:00:00`, timeZone: UNIVERSITY_TIMEZONE },
    end: { dateTime: `${date}T10:30:00`, timeZone: UNIVERSITY_TIMEZONE },
  };
}

async function createTestEvent(refreshToken) {
  const response = await calendarFor(refreshToken).events.insert({
    calendarId: 'primary',
    requestBody: buildTestEvent(),
  });
  return response.data; // { id, htmlLink, ... }
}

// ---- schedule events (Req. 116) ----

// Every event we create carries this private marker. It lets us find and remove our own
// events in Google even when our saved list of event ids was lost (for example after the
// student disconnected and reconnected).
const TAG_KEY = 'gucSchedule';
const TAG_VALUE = '1';

// The numeric HTTP status of a Google error, or 0 when it has none.
function httpStatus(error) {
  const status = Number(error?.code ?? error?.status ?? error?.response?.status);
  return Number.isFinite(status) ? status : 0;
}

// Google answers 401 or invalid_grant when the student removed our access.
function isAccessRevoked(error) {
  return (
    error?.message === 'invalid_grant' ||
    error?.response?.data?.error === 'invalid_grant' ||
    httpStatus(error) === 401
  );
}

// Already gone (404) or deleted (410) counts as removed.
const isAlreadyGone = (error) => [404, 410].includes(httpStatus(error));

async function removeEvent(calendar, id) {
  try {
    await calendar.events.delete({ calendarId: 'primary', eventId: id });
  } catch (error) {
    if (!isAlreadyGone(error)) throw error;
  }
}

// All-or-nothing: if one event fails, the ones already created are removed again.
async function createEvents(refreshToken, events) {
  const calendar = calendarFor(refreshToken);
  const ids = [];
  try {
    for (const event of events) {
      const response = await calendar.events.insert({
        calendarId: 'primary',
        requestBody: { ...event, extendedProperties: { private: { [TAG_KEY]: TAG_VALUE } } },
      });
      ids.push(response.data.id);
    }
  } catch (error) {
    await Promise.allSettled(ids.map((id) => removeEvent(calendar, id)));
    throw error;
  }
  return ids;
}

async function deleteEvents(refreshToken, ids = []) {
  const calendar = calendarFor(refreshToken);
  for (const id of ids) await removeEvent(calendar, id);
}

// Removes every event we ever created for this student, except the ids in `keep`.
// Returns how many were removed.
async function deleteTaggedEvents(refreshToken, keep = []) {
  const calendar = calendarFor(refreshToken);
  const keepSet = new Set(keep);
  let removed = 0;
  let pageToken;
  do {
    const { data } = await calendar.events.list({
      calendarId: 'primary',
      privateExtendedProperty: `${TAG_KEY}=${TAG_VALUE}`,
      maxResults: 250,
      pageToken,
    });
    for (const item of data.items || []) {
      if (keepSet.has(item.id)) continue;
      await removeEvent(calendar, item.id);
      removed += 1;
    }
    pageToken = data.nextPageToken;
  } while (pageToken);
  return removed;
}

// Best effort: tell Google to stop honouring the token. A failure here must not
// stop the user from disconnecting on our side.
async function revokeToken(refreshToken) {
  try {
    await createOAuthClient().revokeToken(refreshToken);
  } catch (error) {
    console.error(`Google token revoke failed: ${error.message}`);
  }
}

module.exports = {
  UNIVERSITY_TIMEZONE,
  isConfigured,
  createState,
  verifyState,
  encryptToken,
  decryptToken,
  getAuthUrl,
  exchangeCode,
  buildTestEvent,
  createTestEvent,
  httpStatus,
  isAccessRevoked,
  createEvents,
  deleteEvents,
  deleteTaggedEvents,
  revokeToken,
};