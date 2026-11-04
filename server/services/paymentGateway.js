const crypto = require('node:crypto');
function configured() {
  return Boolean(/^(sk|rk|rkcs)_test_.+/.test(process.env.STRIPE_SECRET_KEY || '') && process.env.PAYMENTS_RETURN_ORIGIN);
}
async function stripe(path, body, key) {
  if (!configured()) throw Object.assign(new Error('Sandbox payments are not configured. Please use your wallet or defer payment.'), { status: 503 });
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`, ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded', 'Idempotency-Key': key } : {}) },
    body: body ? new URLSearchParams(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const data = await response.json();
  if (!response.ok) {
    const message = response.status === 401 ? 'Stripe rejected the configured API key. Contact support to update the gateway credentials.'
      : response.status === 403 ? 'The gateway key does not have permission for this checkout operation. Contact support.'
      : response.status === 400 ? 'Stripe rejected the checkout configuration. Contact support before retrying.'
      : 'The payment provider is temporarily unavailable. Please try again shortly.';
    throw Object.assign(new Error(message), {
      status: 502,
      idempotencyMismatch: data.error?.type === 'idempotency_error',
      unsupportedPaymentMethods: response.status === 400 && data.error?.param === 'payment_method_types' && /no longer supported/i.test(data.error?.message || ''),
    });
  }
  return data;
}
async function createCheckout(charge, attempt) {
  const origin = new URL(process.env.PAYMENTS_RETURN_ORIGIN || 'http://localhost:3000').origin;
  const body = {
    mode: 'payment',
    client_reference_id: String(attempt._id),
    'metadata[attempt]': String(attempt._id),
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': charge.currency.toLowerCase(),
    'line_items[0][price_data][unit_amount]': String(charge.amountMinor),
    'line_items[0][price_data][product_data][name]': 'Approved extra hours',
    success_url: `${origin}/payments?charge=${charge._id}`,
    cancel_url: `${origin}/payments?charge=${charge._id}&cancelled=1`,
  };
  const key = `checkout-${attempt._id}`;
  try { return await stripe('checkout/sessions', body, key); }
  catch (error) {
    if (!error.idempotencyMismatch) throw error;
    // Recover the original request first: it might have created a session even
    // if its response never reached us. Never blindly switch idempotency keys.
    try { return await stripe('checkout/sessions', { ...body, 'payment_method_types[0]': 'card' }, key); }
    catch (legacyError) {
      if (!legacyError.unsupportedPaymentMethods) throw legacyError;
      // The original payload was definitively rejected, so no session exists.
      return stripe('checkout/sessions', body, `${key}-dashboard-methods`);
    }
  }
}
function verifyWebhook(raw, signature, secret = process.env.STRIPE_WEBHOOK_SECRET, now = Date.now()) {
  if (!secret || !Buffer.isBuffer(raw)) throw Object.assign(new Error('Invalid payment webhook.'), { status: 400 });
  const fields = String(signature || '').split(',').map(part => part.split('='));
  const timestamp = fields.find(([key]) => key === 't')?.[1];
  if (!timestamp || Math.abs(now / 1000 - Number(timestamp)) > 300 || !Number.isFinite(Number(timestamp))) throw Object.assign(new Error('Invalid payment webhook.'), { status: 400 });
  const expected = crypto.createHmac('sha256', secret).update(`${timestamp}.`).update(raw).digest();
  const valid = fields.some(([key, value]) => key === 'v1' && /^[a-f0-9]{64}$/.test(value || '') && crypto.timingSafeEqual(Buffer.from(value, 'hex'), expected));
  if (!valid) throw Object.assign(new Error('Invalid payment webhook.'), { status: 400 });
  return JSON.parse(raw.toString('utf8'));
}
module.exports = { configured, createCheckout, verifyWebhook,
  retrieve: id => stripe(`checkout/sessions/${encodeURIComponent(id)}`),
  expire: id => stripe(`checkout/sessions/${encodeURIComponent(id)}/expire`, {}, `expire-${id}`),
};
