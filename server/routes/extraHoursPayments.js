const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const service = require('../services/extraHoursSettlement');
const gateway = require('../services/paymentGateway');
const Attempt = require('../models/PaymentAttempt');
const Charge = require('../models/ExtraHoursCharge');
const router = express.Router();
const handle = fn => async (req, res) => {
  try { res.json(await fn(req)); }
  catch (error) { res.status(error.status || 500).json({ message: error.status ? error.message : 'Payment could not be completed. Please refresh and try again.' }); }
};
const webhook = handle(async req => {
  const event = gateway.verifyWebhook(req.body, req.headers['stripe-signature']);
  if (event.livemode !== false) throw Object.assign(new Error('Only sandbox events are accepted.'), { status: 400 });
  if (['checkout.session.completed', 'checkout.session.expired', 'checkout.session.async_payment_succeeded', 'checkout.session.async_payment_failed'].includes(event.type)) {
    const attempt = await Attempt.findOne({ sessionId: event.data.object.id });
    if (!attempt) throw Object.assign(new Error('Payment attempt is not yet available. Retry webhook delivery.'), { status: 503 });
    const charge = await Charge.findById(attempt.charge);
    if (charge) await service.sync(charge.student, charge._id);
  }
  return { received: true };
});
router.use(protect, (req, res, next) => {
  if (req.user.role !== 'student' || req.user.studentType !== 'Advising') return res.status(403).json({ message: 'Only advising students can access extra-hours payments.' });
  res.set('Cache-Control', 'no-store');
  next();
});
router.get('/', handle(req => service.list(req.user._id)));
router.get('/history', handle(req => service.history(req.user._id)));
router.post('/:id/wallet', handle(req => service.settle(req.user._id, req.params.id, 'wallet')));
router.post('/:id/defer', handle(req => service.settle(req.user._id, req.params.id, 'installment')));
router.post('/:id/gateway', handle(req => service.start(req.user._id, req.params.id)));
router.post('/:id/retry', handle(async req => { await service.sync(req.user._id, req.params.id, true); return service.start(req.user._id, req.params.id); }));
router.post('/:id/check', handle(req => service.sync(req.user._id, req.params.id)));
router.post('/:id/cancel', handle(req => service.sync(req.user._id, req.params.id, true)));
router.get('/:id/receipt', handle(req => service.receipt(req.user._id, req.params.id)));
module.exports = { router, webhook };
