const { test } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Wallet = require('../models/Wallet');
const app = require('../src/app');

test('wallet uses the authenticated student and returns newest transactions first', async (t) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'wallet-test-secret';
  const student = { _id: '670000000000000000000003', role: 'student', studentType: 'Advising', isActive: true };
  t.mock.method(User, 'findById', () => ({ select: async () => student }));
  t.mock.method(Wallet, 'findOne', async ({ student: id }) => {
    assert.equal(String(id), student._id);
    return { toObject: () => ({ balance: 20, transactions: [
      { type: 'credit', amount: 10, createdAt: new Date('2026-01-01') },
      { type: 'credit', amount: 10, createdAt: new Date('2026-02-01') },
    ] }) };
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); }));
  t.after(() => { if (previousSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = previousSecret; });
  const base = `http://127.0.0.1:${server.address().port}`;
  assert.equal((await fetch(base + '/api/wallet/me')).status, 401);
  const response = await fetch(base + '/api/wallet/me', { headers: { Authorization: 'Bearer ' + jwt.sign({ id: student._id }, process.env.JWT_SECRET) } });
  assert.equal(response.status, 200);
  const { wallet } = await response.json();
  assert.equal(wallet.balance, 20);
  assert.equal(wallet.transactions[0].createdAt, '2026-02-01T00:00:00.000Z');
});
