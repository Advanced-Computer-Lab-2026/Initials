// TEMPORARY: reads the role from the x-user-role header.
// Replace with the real auth middleware once authentication is merged into main.
function requireRole(...roles) {
  return (req, res, next) => {
    const role = (req.get('x-user-role') || '').toLowerCase();
    if (!roles.includes(role)) {
      return res.status(403).json({ message: 'Access denied' });
    }
    next();
  };
}

module.exports = requireRole;
