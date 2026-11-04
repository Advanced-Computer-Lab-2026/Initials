const test = require('node:test');
const assert = require('node:assert/strict');
const gateway = require('../services/paymentGateway');

test('legacy checkout recovery preserves existing sessions and replaces only rejected requests', async () => {
  const originalFetch = global.fetch;
  const key = process.env.STRIPE_SECRET_KEY;
  const origin = process.env.PAYMENTS_RETURN_ORIGIN;
  process.env.STRIPE_SECRET_KEY = 'rkcs_test_example';
  process.env.PAYMENTS_RETURN_ORIGIN = 'http://localhost:3000';
  const charge = { _id: 'charge', currency: 'EGP', amountMinor: 75000 };
  try {
    for (const legacySucceeded of [true, false]) {
      const calls = [];
      global.fetch = async (_url, options) => {
        calls.push(options);
        if (calls.length === 1) return { ok: false, status: 400, json: async () => ({ error: { type: 'idempotency_error' } }) };
        if (calls.length === 2 && !legacySucceeded) return { ok: false, status: 400, json: async () => ({ error: { param: 'payment_method_types', message: 'This parameter is no longer supported' } }) };
        return { ok: true, json: async () => ({ id: 'session', livemode: false }) };
      };
      assert.equal((await gateway.createCheckout(charge, { _id: 'attempt' })).id, 'session');
      assert.equal(calls.length, legacySucceeded ? 2 : 3);
      assert.equal(calls[0].headers['Idempotency-Key'], calls[1].headers['Idempotency-Key']);
      assert.equal(calls[1].body.get('payment_method_types[0]'), 'card');
      if (!legacySucceeded) {
        assert.equal(calls[2].headers['Idempotency-Key'], 'checkout-attempt-dashboard-methods');
        assert.equal(calls[2].body.has('payment_method_types[0]'), false);
      }
    }
  } finally {
    global.fetch = originalFetch;
    if (key === undefined) delete process.env.STRIPE_SECRET_KEY; else process.env.STRIPE_SECRET_KEY = key;
    if (origin === undefined) delete process.env.PAYMENTS_RETURN_ORIGIN; else process.env.PAYMENTS_RETURN_ORIGIN = origin;
  }
});
