const { test } = require('node:test')
const assert = require('node:assert/strict')
const { createApp } = require('../app')
const Wallet = require('../models/Wallet')

async function start(t, options) {
  const server = createApp(options).listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections() }))
  return `http://127.0.0.1:${server.address().port}`
}

test('wallet frontend client reaches mounted backend and receives sorted transactions', async t => {
  t.mock.method(Wallet, 'findOne', async filter => {
    assert.equal(filter.student, '64b7f0c2a1d3e4f5a6b7c8d9')
    return { toObject: () => ({ balance: 20, transactions: [
      { type: 'credit', amount: 10, createdAt: new Date('2026-01-01') },
      { type: 'credit', amount: 10, createdAt: new Date('2026-02-01') },
    ] }) }
  })
  const base = await start(t, { isDatabaseReady: () => true })
  const realFetch = global.fetch
  t.mock.method(global, 'fetch', (url, options) => realFetch(new URL(url, base), options))
  const { getMyWallet } = await import('../../client/src/api/wallet.js')
  const { wallet } = await getMyWallet()
  assert.equal(wallet.balance, 20)
  assert.equal(wallet.transactions[0].createdAt, '2026-02-01T00:00:00.000Z')
  assert.equal((await realFetch(`${base}/api/wallet/me`)).status, 401)
  assert.equal((await realFetch(`${base}/api/wallet/me`, { headers: {
    'x-fake-user-id': '64b7f0c2a1d3e4f5a6b7c8d9', 'x-fake-role': 'advisor',
  } })).status, 403)
})

test('wallet returns an immediate configuration error without a database', async t => {
  const base = await start(t, { isDatabaseReady: () => false })
  const response = await fetch(`${base}/api/wallet/me`)
  assert.equal(response.status, 503)
  assert.match((await response.json()).message, /database/)
})
