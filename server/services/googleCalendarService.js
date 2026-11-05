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
  revokeToken,
};