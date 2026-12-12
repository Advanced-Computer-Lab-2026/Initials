const { loadCareerExplorer } = require('../services/careerExplorerService');
const careerRecommendations = require('../services/careerRecommendationService');
const CareerPreference = require('../models/CareerPreference');
const electiveMappings = require('../services/electiveMappingService');
const careerCatalogue = require('../services/careerCatalogueService');

// The shape the client works with: the same field names it sends in a PUT.
const toPreference = (doc) => ({ careerPathId: doc.careerPath, skillIds: doc.selectedSkillIds });

function handle(error, res, next) {
  if ([400, 404, 409].includes(error.status)) return res.status(error.status).json({ message: error.message });
  return next(error);
}

exports.getCareerPaths = async (req, res, next) => {
  try {
    return res.json(await careerCatalogue.listCareerPaths());
  } catch (error) {
    return handle(error, res, next);
  }
};

exports.createCareerPath = async (req, res, next) => {
  try {
    return res.status(201).json(await careerCatalogue.createCareerPath(req.body));
  } catch (error) {
    return handle(error, res, next);
  }
};

exports.addCareerPathSkill = async (req, res, next) => {
  try {
    return res.json(await careerCatalogue.addCareerPathSkill(req.params.pathId, req.body));
  } catch (error) {
    return handle(error, res, next);
  }
};

exports.getElectiveMapping = async (req, res, next) => {
  try {
    return res.json(await electiveMappings.getMapping(req.params.courseId));
  } catch (error) {
    return handle(error, res, next);
  }
};

exports.removeCareerPath = async (req, res, next) => {
  try {
    await careerCatalogue.removeCareerPath(req.params.pathId);
    return res.status(204).end();
  } catch (error) {
    return handle(error, res, next);
  }
};

exports.removeCareerPathSkill = async (req, res, next) => {
  try {
    return res.json(await careerCatalogue.removeCareerPathSkill(req.params.pathId, req.params.skillId));
  } catch (error) {
    return handle(error, res, next);
  }
};

exports.listElectiveCourses = async (_req, res, next) => {
  try {
    return res.json(await electiveMappings.listElectiveCourses());
  } catch (error) {
    return handle(error, res, next);
  }
};

exports.saveElectiveMapping = async (req, res, next) => {
  try {
    return res.json(await electiveMappings.saveMapping(req.params.courseId, req.body));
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

exports.getCareerExplorer = async (req, res, next) => {
  try {
    return res.json(await loadCareerExplorer(req.user._id));
  } catch (error) {
    return handle(error, res, next);
  }
};
exports.getManagementCatalogue = async (_req, res, next) => {
  try {
    return res.json(await careerCatalogue.getManagementCatalogue());
  } catch (error) {
    return handle(error, res, next);
  }
};

exports.updateCareerPath = async (req, res, next) => {
  try {
    await careerCatalogue.updateCareerPath(req.params.pathId, req.body);
    return res.status(204).end();
  } catch (error) {
    return handle(error, res, next);
  }
};

exports.saveSkill = async (req, res, next) => {
  try {
    await careerCatalogue.saveSkill(req.params.skillId, req.body);
    return res.status(req.params.skillId ? 204 : 201).end();
  } catch (error) {
    return handle(error, res, next);
  }
};

exports.deactivateSkill = async (req, res, next) => {
  try {
    await careerCatalogue.deactivateSkill(req.params.skillId);
    return res.status(204).end();
  } catch (error) {
    return handle(error, res, next);
  }
};

exports.updatePathMapping = async (req, res, next) => {
  try {
    await electiveMappings.updatePathMapping(req.params.courseId, req.params.pathId, req.body);
    return res.status(204).end();
  } catch (error) {
    return handle(error, res, next);
  }
};

exports.saveElectiveSkills = async (req, res, next) => {
  try {
    await electiveMappings.saveElectiveSkills(req.params.courseId, req.body);
    return res.status(204).end();
  } catch (error) {
    return handle(error, res, next);
  }
};

exports.saveCareerElectives = async (req, res, next) => {
  try {
    await electiveMappings.saveCareerElectives(req.params.pathId, req.body);
    return res.status(204).end();
  } catch (error) {
    return handle(error, res, next);
  }
};
