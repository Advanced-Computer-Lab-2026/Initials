function requireAdvisor(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ message: 'Authentication is required.' })
  }

  if (req.user.role !== 'Advisor') {
    return res.status(403).json({ message: 'Advisor access is required.' })
  }

  return next()
}

module.exports = requireAdvisor
