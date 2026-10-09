const { test } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/app');
const { startServer, pickDnsForMongo } = require('../index');

test('server bootstrap exports startup functions without starting on import', () => {
  assert.equal(typeof startServer, 'function');
  assert.equal(typeof pickDnsForMongo, 'function');
});

test('integrated app exposes health and protects merged feature routes', async (t) => {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); }));
  const base = `http://127.0.0.1:${server.address().port}`;
  assert.deepEqual(await (await fetch(base + '/api/health')).json(), { status: 'ok' });
  for (const path of ['/api/wallet/me', '/api/preferences/me', '/api/academic/students/me/history']) {
    assert.equal((await fetch(base + path)).status, 401);
  }
});
