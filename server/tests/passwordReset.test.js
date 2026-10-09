const { test } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');
const User = require('../models/User');
const mail = require('../utils/sendEmail');
const app = require('../src/app');

// Requirement 2: reset the password using a one-time password sent to the GUC email.
test('password reset by emailed one-time code', async (t) => {
  const account = { _id: '670000000000000000000001', fullName: 'Test Student', email: 'student@student.guc.edu.eg', isActive: true, resetCodeAttempts: 0, async save() {} };
  const emails = [];
  const originals = [[User, 'findOne'], [User, 'updateOne'], [mail, 'sendEmail']].map(([target, name]) => [target, name, target[name]]);

  // forgotPassword awaits the query directly; resetPassword calls .select() on it.
  User.findOne = ({ email }) => {
    const found = email === account.email ? account : null;
    return { select: async () => found, then: (resolve, reject) => Promise.resolve(found).then(resolve, reject) };
  };
  // Behaves like the database for the two updates the controller makes.
  User.updateOne = async (filter, update) => {
    if (update.$inc) { account.resetCodeAttempts += update.$inc.resetCodeAttempts; return { modifiedCount: 1 }; }
    if (filter.resetCodeHash !== account.resetCodeHash) return { modifiedCount: 0 };
    account.password = update.$set.password;
    account.resetCodeAttempts = 0;
    delete account.resetCodeHash;
    delete account.resetCodeExpires;
    return { modifiedCount: 1 };
  };
  mail.sendEmail = async (message) => { emails.push(message); };

  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/auth`;
  const post = async (path, body) => {
    const response = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { status: response.status, data: await response.json() };
  };
  const codeFromLastEmail = () => emails.at(-1).text.match(/\b\d{6}\b/)[0];
  const reset = (otp, newPassword = 'a-new-password') => post('/reset-password', { email: account.email, otp, newPassword });
  const wrongCode = () => (codeFromLastEmail() === '000000' ? '111111' : '000000');

  try {
    await t.test('a known and an unknown email get the same answer', async () => {
      const known = await post('/forgot-password', { email: account.email });
      const unknown = await post('/forgot-password', { email: 'nobody@student.guc.edu.eg' });
      assert.equal(known.status, 200);
      assert.deepEqual(known.data, unknown.data);
      assert.equal(emails.length, 1);
    });

    await t.test('the code is 6 digits, stored only as a hash, and expires in 15 minutes', async () => {
      const code = codeFromLastEmail();
      assert.match(code, /^\d{6}$/);
      assert.notEqual(account.resetCodeHash, code);
      assert(await bcrypt.compare(code, account.resetCodeHash));
      const minutes = (account.resetCodeExpires - Date.now()) / 60000;
      assert(minutes > 14 && minutes <= 15);
    });

    await t.test('a wrong code and a short password are refused', async () => {
      assert.equal((await reset(wrongCode())).status, 400);
      assert.equal(account.resetCodeAttempts, 1);
      assert.equal((await reset(codeFromLastEmail(), 'short')).status, 400);
      assert(account.resetCodeHash);
    });

    await t.test('the code sets the new password once and then stops working', async () => {
      const code = codeFromLastEmail();
      assert.equal((await reset(code)).status, 200);
      assert(await bcrypt.compare('a-new-password', account.password));
      assert.equal(account.resetCodeHash, undefined);
      assert.equal((await reset(code, 'another-password')).status, 400);
    });

    await t.test('an expired code is refused', async () => {
      await post('/forgot-password', { email: account.email });
      account.resetCodeExpires = new Date(Date.now() - 1000);
      assert.equal((await reset(codeFromLastEmail())).status, 400);
    });

    await t.test('the code is locked after five wrong guesses, even for the right code', async () => {
      await post('/forgot-password', { email: account.email });
      for (let attempt = 0; attempt < 5; attempt += 1) assert.equal((await reset(wrongCode())).status, 400);
      assert.equal((await reset(codeFromLastEmail())).status, 400);
    });

    await t.test('a failed email does not change the answer', async () => {
      mail.sendEmail = async () => { throw new Error('Gmail is down'); };
      const { status, data } = await post('/forgot-password', { email: account.email });
      assert.equal(status, 200);
      assert.match(data.message, /If an account exists/);
    });
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    for (const [target, name, original] of originals) target[name] = original;
  }
});
