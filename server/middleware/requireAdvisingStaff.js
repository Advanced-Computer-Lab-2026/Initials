function requireAdvisingStaff(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ message: 'Authentication is required.' });
  }

  if (req.user.role === 'coordinator') return next();
  if (req.user.role === 'ta' && req.user.inAdvisingSystem) return next();

  return res.status(403).json({ message: 'Advisor or coordinator access is required.' });
}

module.exports = requireAdvisingStaff;
