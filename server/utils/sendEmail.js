const nodemailer = require('nodemailer');

// The one place the server sends email from. It sends through Gmail SMTP and holds the
// three messages the system sends: password reset, added to advising, removed from advising.

const SENDER_NAME = 'Advising System';

let transporter;

// EMAIL_APP_PASSWORD is a Google App Password (not the normal Gmail password). Google shows it
// in groups of four with spaces, so spaces are removed in case it was pasted that way.
function getTransporter() {
  const user = process.env.EMAIL_USER;
  const pass = (process.env.EMAIL_APP_PASSWORD || '').replace(/\s+/g, '');
  if (!user || !pass) {
    throw new Error('EMAIL_USER and EMAIL_APP_PASSWORD must be set in server/.env before email can be sent.');
  }
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: { user, pass },
    });
  }
  return transporter;
}

// Turns the usual SMTP failures into a message that says what to fix.
function describeSmtpError(error) {
  if (error.code === 'EAUTH' || error.responseCode === 535) {
    return 'Gmail refused the sign-in. Check EMAIL_USER, and that EMAIL_APP_PASSWORD is a Google App Password with 2-Step Verification turned on.';
  }
  if (['ESOCKET', 'ECONNECTION', 'ETIMEDOUT', 'EDNS', 'ENOTFOUND'].includes(error.code)) {
    return 'Could not reach smtp.gmail.com. Check the internet connection and that port 465 is not blocked.';
  }
  if (error.code === 'EENVELOPE' || (error.rejected || []).length > 0) {
    return 'Gmail rejected the recipient address.';
  }
  return error.message || 'The email could not be sent.';
}

// Names come from the database, so they are escaped before going into HTML.
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Shared frame so the three emails look alike. `body` is trusted HTML built below.
function layout(title, body) {
  return `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background:#f2f7f2;font-family:Arial,Helvetica,sans-serif;color:#051f20;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #c3d8c7;border-radius:12px;">
      <tr><td style="padding:20px 28px;border-bottom:1px solid #dce9de;font-size:14px;font-weight:bold;color:#235347;">Advising System</td></tr>
      <tr><td style="padding:28px;">
        <h1 style="margin:0 0 16px;font-size:20px;color:#051f20;">${title}</h1>
        ${body}
      </td></tr>
      <tr><td style="padding:16px 28px;border-top:1px solid #dce9de;font-size:12px;color:#40665a;">This is an automatic message from the GUC Advising System. Please do not reply to it.</td></tr>
    </table>
  </body>
</html>`;
}

const paragraph = (html) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.55;">${html}</p>`;

// Throws when Gmail does not accept the message, so callers never report a delivery that did not happen.
async function sendEmail({ to, subject, text, html }) {
  let info;
  try {
    info = await getTransporter().sendMail({
      from: { name: SENDER_NAME, address: process.env.EMAIL_USER },
      to,
      subject,
      text,
      html,
    });
  } catch (error) {
    throw new Error(describeSmtpError(error));
  }

  // Gmail can answer without an error and still refuse an address.
  if ((info.rejected || []).length > 0 || (info.accepted || []).length === 0) {
    throw new Error(`Gmail rejected the recipient: ${(info.rejected || []).join(', ') || to}`);
  }

  console.log(`Email sent to ${info.accepted.join(', ')} (${info.messageId})`);
  return info;
}

// The template helpers call sendEmail through module.exports so tests can replace it.

function sendPasswordResetEmail(user, code, minutes) {
  const name = escapeHtml(user.fullName || 'there');
  return module.exports.sendEmail({
    to: user.email,
    subject: 'Your Advising System password reset code',
    text: `Hello ${user.fullName || 'there'},\n\nYour password reset code is ${code}\n\nEnter it on the reset page to choose a new password. The code works once and expires in ${minutes} minutes. If you did not ask for it, you can ignore this email and your password stays the same.`,
    html: layout('Your password reset code', [
      paragraph(`Hello ${name},`),
      paragraph('We received a request to reset the password for your Advising System account. Enter this code on the reset page:'),
      `<p style="margin:0 0 18px;font-size:30px;font-weight:bold;letter-spacing:6px;color:#235347;">${escapeHtml(code)}</p>`,
      paragraph(`The code works once and expires in ${minutes} minutes.`),
      paragraph('If you did not ask for this, you can ignore this email and your password stays the same.'),
    ].join('\n        ')),
  });
}

function sendAddedToAdvisingEmail(user) {
  const name = escapeHtml(user.fullName || 'there');
  return module.exports.sendEmail({
    to: user.email,
    subject: 'Added to the advising system',
    text: `Hello ${user.fullName || 'there'},\n\nA coordinator has added you to the advising system as an advisor. Advising students can now be assigned to you, and the advising pages are available the next time you sign in.`,
    html: layout('You are now an advisor', [
      paragraph(`Hello ${name},`),
      paragraph('A coordinator has added you to the advising system as an advisor.'),
      paragraph('Advising students can now be assigned to you, and the advising pages are available the next time you sign in.'),
    ].join('\n        ')),
  });
}

function sendRemovedFromAdvisingEmail(user) {
  const name = escapeHtml(user.fullName || 'there');
  return module.exports.sendEmail({
    to: user.email,
    subject: 'Removed from the advising system',
    text: `Hello ${user.fullName || 'there'},\n\nA coordinator has removed you from the advising system. You are still a teaching assistant: your account, your courses and your advising history are unchanged, but the advising pages are no longer available.`,
    html: layout('You are no longer an advisor', [
      paragraph(`Hello ${name},`),
      paragraph('A coordinator has removed you from the advising system.'),
      paragraph('You are still a teaching assistant: your account, your courses and your advising history are unchanged. The advising pages are no longer available.'),
    ].join('\n        ')),
  });
}

module.exports = { sendEmail, sendPasswordResetEmail, sendAddedToAdvisingEmail, sendRemovedFromAdvisingEmail };
