const careerRecommendations = require('../services/careerRecommendationService');
const CareerPreference = require('../models/CareerPreference');

// The shape the client works with: the same field names it sends in a PUT.
const toPreference = (doc) => ({ careerPathId: doc.careerPath, skillIds: doc.selectedSkillIds });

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

exports.getPreference = async (req, res, next) => {
  try {
    const saved = await CareerPreference.findOne({ student: req.user._id }).lean();
    // null (not 404) means "nothing saved yet", which is normal on a first visit.
    return res.json(saved ? toPreference(saved) : null);
  } catch (error) {
    return handle(error, res, next);
  }
};

exports.savePreference = async (req, res, next) => {
  try {
    // Same checks as recommendations, so only a real path with its own skills is stored.
    const { careerPath, selectedSkills } = await careerRecommendations.validateSelection(req.body);

    // Upsert: update this student's preference, or create it the first time.
    const saved = await CareerPreference.findOneAndUpdate(
      { student: req.user._id },
      { $set: { careerPath: careerPath._id, selectedSkillIds: selectedSkills.map((skill) => skill._id) } },
      { upsert: true, returnDocument: 'after', runValidators: true },
    ).lean();

    return res.json(toPreference(saved));
  } catch (error) {
    return handle(error, res, next);
  }
};
