// Use after protect, which sets req.user.
function requireAdvisor(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ message: 'Authentication is required.' })
  }

  if (req.user.role !== 'advisor') {
    return res.status(403).json({ message: 'Advisor access is required.' })
  }

  return next()
}

module.exports = requireAdvisor
