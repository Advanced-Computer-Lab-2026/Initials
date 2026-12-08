const careerRecommendations = require('../services/careerRecommendationService');

// Validation problems from the service carry status 400 and a safe message.
// Anything else goes to the app's error handler, which answers with a generic 500.
function handle(error, res, next) {
  if (error.status === 400) return res.status(400).json({ message: error.message });
  return next(error);
}

exports.getCareerPaths = async (req, res, next) => {
  try {
    return res.json(await careerRecommendations.listCareerPaths());
  } catch (error) {
    return handle(error, res, next);
  }
};

exports.getRecommendations = async (req, res, next) => {
  try {
    // The student is the signed-in user; the body only chooses the path and skills.
    return res.json(await careerRecommendations.recommendElectives(req.user._id, req.body));
  } catch (error) {
    return handle(error, res, next);
  }
};
