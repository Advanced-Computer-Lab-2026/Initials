// Sends one of the system's real emails to an address you choose, to check that Gmail SMTP works.
// It runs from the command line only; there is no web endpoint for it.
//
//   node seed/sendTestEmail.js <address> [reset|added|removed]
//
// Example: node seed/sendTestEmail.js your.name@student.guc.edu.eg reset
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mail = require('../utils/sendEmail');

const [to, kind = 'reset'] = process.argv.slice(2);
const person = { fullName: 'Test Recipient', email: to };

const senders = {
  // The code is a sample: it is not stored anywhere, so it cannot reset a password.
  reset: () => mail.sendPasswordResetEmail(person, '123456', 15),
  added: () => mail.sendAddedToAdvisingEmail(person),
  removed: () => mail.sendRemovedFromAdvisingEmail(person),
};

if (!to || !/^[^\s@]+@[^\s@]+$/.test(to) || !senders[kind]) {
  console.error('Usage: node seed/sendTestEmail.js <address> [reset|added|removed]');
  process.exit(1);
}

senders[kind]()
  .then(() => console.log(`The "${kind}" email was accepted by Gmail for ${to}. Check the inbox and the junk folder.`))
  .catch((error) => {
    console.error(`The email was not sent: ${error.message}`);
    process.exitCode = 1;
  });
