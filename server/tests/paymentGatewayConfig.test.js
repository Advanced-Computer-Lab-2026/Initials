const test = require('node:test');
const assert = require('node:assert/strict');
const gateway = require('../services/paymentGateway');

test('checkout uses Dashboard payment methods and reports configuration rejection safely', async () => {
  const originalKey = process.env.STRIPE_SECRET_KEY;
  const originalOrigin = process.env.PAYMENTS_RETURN_ORIGIN;
  const originalFetch = global.fetch;
  try {
    process.env.STRIPE_SECRET_KEY = 'rkcs_test_example';
    process.env.PAYMENTS_RETURN_ORIGIN = 'http://localhost:3000';
    global.fetch = async (_url, options) => {
      assert.equal(options.body.get('mode'), 'payment');
      assert.equal(options.body.has('payment_method_types[0]'), false);
      assert.equal(options.body.get('line_items[0][price_data][unit_amount]'), '75000');
      return { ok: false, status: 400, json: async () => ({ error: { message: 'Sensitive provider details' } }) };
    };
    await assert.rejects(gateway.createCheckout({ _id: 'charge', amountMinor: 75000, currency: 'EGP' }, { _id: 'attempt' }), /Stripe rejected the checkout configuration/);
  } finally {
    global.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = originalKey;
    if (originalOrigin === undefined) delete process.env.PAYMENTS_RETURN_ORIGIN;
    else process.env.PAYMENTS_RETURN_ORIGIN = originalOrigin;
  }
});

test('sandbox configuration accepts secret and restricted test keys only', () => {
  const originalKey = process.env.STRIPE_SECRET_KEY;
  const originalOrigin = process.env.PAYMENTS_RETURN_ORIGIN;
  try {
    process.env.PAYMENTS_RETURN_ORIGIN = 'http://localhost:3000';
    for (const key of ['sk_test_example', 'rk_test_example', 'rkcs_test_example']) {
      process.env.STRIPE_SECRET_KEY = key;
      assert.equal(gateway.configured(), true);
    }
    for (const key of ['', 'rkcs', 'rkcs_test_', 'rk_test_', 'sk_live_example', 'rk_live_example', 'rkcs_live_example', 'pk_test_example']) {
      process.env.STRIPE_SECRET_KEY = key;
      assert.equal(gateway.configured(), false);
    }
    process.env.STRIPE_SECRET_KEY = 'rk_test_example';
    delete process.env.PAYMENTS_RETURN_ORIGIN;
    assert.equal(gateway.configured(), false);
  } finally {
    if (originalKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = originalKey;
    if (originalOrigin === undefined) delete process.env.PAYMENTS_RETURN_ORIGIN;
    else process.env.PAYMENTS_RETURN_ORIGIN = originalOrigin;
  }
});
