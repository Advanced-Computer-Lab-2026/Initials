const nodemailer = require('nodemailer');

let transporter;

function getTransporter() {
  if (!transporter) {
    const port = Number(process.env.EMAIL_PORT) || 587;
    transporter = nodemailer.createTransport({
      host: process.env.EMAIL_HOST,
      port,
      secure: port === 465,
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
      },
    });
  }
  return transporter;
}

// In dev, EMAIL_DEV_REDIRECT sends everything to one inbox and the subject
// is prefixed with the original recipient so it can still be traced.
async function sendEmail({ to, subject, text, html }) {
  const redirect = process.env.EMAIL_DEV_REDIRECT;
  const recipients = Array.isArray(to) ? to.join(', ') : to;

  const mailOptions = {
    from: process.env.EMAIL_FROM || process.env.EMAIL_USER,
    to: redirect || recipients,
    subject: redirect ? `[${recipients}] ${subject}` : subject,
    text,
    html,
  };

  const info = await getTransporter().sendMail(mailOptions);
  console.log(`Email sent to ${mailOptions.to} (${info.messageId})`);
  return info;
}

module.exports = { sendEmail };
