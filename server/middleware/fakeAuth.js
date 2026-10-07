// TEMPORARY, DEVELOPMENT ONLY: delete when the real login exists.
// Pretends a user is logged in by reading two request headers:
//   x-fake-user-id : the user's id
//   x-fake-role    : the user's role (for example "student")
// Anyone can send these headers, so this must never reach production.
function fakeAuth(req, res, next) {
  const id = req.header("x-fake-user-id");

  if (!id) {
    return res
      .status(401)
      .json({ message: "Missing x-fake-user-id header (temporary fake login)" });
  }

  req.user = { _id: id, role: req.header("x-fake-role") };
  next();
}

module.exports = fakeAuth;
