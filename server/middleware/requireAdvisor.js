// Use after protect, which sets req.user.
function requireAdvisor(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ message: 'Authentication is required.' })
  }

  // Advisors are teaching assistants; no other role can be one.
  if (req.user.role !== 'ta') {
    return res.status(403).json({ message: 'Advisor access is required.' })
  }

  // A removed advisor keeps their account but can no longer do advising work.
  if (!req.user.inAdvisingSystem) {
    return res.status(403).json({ message: 'You are not in the advising system.' })
  }

  return next()
}

module.exports = requireAdvisor
