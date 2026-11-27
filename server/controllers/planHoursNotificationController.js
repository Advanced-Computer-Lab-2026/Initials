const service = require('../services/planHoursNotifications');

function sendError(res, error) {
  if (!error.status) console.error('Plan hours notification:', error.message);
  return res.status(error.status || 500).json({ message: error.status ? error.message : 'The approval notification could not be saved. Please try again.' });
}

exports.notifyCoordinator = async (req, res) => {
  try { return res.status(201).json(await service.notifyCoordinator(req.params.planId, req.user._id, req.body?.termId)); }
  catch (error) { return sendError(res, error); }
};
exports.decide = async (req, res) => {
  try { return res.json(await service.decide(req.params.id, req.user._id, req.body?.decision)); }
  catch (error) { return sendError(res, error); }
};
